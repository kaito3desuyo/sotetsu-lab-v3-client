import { PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { FavoritesState } from 'src/app/global-states/favorites.state';
import { TodaysOperationListState } from 'src/app/global-states/todays-operation-list.state';
import { DashboardStore } from '../../stores/dashboard.store';
import { formatJst } from 'src/app/core/utils/railway-day';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { DashboardFavoritesComponent } from './dashboard-favorites.component';

/** 運番か編成番号の見込みを持つ時刻断面 */
const cs = (p: {
    operationNumber?: string;
    formationNumber?: string;
    sightingTime?: string;
    inherited?: boolean;
}): OperationSightingTimeCrossSectionDto => ({
    latestSighting: p.sightingTime
        ? ({ sightingTime: p.sightingTime } as never)
        : null,
    expectedSighting:
        p.operationNumber || p.formationNumber
            ? {
                  operation: p.operationNumber
                      ? { operationNumber: p.operationNumber }
                      : null,
                  formation: p.formationNumber
                      ? { formationNumber: p.formationNumber }
                      : null,
              }
            : null,
    sightedAsOperation: p.inherited
        ? { operationId: 'o', operationNumber: '53K' }
        : null,
});

/** 今日の運用（54K・16K）。ほかの運番は「本日はこの運用はありません」 */
const todaysOperations = {
    provide: TodaysOperationListState,
    useValue: {
        todaysOperations: signal([
            { operationNumber: '54K' },
            { operationNumber: '16K' },
        ]),
    },
};

/** 営業日でちょうど 1 日前（24 時間前は 4 時区切りでも 1 日前になる） */
const yesterday = () =>
    new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();

describe('DashboardFavoritesComponent', () => {
    let fixture: ComponentFixture<DashboardFavoritesComponent>;
    let favorites: InstanceType<typeof FavoritesState>;
    let store: InstanceType<typeof DashboardStore>;
    let resolveLoad: (v: unknown) => void;

    const el = (): HTMLElement => fixture.nativeElement;
    const text = (): string => el().textContent?.replace(/\s+/g, ' ') ?? '';

    beforeEach(() => {
        TestBed.configureTestingModule({
            imports: [DashboardFavoritesComponent],
            providers: [
                provideRouter([]),
                todaysOperations,
                { provide: PLATFORM_ID, useValue: 'browser' },
                {
                    provide: DeviceStorage,
                    useValue: {
                        // お気に入りの読み込みだけを試験の中で終わらせる（DashboardStore の分はすぐ空で返す）
                        getItem: (key: string) =>
                            key === 'FavoritesState'
                                ? new Promise(
                                      (resolve) => (resolveLoad = resolve),
                                  )
                                : Promise.resolve(null),
                        setItem: () => Promise.resolve(),
                    },
                },
            ],
        });
        favorites = TestBed.inject(FavoritesState);
        store = TestBed.inject(DashboardStore);
        fixture = TestBed.createComponent(DashboardFavoritesComponent);
        fixture.detectChanges();
    });

    const ready = async (items: unknown[] = []) => {
        resolveLoad(items.length > 0 ? { items } : null);
        // 保存の読み込み（Promise の連なり）が終わるまで待つ
        await new Promise((r) => setTimeout(r, 0));
        expect(favorites.settingsReady()).toBe(true);
        fixture.detectChanges();
    };

    it('保存を読み込むまでは、案内もカードも出さない', () => {
        expect(el().querySelector('section')).toBeNull();
    });

    it('空なら、星で入れられることを案内する', async () => {
        await ready();
        expect(
            el().querySelector('[data-testid="favorites-empty"]'),
        ).not.toBeNull();
    });

    it('編成の行: 番号・今日の運番・目撃の時刻を出し、編成別時刻表へのリンクにする', async () => {
        const now = new Date();
        await ready([{ kind: 'formation', number: '10707' }]);
        store.setFavoriteCrossSections(
            favorites.items(),
            {
                '10707': cs({
                    operationNumber: '54K',
                    sightingTime: now.toISOString(),
                }),
            },
            {},
        );
        fixture.detectChanges();

        expect(text()).toContain('10707 編成');
        expect(text()).toContain('本日 54K');
        expect(text()).toContain(`${formatJst(now, 'HH:mm')} に目撃`);
        expect(
            el().querySelector(
                'a[href="/timetable/formation;formation_number=10707"]',
            ),
        ).not.toBeNull();
    });

    it('推定の行には「?」を付ける', async () => {
        await ready([{ kind: 'formation', number: '10707' }]);
        // 目撃が無く見込みだけ
        store.setFavoriteCrossSections(
            favorites.items(),
            { '10707': cs({ operationNumber: '54K' }) },
            {},
        );
        fixture.detectChanges();

        expect(text()).toMatch(/54K\s*\?/);
    });

    it('運番の行: 今日の編成番号を出す', async () => {
        await ready([{ kind: 'operation', number: '16K' }]);
        store.setFavoriteCrossSections(
            favorites.items(),
            {},
            {
                '16K': cs({ formationNumber: '11002' }),
            },
        );
        fixture.detectChanges();

        expect(text()).toContain('運番 16K');
        expect(text()).toMatch(/本日 11002 編成\s*\?/);
    });

    it('割り当てが分からなければ「今日はまだ目撃なし」', async () => {
        await ready([{ kind: 'formation', number: '12101' }]);
        store.setFavoriteCrossSections(favorites.items(), {}, {});
        fixture.detectChanges();

        expect(text()).toContain('本日の目撃情報はまだありません');
    });

    it('外すボタンでお気に入りから外す', async () => {
        await ready([{ kind: 'formation', number: '10707' }]);
        store.setFavoriteCrossSections(
            favorites.items(),
            { '10707': cs({ operationNumber: '54K' }) },
            {},
        );
        fixture.detectChanges();

        const remove = el().querySelector<HTMLButtonElement>(
            'button[aria-label="10707 編成をお気に入りから削除"]',
        );
        // mat-icon-button の color に負けないよう important で灰にする
        expect(remove?.classList).toContain('!tw-text-muted');
        remove?.click();
        fixture.detectChanges();

        expect(favorites.has('formation', '10707')).toBe(false);
        // 取り直しを待たずに、その場で行が消える
        expect(text()).not.toContain('10707 編成');
    });

    it('まだ取れていない行も名前とリンクは出し、取得中と示す', async () => {
        await ready([
            { kind: 'formation', number: '10707' },
            { kind: 'operation', number: '16K' },
        ]);
        fixture.detectChanges();

        expect(text()).toContain('10707 編成');
        expect(text()).toContain('運番 16K');
        expect(
            el().querySelectorAll('[data-testid="favorite-pending"]').length,
        ).toBe(2);
        expect(text()).not.toContain('本日の目撃情報はまだありません');
    });

    it('取得に失敗したあとでも、外すとその場で行が消える', async () => {
        await ready([
            { kind: 'formation', number: '10707' },
            { kind: 'operation', number: '16K' },
        ]);
        store.setFavoritesFailed();
        fixture.detectChanges();

        el()
            .querySelector<HTMLButtonElement>(
                'button[aria-label="10707 編成をお気に入りから削除"]',
            )
            ?.click();
        fixture.detectChanges();

        expect(text()).not.toContain('10707 編成');
        expect(text()).toContain('運番 16K');
        // 失敗のあとは「取得中」と言わない
        expect(
            el().querySelector('[data-testid="favorite-pending"]'),
        ).toBeNull();
    });

    it('取れなかったら、その旨を 1 行出す', async () => {
        await ready([{ kind: 'formation', number: '10707' }]);
        store.setFavoritesFailed();
        fixture.detectChanges();

        expect(
            el().querySelector('[data-testid="favorites-failed"]'),
        ).not.toBeNull();
    });

    it('昨日の目撃から推定した運番は、リアルタイムと同じく下線にする', async () => {
        await ready([{ kind: 'formation', number: '10707' }]);
        store.setFavoriteCrossSections(
            favorites.items(),
            {
                '10707': cs({
                    operationNumber: '54K',
                    sightingTime: yesterday(),
                }),
            },
            {},
        );
        fixture.detectChanges();

        expect(
            el().querySelector('app-operation-number-tag .tw-underline'),
        ).not.toBeNull();
    });

    it('今日引き継いだ目撃は「?」付きでも太字にする（リアルタイムと同じ）', async () => {
        await ready([{ kind: 'operation', number: '16K' }]);
        store.setFavoriteCrossSections(
            favorites.items(),
            {},
            {
                '16K': cs({
                    formationNumber: '11002',
                    sightingTime: new Date().toISOString(),
                    inherited: true,
                }),
            },
        );
        fixture.detectChanges();

        const counterpart = el().querySelector(
            '[data-testid="favorite-counterpart"]',
        );
        expect(counterpart?.classList).toContain('tw-font-bold');
        expect(text()).toMatch(/11002 編成\s*\?/);
    });

    it('今日の運用に無い運番は「本日はこの運用はありません」', async () => {
        await ready([{ kind: 'operation', number: '99K' }]);
        store.setFavoriteCrossSections(favorites.items(), {}, {});
        fixture.detectChanges();

        expect(text()).toContain('本日はこの運用はありません');
        expect(text()).not.toContain('本日の目撃情報はまだありません');
    });

    it('今日の目撃はあるが見込みが無ければ、不明と時刻を出す', async () => {
        const now = new Date();
        await ready([{ kind: 'formation', number: '10707' }]);
        store.setFavoriteCrossSections(
            favorites.items(),
            { '10707': cs({ sightingTime: now.toISOString() }) },
            {},
        );
        fixture.detectChanges();

        expect(text()).toContain('本日の運用は不明です');
        expect(text()).toContain(`${formatJst(now, 'HH:mm')} に目撃`);
    });

    it('行のリンクの読み上げ名は、編成の行も運番の行も「（推定）」で推定を伝える', async () => {
        await ready([
            { kind: 'formation', number: '10707' },
            { kind: 'operation', number: '16K' },
        ]);
        store.setFavoriteCrossSections(
            favorites.items(),
            { '10707': cs({ operationNumber: '54K' }) },
            { '16K': cs({ formationNumber: '11002' }) },
        );
        fixture.detectChanges();

        const labels = Array.from(el().querySelectorAll('li a')).map((a) =>
            a.getAttribute('aria-label'),
        );
        expect(labels).toEqual([
            '10707 編成、本日 運用 54K（推定）',
            '運番 16K、本日 編成 11002（推定）',
        ]);
    });

    it('外したら次の行の削除ボタンへ、最後の 1 行なら見出しへフォーカスを移す', async () => {
        await ready([
            { kind: 'formation', number: '10707' },
            { kind: 'operation', number: '16K' },
        ]);
        fixture.autoDetectChanges();
        document.body.appendChild(el());
        const button = (label: string) =>
            el().querySelector<HTMLButtonElement>(
                `button[aria-label="${label}をお気に入りから削除"]`,
            );

        button('10707 編成')?.click();
        await fixture.whenStable();
        expect(button('運番 16K')).toHaveFocus();

        button('運番 16K')?.click();
        await fixture.whenStable();
        expect(el().querySelector('h2')).toHaveFocus();
        el().remove();
    });
});

describe('DashboardFavoritesComponent（サーバー）', () => {
    it('サーバーでは描かない（端末ごとの中身を CDN に置く HTML に焼き込まない）', () => {
        TestBed.configureTestingModule({
            imports: [DashboardFavoritesComponent],
            providers: [
                provideRouter([]),
                todaysOperations,
                { provide: PLATFORM_ID, useValue: 'server' },
            ],
        });
        const fixture = TestBed.createComponent(DashboardFavoritesComponent);
        fixture.detectChanges();

        expect(TestBed.inject(FavoritesState).settingsReady()).toBe(true);
        expect(
            (fixture.nativeElement as HTMLElement).querySelector('section'),
        ).toBeNull();
    });
});
