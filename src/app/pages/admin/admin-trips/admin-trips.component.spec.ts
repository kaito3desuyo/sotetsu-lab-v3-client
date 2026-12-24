import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { ErrorHandlerService } from 'src/app/core/services/error-handler.service';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { CalendarSelectDialogService } from 'src/app/shared/calendar-select-dialog/services/calendar-select-dialog.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { LoadingService } from 'src/app/shared/loading/loading.service';
import { AdminTripsComponent } from './admin-trips.component';
import { AdminTripsService } from './services/admin-trips.service';
import { AdminTripsStore } from './stores/admin-trips.store';
import { EMPTY_ADMIN_TRIPS_FILTER } from './utils/admin-trips-filter.util';

const REGULAR = '11111111-1111-4111-8111-111111111111';
const SPECIAL = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const ST1 = '44444444-4444-4444-8444-444444444444';
const ST2 = '55555555-5555-4555-8555-555555555555';
const ST3 = '66666666-6666-4666-8666-666666666666';

function trip(
    tripNumber: string,
    overrides: Partial<TripSummaryDto> = {},
): TripSummaryDto {
    return {
        tripId: `id-${tripNumber}`,
        tripNumber,
        tripBlockId: `block-${tripNumber}`,
        calendarId: REGULAR,
        tripDirection: 0,
        tripClassId: 'class-1',
        tripClassName: '各停',
        tripClassColor: '#123456',
        firstStationId: 's1',
        firstDays: 1,
        firstTime: '21:40:00',
        lastStationId: 's2',
        lastDays: 0,
        lastTime: '22:35:00',
        operationIds: [],
        stationDays: null,
        stationTime: null,
        groupSize: 3,
        ...overrides,
    };
}

