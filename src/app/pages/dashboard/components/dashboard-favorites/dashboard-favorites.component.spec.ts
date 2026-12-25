import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';

import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { FavoritesState } from 'src/app/global-states/favorites.state';
import { DashboardStore } from '../../stores/dashboard.store';
import { formatJst } from 'src/app/core/utils/railway-day';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { DashboardFavoritesComponent } from './dashboard-favorites.component';

/** 運番か編成番号の見込みを持つ時刻断面 */
const cs = (p: {
    operationNumber?: string;
    formationNumber?: string;
    sightingTime?: string;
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
    sightedAsOperation: null,
});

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
});

describe('DashboardFavoritesComponent（サーバー）', () => {
    it('サーバーでは描かない（端末ごとの中身を CDN に置く HTML に焼き込まない）', () => {
        TestBed.configureTestingModule({
            imports: [DashboardFavoritesComponent],
            providers: [
                provideRouter([]),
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
