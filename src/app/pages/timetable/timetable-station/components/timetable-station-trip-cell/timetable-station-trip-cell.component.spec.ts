import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { buildCalendarOperationScope } from 'src/app/shared/pick-trip-operation-list.util';
import { OperationPostDialogService } from 'src/app/shared/operation-post-dialog/operation-post-dialog.service';
import { TimetableStationTripCellComponent } from './timetable-station-trip-cell.component';

/**
 * 実データ相当のミニマムな trip（横浜・上りの 各停6436。同一 tripBlock に
 * 回送9436 を持つ通し運行）。値は dev DB の実例（trip_number 6436/9436）に基づく。
 * 9436 は 6436 より**前**の区間。↪ に「この先」だけを出す確認のため、6436 の後に
 * 横浜を出る回送 9437 を架空で足している（dev DB の実例ではない）。
 */
const times6436 = [
    {
        timeId: 'time-1',
        stationId: 'shonandai',
        stopSequence: 1,
        departureTime: '06:20:00',
        departureDays: 1,
        arrivalTime: null,
        arrivalDays: null,
    },
    {
        timeId: 'time-2',
        stationId: 'yokohama',
        stopSequence: 10,
        departureTime: null,
        departureDays: null,
        arrivalTime: '06:45:00',
        arrivalDays: 1,
    },
];

const trip9436 = {
    tripId: 'trip-9436',
    tripNumber: '9436',
    tripClassId: 'class-kaisou',
    tripDirection: 0,
    tripBlockId: 'block-1',
    times: [
        {
            timeId: 'time-3',
            stationId: 'kashiwadai',
            stopSequence: 1,
            departureTime: '05:50:00',
            departureDays: 1,
        },
        {
            timeId: 'time-4',
            stationId: 'shonandai',
            stopSequence: 5,
            arrivalTime: '06:10:00',
            arrivalDays: 1,
        },
    ],
    tripOperationLists: [],
};

const trip9437 = {
    tripId: 'trip-9437',
    tripNumber: '9437',
    tripClassId: 'class-kaisou',
    tripDirection: 1,
    tripBlockId: 'block-1',
    times: [
        {
            timeId: 'time-5',
            stationId: 'yokohama',
            stopSequence: 1,
            departureTime: '06:55:00',
            departureDays: 1,
        },
        {
            timeId: 'time-6',
            stationId: 'kashiwadai',
            stopSequence: 20,
            arrivalTime: '07:40:00',
            arrivalDays: 1,
        },
    ],
    tripOperationLists: [],
};

const trip6436 = {
    tripId: 'trip-6436',
    tripNumber: '6436',
    tripClassId: 'class-local',
    tripDirection: 0,
    tripBlockId: 'block-1',
    times: times6436,
    tripOperationLists: [{ operationId: 'op-1' }],
    tripBlock: {
        tripBlockId: 'block-1',
        trips: [
            trip9436,
            {
                tripId: 'trip-6436',
                tripNumber: '6436',
                tripClassId: 'class-local',
                times: times6436,
                tripOperationLists: [],
            },
            trip9437,
        ],
    },
} as never;