describe('AdminTripsComponent', () => {
    let fixture: ComponentFixture<AdminTripsComponent>;
    let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    const router = { navigate: jest.fn() };
    const tripBlockService = {
        findTripSummaries: jest.fn(),
        deleteTripFromTripBlock: jest.fn(),
    };
    const operationService = { findManyByCalendarId: jest.fn() };
    const confirm = { open: jest.fn() };
    const calendarSelect = { open: jest.fn() };
    const matDialog = { open: jest.fn() };
    const notification = { open: jest.fn() };
    const errorHandler = { handleError: jest.fn() };
    const loading = { open: jest.fn(), close: jest.fn() };

    function paramMap(values: Record<string, string>) {
        return convertToParamMap(values);
    }

    async function setup(
        initial: Record<string, string>,
        trips: TripSummaryDto[] = [
            trip('B2216K'),
            trip('A101', { firstTime: null, lastStationId: null }),
        ],
        failFetch = false,
        operations: { operationId: string; operationNumber: string }[] = [],
        failOperations = false,
    ): Promise<HTMLElement> {
        jest.resetAllMocks();
        router.navigate.mockResolvedValue(true);
        tripBlockService.findTripSummaries.mockReturnValue(
            failFetch ? throwError(() => new Error('offline')) : of(trips),
        );
        operationService.findManyByCalendarId.mockReturnValue(
            failOperations
                ? throwError(() => new Error('offline'))
                : of(operations),
        );
        params = new BehaviorSubject(paramMap(initial));
        await TestBed.configureTestingModule({
            imports: [AdminTripsComponent, NoopAnimationsModule],
            providers: [
                AdminTripsService,
                { provide: ActivatedRoute, useValue: { paramMap: params } },
                { provide: Router, useValue: router },
                { provide: TripBlockService, useValue: tripBlockService },
                { provide: OperationService, useValue: operationService },
                { provide: ConfirmDialogService, useValue: confirm },
                {
                    provide: CalendarSelectDialogService,
                    useValue: calendarSelect,
                },
                { provide: MatDialog, useValue: matDialog },
                { provide: NotificationService, useValue: notification },
                { provide: ErrorHandlerService, useValue: errorHandler },
                { provide: LoadingService, useValue: loading },
                {
                    provide: CalendarListState,
                    useValue: {
                        calendars: () => [
                            {
                                calendarId: REGULAR,
                                calendarName: '平日ダイヤ',
                                startDate: '2026-03-14',
                            },
                            {
                                calendarId: OTHER,
                                calendarName: '土休日ダイヤ',
                                startDate: '2026-03-14',
                            },
                        ],
                    },
                },
                {
                    provide: SpecialCalendarListState,
                    useValue: {
                        specials: () => [
                            {
                                calendarId: SPECIAL,
                                calendarName: '埼玉スタジアム臨',
                                startDate: '2026-12-01',
                                parentCalendarIds: [REGULAR],
                            },
                        ],
                    },
                },
                {
                    provide: TodaysCalendarListState,
                    useValue: { todaysCalendarId: () => OTHER },
                },
                {
                    provide: RouteStationListState,
                    useValue: {
                        stations: () => [
                            { stationId: 's1', stationName: '目黒' },
                            { stationId: 's2', stationName: '海老名' },
                            { stationId: ST1, stationName: '目黒' },
                            { stationId: ST2, stationName: '海老名' },
                            { stationId: ST3, stationName: '二俣川' },
                        ],
                    },
                },
            ],
        }).compileComponents();
        fixture = TestBed.createComponent(AdminTripsComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    const rows = (el: HTMLElement) =>
        Array.from(el.querySelectorAll('[data-testid="trips-row"]'));

    function openMenu(el: HTMLElement, index: number) {
        (
            el.querySelectorAll('[data-testid="trips-menu"]')[
                index
            ] as HTMLButtonElement
        ).click();
        fixture.detectChanges();
    }

    function clickMenuItem(testId: string) {
        (
            document.querySelector(`[data-testid="${testId}"]`) as HTMLElement
        ).click();
        fixture.detectChanges();
    }

    afterEach(() => {
        fixture.destroy();
        document
            .querySelectorAll('.cdk-overlay-container')
            .forEach((e) => (e.innerHTML = ''));
    });

    it('URL のダイヤと向きで列車を取り、行に列車番号・種別・始発・終着・本数を出す', async () => {
        const el = await setup({
            calendar_id: REGULAR,
            trip_direction: '1',
        });
        expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
            calendarId: REGULAR,
            tripDirection: 1,
            forceReload: false,
        });
        expect(rows(el)).toHaveLength(2);
        const first = rows(el)[0];
        expect(first).toHaveTextContent('B2216K');
        expect(first).toHaveTextContent('各停');
        expect(
            first.querySelector('[data-testid="trips-first"]')?.textContent,
        ).toBe('目黒21:40');
        expect(
            first.querySelector('[data-testid="trips-last"]')?.textContent,
        ).toBe('海老名22:35');
        expect(
            first.querySelector('[data-testid="trips-group-size"]')
                ?.textContent,
        ).toContain('3 本');
        expect(
            el.querySelector('[data-testid="trips-count"]')?.textContent,
        ).toContain('下り 2 本');
    });

    it('時刻が null なら「—」、駅が null なら駅も「—」で出す', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        const second = rows(el)[1];
        expect(
            second.querySelector('[data-testid="trips-first"]')?.textContent,
        ).toBe('目黒—');
        expect(
            second.querySelector('[data-testid="trips-last"]')?.textContent,
        ).toBe('—');
    });

    it('日をまたぐ列車の時刻もそのまま出す', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' }, [
            trip('X', { lastDays: 1, lastTime: '00:47:00' }),
        ]);
        expect(
            el.querySelector('[data-testid="trips-last"]')?.textContent,
        ).toBe('海老名00:47');
    });

    it('ダイヤの欄は定期ダイヤの下に臨時を続け、臨時は字下げする', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        (
            el.querySelector('[data-testid="trips-calendar"]') as HTMLElement
        ).click();
        fixture.detectChanges();
        const labels = Array.from(document.querySelectorAll('mat-option')).map(
            (o) => o.textContent?.trim(),
        );
        expect(labels).toEqual([
            '2026/3/14改正 平日ダイヤ',
            '埼玉スタジアム臨',
            '2026/3/14改正 土休日ダイヤ',
        ]);
        expect(
            document
                .querySelectorAll('mat-option')[1]
                .querySelector('.tw-pl-4'),
        ).not.toBeNull();
    });

    it('操作帯の要約の行に「ダイヤ｜方向｜絞り込み」を出し、選んだあとの欄の表示も選択肢と同じ表記にする', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '1' });
        expect(el.querySelector('app-control-band')).not.toBeNull();
        const summary = el.querySelector(
            '[data-testid="control-band-summary"]',
        );
        expect(summary).toHaveTextContent('2026/3/14改正 平日ダイヤ');
        expect(summary).toHaveTextContent('下り');
        expect(summary).toHaveTextContent('絞り込み：なし');
        expect(
            el.querySelector('mat-select-trigger') ??
                el.querySelector('.mat-mdc-select-value'),
        ).toHaveTextContent('2026/3/14改正 平日ダイヤ');
    });

    it('列車番号で絞ると要約の行が「絞り込み中：…」になり、「解除」で空に戻す', async () => {
        const el = await setup({ calendar_id: SPECIAL, trip_direction: '0' });
        const summary = el.querySelector(
            '[data-testid="control-band-summary"]',
        );
        expect(summary).toHaveTextContent('埼玉スタジアム臨');
        const input = el.querySelector(
            '[data-testid="trips-query"]',
        ) as HTMLInputElement;
        input.value = 'b22';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(summary).toHaveTextContent('絞り込み中：b22');
        (
            el.querySelector(
                '[data-testid="control-band-clear"]',
            ) as HTMLElement
        ).click();
        fixture.detectChanges();
        expect(summary).toHaveTextContent('絞り込み：なし');
        expect(rows(el)).toHaveLength(2);
    });

    it('「列車を追加」は一覧のカードの件数の行にあり、0 本でも出る', async () => {
        const el = await setup(
            { calendar_id: REGULAR, trip_direction: '0' },
            [],
        );
        const add = el.querySelector('[data-testid="trips-add"]');
        expect(add).not.toBeNull();
        expect(add?.closest('[data-testid="trips-card"]')).not.toBeNull();
        expect(
            el.querySelector('app-control-band')?.contains(add as Element),
        ).toBe(false);
    });

    it('「N 本」は 1 段目（列車番号と種別と同じ組）にあり、始発 → 終着の段には入らない', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        const row = rows(el)[0];
        const size = row.querySelector('[data-testid="trips-group-size"]');
        const first = row.querySelector('[data-testid="trips-first"]');
        expect(size?.parentElement?.parentElement).toBe(
            row.querySelector('[data-testid="trips-number"]')?.parentElement
                ?.parentElement,
        );
        expect(first?.parentElement?.contains(size as Element)).toBe(false);
    });

    it('calendar_id が無ければ、今日の定期ダイヤで URL を置き換える（向きは足さない）', async () => {
        await setup({});
        expect(router.navigate).toHaveBeenCalledWith(
            ['/admin/trips', { calendar_id: OTHER }],
            { replaceUrl: true },
        );
        expect(tripBlockService.findTripSummaries).not.toHaveBeenCalled();
    });

    it('UUID でない calendar_id・欄に無い calendar_id・読めない向きは見つからない表示にして取らない', async () => {
        for (const bad of [
            { calendar_id: 'undefined', trip_direction: '0' },
            {
                calendar_id: '44444444-4444-4444-8444-444444444444',
                trip_direction: '0',
            },
            { calendar_id: REGULAR, trip_direction: '2' },
        ]) {
            TestBed.resetTestingModule();
            const el = await setup(bad);
            expect(el.querySelector('app-not-found-content')).not.toBeNull();
            expect(tripBlockService.findTripSummaries).not.toHaveBeenCalled();
        }
    });

    it('列車番号を入れると、その場で絞り込んで件数を「N 本中 M 本」にする', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        const input = el.querySelector(
            '[data-testid="trips-query"]',
        ) as HTMLInputElement;
        input.value = 'b22';
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(rows(el)).toHaveLength(1);
        expect(
            el.querySelector('[data-testid="trips-count"]'),
        ).toHaveTextContent('上り 2 本中 1 本');
    });

    it('続けて打つと、URL の更新は止まってから最後の 1 回だけ replaceUrl で行う', async () => {
        jest.useFakeTimers();
        try {
            const el = await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
            });
            router.navigate.mockClear();
            const input = el.querySelector(
                '[data-testid="trips-query"]',
            ) as HTMLInputElement;
            for (const text of ['b', 'b2', 'b22']) {
                input.value = text;
                input.dispatchEvent(new Event('input'));
                jest.advanceTimersByTime(100);
            }
            expect(router.navigate).not.toHaveBeenCalled();
            jest.advanceTimersByTime(300);
            expect(router.navigate).toHaveBeenCalledTimes(1);
            expect(router.navigate).toHaveBeenCalledWith(
                [
                    '/admin/trips',
                    {
                        calendar_id: REGULAR,
                        trip_direction: 0,
                        trip_number: 'b22',
                    },
                ],
                { replaceUrl: true },
            );
        } finally {
            jest.useRealTimers();
        }
    });

    it('取り直しの間も前の一覧を出したままにし、失敗しても一覧は残して通知だけ出す', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        confirm.open.mockReturnValue({ afterClosed: () => of(true) });
        tripBlockService.deleteTripFromTripBlock.mockReturnValue(of(null));
        const refetch = new Subject<TripSummaryDto[]>();
        tripBlockService.findTripSummaries.mockReturnValue(refetch);
        openMenu(el, 0);
        clickMenuItem('trips-delete');
        await fixture.whenStable();
        fixture.detectChanges();
        expect(rows(el)).toHaveLength(2);

        refetch.error(new Error('boom'));
        fixture.detectChanges();
        expect(rows(el)).toHaveLength(2);
        expect(notification.open).toHaveBeenCalledWith(
            'データの取得に失敗しました',
            'OK',
        );
    });

    it('入力の途中（URL への反映待ち）に URL のダイヤが変わったら、待っている URL の更新は捨てる', async () => {
        jest.useFakeTimers();
        try {
            const el = await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
            });
            router.navigate.mockClear();
            const input = el.querySelector(
                '[data-testid="trips-query"]',
            ) as HTMLInputElement;
            input.value = 'b22';
            input.dispatchEvent(new Event('input'));
            jest.advanceTimersByTime(100);
            // ブラウザの「戻る」などで、ほかのダイヤの URL になった
            params.next(paramMap({ calendar_id: OTHER, trip_direction: '0' }));
            jest.advanceTimersByTime(500);
            expect(router.navigate).not.toHaveBeenCalled();
        } finally {
            jest.useRealTimers();
        }
    });

    it('一覧の取得に失敗しても「列車を追加」を押せる', async () => {
        const el = await setup(
            { calendar_id: REGULAR, trip_direction: '0' },
            [],
            true,
        );
        expect(el.querySelector('app-empty-state')).toHaveTextContent(
            '取得に失敗',
        );
        const add = el.querySelector(
            '[data-testid="trips-add"]',
        ) as HTMLButtonElement;
        expect(add).not.toBeNull();
        expect(add.disabled).toBe(false);
        add.click();
        expect(router.navigate).toHaveBeenCalledWith([
            '/admin/timetable',
            'add',
            { calendar_id: REGULAR, trip_direction: 0 },
        ]);
    });

    it('絞り込みの文字だけが変わったときは取り直さない', async () => {
        await setup({ calendar_id: REGULAR, trip_direction: '0' });
        params.next(
            paramMap({
                calendar_id: REGULAR,
                trip_direction: '0',
                trip_number: 'B',
            }),
        );
        expect(tripBlockService.findTripSummaries).toHaveBeenCalledTimes(1);
    });

    it('0 本なら空の表示を出す', async () => {
        const el = await setup(
            { calendar_id: REGULAR, trip_direction: '0' },
            [],
        );
        expect(el.querySelector('app-empty-state')).not.toBeNull();
        expect(rows(el)).toHaveLength(0);
    });

    it('取得した一覧が 0 本なら「このダイヤと方向の列車はありません」で、解除は出さない', async () => {
        const el = await setup(
            { calendar_id: REGULAR, trip_direction: '0' },
            [],
        );
        expect(el.querySelector('app-empty-state')).toHaveTextContent(
            'このダイヤと方向の列車はありません',
        );
        expect(el.querySelector('app-empty-state app-button')).toBeNull();
    });

    it('条件で 0 本になったら「条件に合う列車はありません」と解除のボタンを出し、解除で条件を空にする', async () => {
        const el = await setup({
            calendar_id: REGULAR,
            trip_direction: '0',
            trip_number: 'ZZZ',
        });
        const empty = el.querySelector('app-empty-state') as HTMLElement;
        expect(empty).toHaveTextContent('条件に合う列車はありません');
        expect(empty).not.toHaveTextContent('列車番号に合う');
        const clear = empty.querySelector('app-button button') as HTMLElement;
        expect(clear).toHaveTextContent('解除');
        router.navigate.mockClear();
        clear.click();
        expect(router.navigate).toHaveBeenCalledTimes(1);
        expect(router.navigate.mock.calls[0][0][1]).toEqual({
            calendar_id: REGULAR,
            trip_direction: 0,
        });
    });

    it('停車駅の絞り込みで取得が 0 本のときも、条件の文言と解除を出す', async () => {
        const el = await setup(
            {
                calendar_id: REGULAR,
                trip_direction: '0',
                stop_station_id: ST3,
            },
            [],
        );
        const empty = el.querySelector('app-empty-state') as HTMLElement;
        expect(empty).toHaveTextContent('条件に合う列車はありません');
        expect(empty.querySelector('app-button')).not.toBeNull();
    });

    it('運用番号の取得に失敗したら、運用番号で絞っているときに知らせて「再読み込み」で取り直す', async () => {
        const el2 = await setup(
            {
                calendar_id: REGULAR,
                trip_direction: '0',
                operation_number: '51K',
            },
            [trip('A', { operationIds: ['o1'] })],
            false,
            [],
            true,
        );
        const alert = el2.querySelector(
            '[data-testid="trips-operation-error"]',
        );
        expect(alert).toHaveTextContent('運用番号を読み込めませんでした');
        operationService.findManyByCalendarId.mockReturnValue(
            of([{ operationId: 'o1', operationNumber: '51K' }]),
        );
        (alert?.querySelector('app-button button') as HTMLElement).click();
        fixture.detectChanges();
        expect(operationService.findManyByCalendarId).toHaveBeenCalledTimes(2);
        expect(
            el2.querySelector('[data-testid="trips-operation-error"]'),
        ).toBeNull();
        expect(rows(el2)).toHaveLength(1);
    });

    it('運用番号で絞っていないときは、取得に失敗しても一覧の上に知らせを出さない', async () => {
        const el = await setup(
            { calendar_id: REGULAR, trip_direction: '0' },
            undefined,
            false,
            [],
            true,
        );
        expect(
            el.querySelector('[data-testid="trips-operation-error"]'),
        ).toBeNull();
    });

    it('「列車を追加」は選んでいるダイヤと向きで追加の画面へ飛ぶ', async () => {
        const el = await setup({ calendar_id: SPECIAL, trip_direction: '1' });
        (el.querySelector('[data-testid="trips-add"]') as HTMLElement).click();
        expect(router.navigate).toHaveBeenCalledWith([
            '/admin/timetable',
            'add',
            { calendar_id: SPECIAL, trip_direction: 1 },
        ]);
    });

    describe('向きの「両方」', () => {
        const both = { calendar_id: REGULAR };
        const mixed = [
            trip('U1', { tripDirection: 0 }),
            trip('D1', { tripDirection: 1, firstTime: '21:50:00' }),
        ];
        const toggleLabels = (el: HTMLElement): string[] =>
            Array.from(
                el.querySelectorAll(
                    '[data-testid="trips-direction"] mat-button-toggle',
                ),
            ).map((e) => e.textContent?.trim() ?? '');

        it('向きが無い URL は移り直さず、tripDirection を渡さずに 1 回で取る', async () => {
            await setup(both);
            expect(router.navigate).not.toHaveBeenCalled();
            expect(notification.open).not.toHaveBeenCalled();
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledTimes(1);
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
                calendarId: REGULAR,
                forceReload: false,
            });
        });

        it('切り替えは「両方 / 上り / 下り」で、向きが無ければ「両方」を選んでいる', async () => {
            const el = await setup(both);
            expect(toggleLabels(el)).toEqual(['両方', '上り', '下り']);
            expect(
                el.querySelector(
                    '[data-testid="trips-direction"] mat-button-toggle-checked, [data-testid="trips-direction"] .mat-button-toggle-checked',
                ),
            ).toHaveTextContent('両方');
            expect(
                el.querySelector('[data-testid="control-band-summary"]'),
            ).toHaveTextContent('両方');
        });

        it('「両方」を選ぶと向きを付けずに URL を移し、上りを選ぶと trip_direction: 0 を付ける', async () => {
            const el = await setup({ ...both, trip_direction: '0' });
            const component = fixture.componentInstance as unknown as {
                onDirectionChange: (v: string | number) => void;
            };
            component.onDirectionChange('both');
            expect(router.navigate).toHaveBeenLastCalledWith(
                ['/admin/trips', { calendar_id: REGULAR }],
                { replaceUrl: false },
            );
            component.onDirectionChange(0);
            expect(router.navigate).toHaveBeenLastCalledWith(
                ['/admin/trips', { calendar_id: REGULAR, trip_direction: 0 }],
                { replaceUrl: false },
            );
            expect(el).toBeTruthy();
        });

        it('「両方」のときだけ、行の列車番号の横に「上り」「下り」の印を出す', async () => {
            const el = await setup(both, mixed);
            const marks = rows(el).map(
                (r) =>
                    r
                        .querySelector('[data-testid="trips-direction-mark"]')
                        ?.textContent?.trim() ?? null,
            );
            expect(marks).toEqual(['上り', '下り']);
            expect(
                rows(el)[0]
                    .querySelector('[data-testid="trips-direction-mark"]')
                    ?.parentElement?.contains(
                        rows(el)[0].querySelector(
                            '[data-testid="trips-number"]',
                        ),
                    ),
            ).toBe(true);

            TestBed.resetTestingModule();
            const single = await setup(
                { calendar_id: REGULAR, trip_direction: '0' },
                mixed,
            );
            expect(
                single.querySelector('[data-testid="trips-direction-mark"]'),
            ).toBeNull();
        });

        it('件数は向きを書かずに「N 本」', async () => {
            const el = await setup(both, mixed);
            expect(
                el.querySelector('[data-testid="trips-count"]')?.textContent,
            ).toContain('2 本');
            expect(
                el.querySelector('[data-testid="trips-count"]')?.textContent,
            ).not.toMatch(/上り|下り/);
        });

        it('「列車を追加」は上り・下りを選ぶメニューを開き、選ぶと向きを付けて追加の画面へ移る', async () => {
            const el = await setup(both);
            (
                el.querySelector('[data-testid="trips-add"]') as HTMLElement
            ).click();
            fixture.detectChanges();
            expect(router.navigate).not.toHaveBeenCalled();
            const labels = Array.from(
                document.querySelectorAll('[data-testid^="trips-add-"]'),
            ).map((e) => e.textContent?.trim());
            expect(labels).toEqual([
                expect.stringContaining('上りの列車を追加'),
                expect.stringContaining('下りの列車を追加'),
            ]);
            clickMenuItem('trips-add-outbound');
            expect(router.navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: REGULAR, trip_direction: 1 },
            ]);
        });

        it('上りか下りを選んでいるときの「列車を追加」はメニューを開かず、そのまま移る', async () => {
            const el = await setup({ ...both, trip_direction: '0' });
            (
                el.querySelector('[data-testid="trips-add"]') as HTMLElement
            ).click();
            fixture.detectChanges();
            expect(
                document.querySelector('[data-testid="trips-add-inbound"]'),
            ).toBeNull();
            expect(router.navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: REGULAR, trip_direction: 0 },
            ]);
        });

        it('取得に失敗したら、取得の失敗として扱う', async () => {
            const el = await setup(both, [], true);
            expect(notification.open).toHaveBeenCalledWith(
                'データの取得に失敗しました',
                'OK',
            );
            expect(el).toHaveTextContent('データの取得に失敗しました');
        });
    });

    it('メニューの編集は、定期ダイヤを開いていて列車が別のダイヤのものなら operation_calendar_id を付ける', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' }, [
            trip('C1', { calendarId: OTHER }),
        ]);
        openMenu(el, 0);
        clickMenuItem('trips-edit');
        expect(router.navigate).toHaveBeenCalledWith([
            '/admin/timetable',
            'update',
            {
                calendar_id: OTHER,
                trip_block_id: 'block-C1',
                operation_calendar_id: REGULAR,
            },
        ]);
    });

    it('行の運用番号は app-operation-number-tag で運用ごとに並べ、運用の無い列車は何も出さない', async () => {
        const el = await setup(
            { calendar_id: REGULAR, trip_direction: '0' },
            [trip('A', { operationIds: ['op1', 'op2', 'unknown'] }), trip('B')],
            false,
            [
                { operationId: 'op1', operationNumber: '51K' },
                { operationId: 'op2', operationNumber: '52K' },
            ],
        );
        const tags = (i: number) =>
            Array.from(
                rows(el)[i].querySelectorAll(
                    '[data-testid="trips-operations"] app-operation-number-tag',
                ),
            ).map((t) => t.textContent?.trim());
        expect(tags(0)).toEqual(['51K', '52K']);
        expect(tags(1)).toEqual([]);
        expect(
            rows(el)[1]
                .querySelector('[data-testid="trips-operations"]')
                ?.textContent?.trim(),
        ).toBe('');
    });

    it('始発の時の見出しが時ごとに 1 つ出る（0 時過ぎは 24 時台）。見出しは行の数に数えない', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' }, [
            trip('A', { firstTime: '07:10:00' }),
            trip('B', { firstTime: '07:40:00' }),
            trip('C', { firstTime: '08:05:00' }),
            trip('D', { firstDays: 2, firstTime: '00:30:00' }),
        ]);
        const headings = Array.from(
            el.querySelectorAll('[data-testid="trips-hour-heading"]'),
        );
        expect(headings.map((h) => h.textContent)).toEqual([
            '7時台',
            '8時台',
            '24時台',
        ]);
        expect(headings[0].tagName).toBe('LI');
        expect(headings[0]).not.toHaveAttribute('role');
        expect(rows(el)).toHaveLength(4);
        // 見出しは、その時の最初の行の前にある
        expect(headings[0].nextElementSibling).toBe(rows(el)[0]);
        expect(headings[1].nextElementSibling).toBe(rows(el)[2]);
        expect(headings[2].nextElementSibling).toBe(rows(el)[3]);
    });

    it('グループの札は 2 本以上のときだけ出す', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' }, [
            trip('A', { groupSize: 1 }),
            trip('B', { groupSize: 2 }),
        ]);
        expect(
            rows(el)[0].querySelector('[data-testid="trips-group-size"]'),
        ).toBeNull();
        const badge = rows(el)[1].querySelector(
            '[data-testid="trips-group-size"]',
        );
        expect(badge?.textContent).toContain('2 本');
        expect(badge?.classList).toContain('tw-rounded-full');
    });

    it('停車駅で絞っているときだけ、行にその駅の時刻を出す', async () => {
        const withStop = await setup(
            {
                calendar_id: REGULAR,
                trip_direction: '0',
                stop_station_id: ST3,
            },
            [trip('A', { stationDays: 1, stationTime: '07:31:00' })],
        );
        expect(
            rows(withStop)[0]
                .querySelector('[data-testid="trips-stop"]')
                ?.textContent?.trim(),
        ).toBe('二俣川 07:31');
        expect(
            rows(withStop)[0]
                .querySelector('[data-testid="trips-stop-time"]')
                ?.textContent?.trim(),
        ).toBe('07:31');
        expect(
            withStop
                .querySelector('[data-testid="trips-count"]')
                ?.textContent?.trim(),
        ).toBe('上り 1 本・二俣川の時刻');
        fixture.destroy();
        TestBed.resetTestingModule();
        const without = await setup({
            calendar_id: REGULAR,
            trip_direction: '0',
        });
        expect(
            rows(without)[0].querySelector('[data-testid="trips-stop"]'),
        ).toBeNull();
        expect(
            rows(without)[0].querySelector('[data-testid="trips-stop-time"]'),
        ).toBeNull();
        expect(
            without
                .querySelector('[data-testid="trips-count"]')
                ?.textContent?.trim(),
        ).not.toContain('の時刻');
    });

    it('行を押すと編集の画面を開く（メニューの編集と同じ URL）', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' }, [
            trip('C1', { calendarId: OTHER }),
        ]);
        const expected = [
            '/admin/timetable',
            'update',
            {
                calendar_id: OTHER,
                trip_block_id: 'block-C1',
                operation_calendar_id: REGULAR,
            },
        ];
        const open = rows(el)[0].querySelector(
            '[data-testid="trips-open"]',
        ) as HTMLElement;
        expect(open).toHaveAttribute('role', 'link');
        expect(open).toHaveAttribute('tabindex', '0');
        open.click();
        expect(router.navigate).toHaveBeenCalledWith(expected);
        router.navigate.mockClear();
        open.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
        expect(router.navigate).toHaveBeenCalledWith(expected);
        router.navigate.mockClear();
        open.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
        expect(router.navigate).toHaveBeenCalledWith(expected);
    });

    it('⋮ を押しても行の編集は走らない', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        openMenu(el, 0);
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('メニューの編集は、臨時ダイヤの列車なら operation_calendar_id を付けない', async () => {
        const el = await setup({ calendar_id: SPECIAL, trip_direction: '0' }, [
            trip('S1', { calendarId: SPECIAL }),
        ]);
        openMenu(el, 0);
        clickMenuItem('trips-edit');
        expect(router.navigate).toHaveBeenCalledWith([
            '/admin/timetable',
            'update',
            { calendar_id: SPECIAL, trip_block_id: 'block-S1' },
        ]);
    });

    it('メニューのコピーは、窓で選んだダイヤのコピー画面へ飛ぶ。選ばなければ飛ばない', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        calendarSelect.open.mockReturnValue({ afterClosed: () => of(OTHER) });
        openMenu(el, 0);
        clickMenuItem('trips-copy');
        expect(router.navigate).toHaveBeenCalledWith([
            '/admin/timetable',
            'copy',
            { calendar_id: OTHER, trip_block_id: 'block-B2216K' },
        ]);

        router.navigate.mockClear();
        calendarSelect.open.mockReturnValue({
            afterClosed: () => of(undefined),
        });
        openMenu(el, 0);
        clickMenuItem('trips-copy');
        expect(router.navigate).not.toHaveBeenCalled();
    });

    it('メニューにグループがあり、選ぶと openGroupDialog が呼ばれる', async () => {
        const el = await setup({ calendar_id: REGULAR, trip_direction: '0' });
        const spy = jest
            .spyOn(
                fixture.componentInstance as unknown as {
                    openGroupDialog: (t: TripSummaryDto) => void;
                },
                'openGroupDialog',
            )
            .mockImplementation();
        openMenu(el, 1);
        clickMenuItem('trips-group');
        expect(spy).toHaveBeenCalledWith(
            expect.objectContaining({ tripNumber: 'A101' }),
        );
    });

    describe('グループの窓', () => {
        async function openWith(result: { changed: boolean } | undefined) {
            const el = await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
            });
            matDialog.open.mockReturnValue({ afterClosed: () => of(result) });
            tripBlockService.findTripSummaries.mockClear();
            openMenu(el, 1);
            clickMenuItem('trips-group');
            await fixture.whenStable();
            return el;
        }

        it('開いた列車とページの一覧を窓に渡し、変えて閉じたら前の一覧を出したまま取り直す', async () => {
            const el = await openWith({ changed: true });
            const data = matDialog.open.mock.calls[0][1].data;
            expect(data.trip.tripNumber).toBe('A101');
            expect(
                data.candidates.map((t: TripSummaryDto) => t.tripNumber),
            ).toEqual(['B2216K', 'A101']);
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith(
                expect.objectContaining({ forceReload: true }),
            );
            expect(rows(el)).toHaveLength(2);
        });

        it('停車駅で絞っていても、窓に渡す候補は絞っていない一覧（相手が停車駅の一覧に無くても候補に出せる）', async () => {
            const stopping = trip('S1', {
                stationDays: 1,
                stationTime: '07:31:00',
            });
            const nonStopping = trip('N1');
            const el = await setup(
                {
                    calendar_id: REGULAR,
                    trip_direction: '0',
                    stop_station_id: ST3,
                },
                [stopping, nonStopping],
            );
            tripBlockService.findTripSummaries.mockImplementation(
                (params: { stationId?: string }) =>
                    of(params.stationId ? [stopping] : [stopping, nonStopping]),
            );
            // 停車駅を変えて、停車駅つきの取り直しを走らせる
            params.next(
                paramMap({
                    calendar_id: REGULAR,
                    trip_direction: '0',
                    stop_station_id: ST1,
                }),
            );
            await fixture.whenStable();
            fixture.detectChanges();
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith(
                expect.objectContaining({ stationId: ST1 }),
            );
            expect(rows(el)).toHaveLength(1);
            matDialog.open.mockReturnValue({
                afterClosed: () => of(undefined),
            });
            openMenu(el, 0);
            clickMenuItem('trips-group');
            await fixture.whenStable();
            const data = matDialog.open.mock.calls[0][1].data;
            expect(
                data.candidates.map((t: TripSummaryDto) => t.tripNumber),
            ).toEqual(['S1', 'N1']);
        });

        it('Esc や背景のクリックで閉じられないようにする（変えたことを取りこぼさないため）', async () => {
            await openWith({ changed: false });
            expect(matDialog.open.mock.calls[0][1].disableClose).toBe(true);
        });

        it('変えずに閉じたら取り直さない', async () => {
            await openWith({ changed: false });
            expect(tripBlockService.findTripSummaries).not.toHaveBeenCalled();
        });
    });

    describe('削除', () => {
        it('全線時刻表と同じ確認を出し、削除して通知し、一覧を取り直す', async () => {
            const el = await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
            });
            confirm.open.mockReturnValue({ afterClosed: () => of(true) });
            tripBlockService.deleteTripFromTripBlock.mockReturnValue(of(null));
            tripBlockService.findTripSummaries.mockClear();
            openMenu(el, 0);
            clickMenuItem('trips-delete');
            await fixture.whenStable();

            expect(confirm.open).toHaveBeenCalledWith({
                width: '480px',
                data: {
                    title: '列車を削除する',
                    html: '<p>B2216K列車を削除しますか？この操作は元に戻すことができません。</p>',
                    cancelButtonText: 'キャンセル',
                    goButtonText: '削除する',
                    goButtonColor: 'warn',
                },
            });
            expect(
                tripBlockService.deleteTripFromTripBlock,
            ).toHaveBeenCalledWith('block-B2216K', {
                tripId: 'id-B2216K',
                holdAsAnotherTripBlock: false,
            });
            expect(notification.open).toHaveBeenCalledWith(
                '削除しました',
                'OK',
            );
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
                calendarId: REGULAR,
                tripDirection: 0,
                forceReload: true,
            });
            expect(loading.close).toHaveBeenCalled();
        });

        it('確認でやめたら何もしない', async () => {
            const el = await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
            });
            confirm.open.mockReturnValue({ afterClosed: () => of(false) });
            openMenu(el, 0);
            clickMenuItem('trips-delete');
            await fixture.whenStable();
            expect(
                tripBlockService.deleteTripFromTripBlock,
            ).not.toHaveBeenCalled();
        });

        it('失敗したら ErrorHandlerService と通知を出し、一覧は残す', async () => {
            const el = await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
            });
            confirm.open.mockReturnValue({ afterClosed: () => of(true) });
            tripBlockService.deleteTripFromTripBlock.mockReturnValue(
                throwError(() => new Error('boom')),
            );
            tripBlockService.findTripSummaries.mockClear();
            openMenu(el, 0);
            clickMenuItem('trips-delete');
            await fixture.whenStable();
            fixture.detectChanges();

            expect(errorHandler.handleError).toHaveBeenCalled();
            expect(notification.open).toHaveBeenCalledWith(
                '削除できませんでした',
                'OK',
            );
            expect(tripBlockService.findTripSummaries).not.toHaveBeenCalled();
            expect(rows(el)).toHaveLength(2);
            expect(loading.close).toHaveBeenCalled();
        });
    });

    describe('URL の条件', () => {
        const store = () => TestBed.inject(AdminTripsStore);

        it('URL の名前をすべて読んでストアに入れ、欠けた名前は空にする', async () => {
            await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
                trip_number: 'B22',
                operation_number: '51K',
                trip_class_names: '各停,快速',
                first_station_id: ST1,
                last_station_id: ST2,
                stop_station_id: ST3,
                from_hour: '6',
                to_hour: '24',
                group: 'multi',
            });
            expect(store().filter()).toEqual({
                tripNumber: 'B22',
                operationNumber: '51K',
                tripClassNames: ['各停', '快速'],
                firstStationId: ST1,
                lastStationId: ST2,
                stopStationId: ST3,
                fromHour: 6,
                toHour: 24,
                group: 'multi',
            });
            params.next(
                paramMap({ calendar_id: REGULAR, trip_direction: '0' }),
            );
            expect(store().filter()).toEqual(EMPTY_ADMIN_TRIPS_FILTER);
        });

        it('数でない時・UUID でない駅・知らない group は無視する', async () => {
            await setup({
                calendar_id: REGULAR,
                trip_direction: '0',
                from_hour: 'abc',
                to_hour: '7.5',
                stop_station_id: 'undefined',
                first_station_id: 'x',
                group: 'many',
            });
            expect(store().filter()).toEqual(EMPTY_ADMIN_TRIPS_FILTER);
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
                calendarId: REGULAR,
                tripDirection: 0,
                forceReload: false,
            });
        });

        it('定期ダイヤなら選んだダイヤだけ、臨時ダイヤなら臨時と親の運用を取る', async () => {
            await setup({ calendar_id: REGULAR, trip_direction: '0' });
            expect(operationService.findManyByCalendarId).toHaveBeenCalledTimes(
                1,
            );
            expect(operationService.findManyByCalendarId).toHaveBeenCalledWith({
                calendarId: REGULAR,
            });
            fixture.destroy();
            TestBed.resetTestingModule();
            await setup({ calendar_id: SPECIAL, trip_direction: '0' });
            const ids = operationService.findManyByCalendarId.mock.calls.map(
                (c) => c[0].calendarId,
            );
            expect(ids.sort()).toEqual([REGULAR, SPECIAL].sort());
        });

        it('運用番号の対応を使って、列車の運用番号で絞る', async () => {
            const el = await setup(
                {
                    calendar_id: REGULAR,
                    trip_direction: '0',
                    operation_number: '52k',
                },
                [
                    trip('A', { operationIds: ['o1', 'o2'] }),
                    trip('B', { operationIds: ['o9'] }),
                ],
                false,
                [
                    { operationId: 'o1', operationNumber: '51K' },
                    { operationId: 'o2', operationNumber: '52K' },
                ],
            );
            expect(rows(el)).toHaveLength(1);
            expect(rows(el)[0]).toHaveTextContent('A');
        });

        it('stop_station_id が変わったら stationId 付きで取り直し、ほかの条件の変化では取り直さない', async () => {
            await setup({ calendar_id: REGULAR, trip_direction: '0' });
            tripBlockService.findTripSummaries.mockClear();
            params.next(
                paramMap({
                    calendar_id: REGULAR,
                    trip_direction: '0',
                    group: 'multi',
                    from_hour: '6',
                }),
            );
            expect(tripBlockService.findTripSummaries).not.toHaveBeenCalled();
            params.next(
                paramMap({
                    calendar_id: REGULAR,
                    trip_direction: '0',
                    stop_station_id: ST1,
                }),
            );
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
                calendarId: REGULAR,
                tripDirection: 0,
                stationId: ST1,
                forceReload: false,
            });
            tripBlockService.findTripSummaries.mockClear();
            params.next(
                paramMap({ calendar_id: REGULAR, trip_direction: '0' }),
            );
            expect(tripBlockService.findTripSummaries).toHaveBeenCalledTimes(1);
            expect(
                tripBlockService.findTripSummaries.mock.calls[0][0],
            ).not.toHaveProperty('stationId');
        });

        it('運用番号の入力も止まってから 1 回だけ URL に書き、ダイヤが変われば捨てる', async () => {
            jest.useFakeTimers();
            try {
                const el = await setup({
                    calendar_id: REGULAR,
                    trip_direction: '0',
                    trip_number: 'B',
                });
                router.navigate.mockClear();
                const input = el.querySelector(
                    '[data-testid="trips-operation-query"]',
                ) as HTMLInputElement | null;
                // 入力の口（メソッド）を直接呼ぶ
                const component = fixture.componentInstance as unknown as {
                    onOperationInput: (e: Event) => void;
                };
                const fake = (text: string) =>
                    ({ target: { value: text } }) as unknown as Event;
                expect(input).not.toBeNull();
                for (const text of ['5', '51', '51K']) {
                    component.onOperationInput(fake(text));
                    jest.advanceTimersByTime(100);
                }
                expect(router.navigate).not.toHaveBeenCalled();
                jest.advanceTimersByTime(300);
                expect(router.navigate).toHaveBeenCalledTimes(1);
                expect(router.navigate).toHaveBeenCalledWith(
                    [
                        '/admin/trips',
                        {
                            calendar_id: REGULAR,
                            trip_direction: 0,
                            trip_number: 'B',
                            operation_number: '51K',
                        },
                    ],
                    { replaceUrl: true },
                );
                router.navigate.mockClear();
                component.onOperationInput(fake('9'));
                jest.advanceTimersByTime(100);
                params.next(
                    paramMap({ calendar_id: OTHER, trip_direction: '0' }),
                );
                jest.advanceTimersByTime(500);
                expect(router.navigate).not.toHaveBeenCalled();
            } finally {
                jest.useRealTimers();
            }
        });

        it('条件を選ぶと、空でない名前だけを matrix に付けて URL を置き換える', async () => {
            await setup({ calendar_id: REGULAR, trip_direction: '0' });
            router.navigate.mockClear();
            const component = fixture.componentInstance as unknown as {
                onFilterChange: (patch: Record<string, unknown>) => void;
            };
            component.onFilterChange({
                tripClassNames: ['各停', '快速'],
                fromHour: 0,
                group: 'single',
                stopStationId: ST1,
            });
            expect(router.navigate).toHaveBeenCalledWith(
                [
                    '/admin/trips',
                    {
                        calendar_id: REGULAR,
                        trip_direction: 0,
                        trip_class_names: '各停,快速',
                        stop_station_id: ST1,
                        from_hour: 0,
                        group: 'single',
                    },
                ],
                { replaceUrl: true },
            );
        });
    });

    describe('操作の帯の 3 段と要約の行', () => {
        const stationTrips = [
            trip('A', {
                tripClassName: '各停',
                firstStationId: ST1,
                lastStationId: ST3,
            }),
            trip('B', {
                tripClassName: '快速',
                firstStationId: ST2,
                lastStationId: ST3,
            }),
        ];

        async function setupBand(
            initial: Record<string, string> = {},
        ): Promise<HTMLElement> {
            const el = await setup(
                { calendar_id: REGULAR, trip_direction: '0', ...initial },
                stationTrips,
            );
            return el;
        }

        const byId = (el: HTMLElement, id: string) =>
            el.querySelector(`[data-testid="${id}"]`) as HTMLElement;

        function openSelect(el: HTMLElement, id: string): string[] {
            byId(el, id).click();
            fixture.detectChanges();
            return Array.from(document.querySelectorAll('mat-option')).map(
                (o) => o.textContent?.trim() ?? '',
            );
        }

        it('1 段目にダイヤ・方向・列車番号・運用番号の欄が並ぶ', async () => {
            const el = await setupBand();
            const row = byId(el, 'trips-condition');
            for (const id of [
                'trips-calendar',
                'trips-direction',
                'trips-query',
                'trips-operation-query',
            ]) {
                expect(
                    row.querySelector(`[data-testid="${id}"]`),
                ).not.toBeNull();
            }
        });

        it('2 段目に、一覧にある種別をチップで出し、選ぶと trip_class_names を URL に書く', async () => {
            const el = await setupBand();
            const chips = Array.from(
                byId(el, 'trips-class-chips').querySelectorAll(
                    'mat-chip-option',
                ),
            );
            expect(chips.map((c) => c.textContent?.trim())).toEqual([
                '各停',
                '快速',
            ]);
            router.navigate.mockClear();
            (chips[1].querySelector('button') as HTMLButtonElement).click();
            fixture.detectChanges();
            expect(router.navigate.mock.calls.at(-1)?.[0][1]).toMatchObject({
                trip_class_names: '快速',
            });
            expect(rows(el)).toHaveLength(1);
        });

        it('3 段目の始発駅は一覧に出る駅のみ。選ぶと first_station_id を書く', async () => {
            const el = await setupBand();
            const labels = openSelect(el, 'trips-first-station');
            expect(labels).toEqual(['すべて', '目黒', '海老名']);
        });

        it('時間帯は「何時台」の 2 つの欄で、選択肢は 4〜25 時台', async () => {
            const el = await setupBand();
            const labels = openSelect(el, 'trips-from-hour');
            expect(labels[0]).toBe('指定なし');
            expect(labels.slice(1)).toHaveLength(22);
            expect(labels[1]).toBe('4時台');
            expect(labels.at(-1)).toBe('25時台');
            expect(byId(el, 'trips-to-hour')).not.toBeNull();
        });

        it('グループは「すべて／2 本以上／1 本だけ」。選ぶと group を書く', async () => {
            const el = await setupBand();
            const labels = openSelect(el, 'trips-group-filter');
            expect(labels).toEqual(['すべて', '2 本以上', '1 本だけ']);
            router.navigate.mockClear();
            (document.querySelectorAll('mat-option')[1] as HTMLElement).click();
            fixture.detectChanges();
            expect(router.navigate.mock.calls.at(-1)?.[0][1]).toMatchObject({
                group: 'multi',
            });
        });

        it('運用番号の欄に打つと一覧が絞られる', async () => {
            const el = await setup(
                { calendar_id: REGULAR, trip_direction: '0' },
                [
                    trip('A', { operationIds: ['o1'] }),
                    trip('B', { operationIds: ['o2'] }),
                ],
                false,
                [
                    { operationId: 'o1', operationNumber: '51K' },
                    { operationId: 'o2', operationNumber: '52K' },
                ],
            );
            const input = byId(el, 'trips-operation-query') as HTMLInputElement;
            input.value = '52';
            input.dispatchEvent(new Event('input'));
            fixture.detectChanges();
            expect(rows(el)).toHaveLength(1);
            expect(rows(el)[0]).toHaveTextContent('B');
        });

        it('帯を開くと列車番号の欄にフォーカスが移る', async () => {
            const el = await setupBand();
            const input = byId(el, 'trips-query') as HTMLInputElement;
            expect(input).not.toHaveFocus();
            byId(el, 'control-band-toggle').click();
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
            expect(input).toHaveFocus();
        });

        it('要約の行に使っている条件を並べ、「解除」でダイヤと向き以外を空にする', async () => {
            const el = await setupBand({
                trip_number: 'A1',
                operation_number: '51K',
                trip_class_names: '各停,快速',
                first_station_id: ST1,
                last_station_id: ST3,
                stop_station_id: ST1,
                from_hour: '7',
                to_hour: '8',
                group: 'multi',
            });
            const summary = byId(el, 'control-band-summary');
            expect(summary).toHaveTextContent(
                '絞り込み中：A1・運用 51K・各停・快速・始発 目黒・終着 二俣川・目黒 7〜8時台・2 本以上',
            );
            router.navigate.mockClear();
            byId(el, 'control-band-clear').click();
            fixture.detectChanges();
            expect(router.navigate).toHaveBeenCalledWith(
                ['/admin/trips', { calendar_id: REGULAR, trip_direction: 0 }],
                { replaceUrl: true },
            );
            expect(summary).toHaveTextContent('絞り込み：なし');
        });
    });

    it('取得中に条件が変わったら、古い応答は捨てる', async () => {
        const slow = new Subject<TripSummaryDto[]>();
        await setup({ calendar_id: REGULAR, trip_direction: '0' }, []);
        tripBlockService.findTripSummaries
            .mockReturnValueOnce(slow)
            .mockReturnValueOnce(of([trip('NEW')]));
        params.next(paramMap({ calendar_id: OTHER, trip_direction: '0' }));
        params.next(paramMap({ calendar_id: OTHER, trip_direction: '1' }));
        slow.next([trip('OLD')]);
        slow.complete();
        fixture.detectChanges();
        const text = (fixture.nativeElement as HTMLElement).textContent;
        expect(text).toContain('NEW');
        expect(text).not.toContain('OLD');
    });
});