describe('TimetableStationTripCellComponent', () => {
    const open = jest.fn();

    beforeEach(() => {
        open.mockClear();
    });

    async function createFixture(overrides?: {
        operations?: unknown[];
        operationSightingTimeCrossSections?: Record<string, unknown>;
        showCurrentFormation?: boolean;
        specialMark?: 'special' | 'cancellable';
    }) {
        await TestBed.configureTestingModule({
            imports: [TimetableStationTripCellComponent],
            providers: [
                provideRouter([]),
                { provide: OperationPostDialogService, useValue: { open } },
            ],
        }).compileComponents();

        const fixture = TestBed.createComponent(
            TimetableStationTripCellComponent,
        );
        fixture.componentRef.setInput('trip', trip6436);
        fixture.componentRef.setInput('specialMark', overrides?.specialMark);
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('stationId', 'yokohama');
        fixture.componentRef.setInput('tripClasses', [
            {
                tripClassId: 'class-local',
                tripClassName: '各停',
                tripClassColor: '#888888',
            },
            {
                tripClassId: 'class-kaisou',
                tripClassName: '回送',
                tripClassColor: '#aaaaaa',
            },
        ]);
        fixture.componentRef.setInput('stations', [
            { stationId: 'yokohama', stationName: '横浜' },
            { stationId: 'shonandai', stationName: '湘南台' },
            { stationId: 'kashiwadai', stationName: 'かしわ台' },
        ]);
        fixture.componentRef.setInput(
            'operations',
            overrides?.operations ?? [
                { operationId: 'op-1', operationNumber: '51' },
            ],
        );
        fixture.componentRef.setInput(
            'operationSightingTimeCrossSections',
            overrides?.operationSightingTimeCrossSections ?? {},
        );
        fixture.componentRef.setInput(
            'showCurrentFormation',
            overrides?.showCurrentFormation ?? false,
        );
        fixture.detectChanges();
        return fixture;
    }

    it('通し運行の脚注行（↪ 種別 列番 発駅 → 着駅）を「この先」の列車だけ描画する', async () => {
        const fixture = await createFixture();
        const text = (fixture.nativeElement as HTMLElement).textContent;

        expect(text).toContain('↪');
        // 矢印は mat-icon のリガチャ（arrow_forward）なので textContent に名前で出る
        expect(text).toMatch(/9437\s*横浜\s*arrow_forward\s*かしわ台/);
        // 前の区間（回送 9436 かしわ台 → 湘南台）は出さない
        expect(text).not.toContain('9436');
    });

    it('充当編成を operationNumber キーの Record から直接引いて表示する', async () => {
        const fixture = await createFixture({
            showCurrentFormation: true,
            operationSightingTimeCrossSections: {
                '51': {
                    latestSighting: {
                        sightingTime: new Date().toISOString(),
                    },
                    expectedSighting: {
                        formation: { formationNumber: '10708' },
                    },
                },
            },
        });
        const text = (fixture.nativeElement as HTMLElement).textContent;

        expect(text).toContain('10708');
        expect(text).not.toContain('不明');
        // 今日の見込みなので日付は付けない
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'a[href*="/timetable/formation"]',
            ),
        ).toHaveAttribute(
            'href',
            '/timetable/formation;formation_number=10708',
        );
    });

    // 目撃の無い編成は推測なので「?」を付ける。目撃が無いと日数は NaN になり、
    // 今日の目撃（0・太字）と見分けられる（Angular 22 で ?. は undefined を返す）
    it('目撃が無く推測だけの編成には「?」を付ける', async () => {
        const fixture = await createFixture({
            showCurrentFormation: true,
            operationSightingTimeCrossSections: {
                '51': {
                    latestSighting: null,
                    expectedSighting: {
                        formation: { formationNumber: '10708' },
                    },
                },
            },
        });
        const text = (fixture.nativeElement as HTMLElement).textContent;

        expect(text).toContain('10708?');
    });

    it('推測の編成は、リンクの名前に「（推測）」を入れ、リンクの外の「?」は読み上げない', async () => {
        const fixture = await createFixture({
            showCurrentFormation: true,
            operationSightingTimeCrossSections: {
                '51': {
                    latestSighting: null,
                    expectedSighting: {
                        formation: { formationNumber: '10708' },
                    },
                },
            },
        });
        const link = (fixture.nativeElement as HTMLElement).querySelector(
            'a[href*="/timetable/formation"]',
        );

        expect(link?.getAttribute('aria-label')).toBe('編成 10708（推定）');
        const mark = link?.parentElement?.nextElementSibling;
        expect(mark?.textContent).toBe('?');
        expect(mark?.getAttribute('aria-hidden')).toBe('true');
    });

    it('今日の目撃の編成は名前に「（推測）」を入れず、「?」の span も出さない', async () => {
        const fixture = await createFixture({
            showCurrentFormation: true,
            operationSightingTimeCrossSections: {
                '51': {
                    latestSighting: { sightingTime: new Date().toISOString() },
                    expectedSighting: {
                        formation: { formationNumber: '10708' },
                    },
                },
            },
        });
        const link = (fixture.nativeElement as HTMLElement).querySelector(
            'a[href*="/timetable/formation"]',
        );

        expect(link?.getAttribute('aria-label')).toBe('編成 10708');
        expect(link?.parentElement?.nextElementSibling).toBeNull();
    });

    // 全線時刻表へは列車番号から飛ぶ。分はリンクにしない（ユーザー指示 2026-10-05）
    it('全線時刻表へのリンクは列車番号（本体と脚注）だけで、分はリンクにしない', async () => {
        const fixture = await createFixture();
        const el = fixture.nativeElement as HTMLElement;
        const links = Array.from(
            el.querySelectorAll<HTMLAnchorElement>(
                'a[href*="/timetable/all-line"]',
            ),
        );

        expect(links.map((a) => a.textContent?.trim())).toEqual([
            '6436',
            '9437',
        ]);
        expect(links.every((a) => a.classList.contains('tw-underline'))).toBe(
            true,
        );
    });

    describe('投稿ボタン', () => {
        const postButton = (fixture: { nativeElement: unknown }) =>
            (
                fixture.nativeElement as HTMLElement
            ).querySelector<HTMLButtonElement>(
                'button[aria-label="この運用で投稿"]',
            );

        it('充当編成を出すセルで運用番号があれば出る', async () => {
            const fixture = await createFixture({ showCurrentFormation: true });
            expect(postButton(fixture)).not.toBeNull();
        });

        it('右の列の 1 行目（tw-h-6 の行）の中にあり、左の列には無い', async () => {
            const fixture = await createFixture({ showCurrentFormation: true });
            const button = postButton(fixture);
            const grid = (fixture.nativeElement as HTMLElement)
                .firstElementChild as HTMLElement;
            const [left, right] = Array.from(grid.children) as HTMLElement[];
            expect(left.contains(button)).toBe(false);
            const firstLine = right.firstElementChild as HTMLElement;
            expect(firstLine).toHaveClass('tw-h-6');
            expect(firstLine.contains(button)).toBe(true);
            expect(button).toHaveClass('tw-ml-auto');
        });

        it('充当編成を出さないセルでは出ない', async () => {
            const fixture = await createFixture({
                showCurrentFormation: false,
            });
            expect(postButton(fixture)).toBeNull();
        });

        it('運用番号を引けないセルでは出ない', async () => {
            const fixture = await createFixture({
                showCurrentFormation: true,
                operations: [],
            });
            expect(postButton(fixture)).toBeNull();
        });

        it('押すと運用番号だけ埋めた投稿ダイアログを開く', async () => {
            const fixture = await createFixture({ showCurrentFormation: true });
            postButton(fixture)?.click();
            expect(open).toHaveBeenCalledWith('timetable_station', {
                operationNumber: '51',
            });
        });
    });
    it('臨時の列車には種別の隣に ◆ を出す', async () => {
        const fixture = await createFixture({ specialMark: 'special' });
        fixture.detectChanges();

        const mark = (fixture.nativeElement as HTMLElement).querySelector(
            'app-special-trip-mark',
        );
        expect(mark?.textContent).toContain('◆');
        expect(mark?.nextElementSibling?.tagName).toBe('APP-TRIP-LABEL');
        expect(
            mark?.querySelector('[role="img"]')?.getAttribute('aria-label'),
        ).toBe('運転日の限られた列車');
    });

    it('運休日つきの列車にも ◆ を出し、定期の列車には出さない', async () => {
        const cancellable = await createFixture({ specialMark: 'cancellable' });
        cancellable.detectChanges();
        expect(
            cancellable.nativeElement
                .querySelector('app-special-trip-mark [role="img"]')
                ?.getAttribute('aria-label'),
        ).toBe('運休日のある列車');

        TestBed.resetTestingModule();
        const regular = await createFixture();
        regular.detectChanges();
        expect(
            (regular.nativeElement as HTMLElement).querySelector(
                'app-special-trip-mark',
            ),
        ).toBeNull();
    });
    describe('運用の行の選び方', () => {
        const scope = buildCalendarOperationScope(
            'cal-1',
            new Map([
                ['cal-1', [{ operationId: 'op-1', operationNumber: '95G' }]],
                [
                    'special-1',
                    [{ operationId: 'op-special', operationNumber: '91K' }],
                ],
            ]),
        );
        const withLists = (calendarId: string, ids: string[]) =>
            ({
                ...(trip6436 as object),
                calendarId,
                tripOperationLists: ids.map((operationId) => ({ operationId })),
            }) as never;

        async function render(trip: never) {
            const fixture = await createFixture({
                operations: [{ operationId: 'op-1', operationNumber: '95G' }],
            });
            fixture.componentRef.setInput('operationScope', scope);
            fixture.componentRef.setInput('trip', trip);
            fixture.detectChanges();
            return (fixture.nativeElement as HTMLElement).textContent ?? '';
        }

        it('定期の列車は、臨時の写しが先頭でも定期の運用の番号を出す', async () => {
            const text = await render(
                withLists('cal-1', ['op-special', 'op-1']),
            );
            expect(text).toContain('95G');
            expect(text).not.toContain('91K');
            expect(text).not.toContain('undefined');
        });

        it('臨時ダイヤの列車は、臨時の運用の番号を出す', async () => {
            const text = await render(withLists('special-1', ['op-special']));
            expect(text).toContain('91K');
            expect(text).not.toContain('undefined');
        });

        it('臨時ダイヤの列車の運用番号は、臨時のダイヤの運用表へ結ぶ', async () => {
            const fixture = await createFixture({
                operations: [{ operationId: 'op-1', operationNumber: '95G' }],
            });
            fixture.componentRef.setInput('operationScope', scope);
            fixture.componentRef.setInput(
                'trip',
                withLists('special-1', ['op-special']),
            );
            fixture.detectChanges();

            const href =
                (fixture.nativeElement as HTMLElement)
                    .querySelector('app-operation-number-tag a')
                    ?.getAttribute('href') ?? '';
            expect(href).toContain('special-1');
        });

        it('臨時ダイヤ S を選んでいるときは、運用番号のリンクを親の定期と S の組にする', async () => {
            const fixture = await createFixture({
                operations: [{ operationId: 'op-1', operationNumber: '95G' }],
            });
            fixture.componentRef.setInput('operationScope', scope);
            fixture.componentRef.setInput('specialId', 'special-1');
            fixture.componentRef.setInput(
                'trip',
                withLists('special-1', ['op-special']),
            );
            fixture.detectChanges();

            const href =
                (fixture.nativeElement as HTMLElement)
                    .querySelector('app-operation-number-tag a')
                    ?.getAttribute('href') ?? '';
            expect(href).toBe(
                '/timetable/operation;operation_number=91K;calendar_id=cal-1;special_id=special-1',
            );
        });

        it('臨時ダイヤ S を選んでいるときは、列車番号の全線時刻表のリンクに special_id を付ける', async () => {
            const fixture = await createFixture({});
            fixture.componentRef.setInput('specialId', 'special-1');
            fixture.detectChanges();

            const hrefs = Array.from(
                (fixture.nativeElement as HTMLElement).querySelectorAll(
                    'a[href*="/timetable/all-line"]',
                ),
            ).map((a) => a.getAttribute('href') ?? '');
            expect(hrefs.length).toBeGreaterThan(0);
            for (const href of hrefs) {
                expect(href).toContain('special_id=special-1');
            }
        });

        it('番号が引けないときは「undefined」と出さず「不明」にする', async () => {
            const text = await render(withLists('cal-1', ['op-missing']));
            expect(text).not.toContain('undefined');
            expect(text).toContain('不明');
        });
    });
});
