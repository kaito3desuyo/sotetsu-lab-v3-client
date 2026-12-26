import { MatDialog } from '@angular/material/dialog';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { MatButtonModule } from '@angular/material/button';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { NO_ERRORS_SCHEMA, PLATFORM_ID, Provider, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
    ActivatedRoute,
    convertToParamMap,
    provideRouter,
    Router,
} from '@angular/router';
import {
    BehaviorSubject,
    EMPTY,
    firstValueFrom,
    Observable,
    of,
    ReplaySubject,
    Subject,
    switchMap,
    throwError,
    timer,
} from 'rxjs';

import { OfflineSnapshots } from 'src/app/core/offline/offline-snapshots';
import { ErrorHandlerService } from 'src/app/core/services/error-handler.service';
import { NotificationService } from 'src/app/core/services/notification.service';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { UserState } from 'src/app/global-states/user.state';
import { LoadingService } from 'src/app/shared/loading/loading.service';
import { CalendarSelectDialogService } from 'src/app/shared/calendar-select-dialog/services/calendar-select-dialog.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { TripBlockWithTripsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TimetableAllLineService } from './services/timetable-all-line.service';
import { TimetableAllLineStore } from './stores/timetable-all-line.store';
import { TimetableAllLineComponent } from './timetable-all-line.component';
import { buildCalendarOperationScope } from 'src/app/shared/pick-trip-operation-list.util';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { calendarCacheTag } from 'src/app/core/ssr/cache-control';
import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';

describe('TimetableAllLineComponent', () => {
    let component: TimetableAllLineComponent;
    let fixture: ComponentFixture<TimetableAllLineComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideHttpClient(withXhr()),
                provideRouter([]),
                TimetableAllLineService,
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                {
                    provide: ConfirmDialogService,
                    useValue: { open: () => ({ afterClosed: () => EMPTY }) },
                },
                {
                    provide: CalendarSelectDialogService,
                    useValue: { open: () => ({ afterClosed: () => EMPTY }) },
                },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: {
                    imports: [LazyOptionsDirective],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();

        fixture = TestBed.createComponent(TimetableAllLineComponent);
        component = fixture.componentInstance;
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });
});

describe('TimetableAllLineComponent をサーバーで描くとき', () => {
    it('書ける役割でも編集の行を出さない（サーバーはゲストの形で描く）', async () => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideHttpClient(withXhr()),
                provideRouter([]),
                { provide: PLATFORM_ID, useValue: 'server' },
                {
                    provide: UserState,
                    useValue: { canEditTimetable: () => true },
                },
                TimetableAllLineService,
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: {
                    imports: [LazyOptionsDirective],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();

        const component = TestBed.createComponent(
            TimetableAllLineComponent,
        ).componentInstance;

        expect(component.canEdit()).toBe(false);
    });
});

describe('TimetableAllLineComponent の URL の向き', () => {
    const setUp = async (
        params: Record<string, string>,
        extraProviders: Provider[] = [],
        todaysCalendarIds: string[] = ['cal-today'],
    ) => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap(params)),
                        snapshot: { params },
                    },
                },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        specialTripContext: signal(null),
                        operationScope: signal(null),
                        fetchStations: jest.fn(() => of(undefined)),
                        fetchTripBlocks: jest.fn(() => of(undefined)),
                        fetchSpecialTripContext: jest.fn(() => of(undefined)),
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
                ...extraProviders,
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
        setTodaysCalendars(todaysCalendarIds);

        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        TestBed.createComponent(TimetableAllLineComponent);
        return {
            navigate,
            service: TestBed.inject(TimetableAllLineService) as unknown as {
                fetchStations: jest.Mock;
                fetchTripBlocks: jest.Mock;
                fetchSpecialTripContext: jest.Mock;
            },
        };
    };

    it('向きが無いときは上りに置き換え、取得はしない', async () => {
        const { navigate, service } = await setUp({
            calendar_id: '00000000-0000-4000-8000-000000000001',
        });

        expect(navigate).toHaveBeenCalledWith(
            [
                'timetable',
                'all-line',
                {
                    calendar_id: '00000000-0000-4000-8000-000000000001',
                    trip_direction: 0,
                },
            ],
            { replaceUrl: true },
        );
        expect(service.fetchTripBlocks).not.toHaveBeenCalled();
    });

    it('ダイヤも今日のダイヤも無いときは、今までどおり取りに行かない', async () => {
        const { navigate, service } = await setUp(
            { trip_direction: '0' },
            [],
            [],
        );

        expect(navigate).not.toHaveBeenCalled();
        expect(service.fetchTripBlocks).not.toHaveBeenCalled();
        expect(TestBed.inject(TimetableAllLineStore).calendarId()).toBeNull();
    });

    it('向きが読めれば、そのまま使う', async () => {
        const { navigate } = await setUp({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '1',
        });

        expect(navigate).not.toHaveBeenCalled();
        expect(TestBed.inject(TimetableAllLineStore).tripDirection()).toBe(1);
    });

    it('サーバーではパラメータの足りない URL を補わず、取りにも行かない', async () => {
        const { navigate, service } = await setUp(
            { calendar_id: '00000000-0000-4000-8000-000000000001' },
            [{ provide: PLATFORM_ID, useValue: 'server' }],
        );

        expect(navigate).not.toHaveBeenCalled();
        expect(service.fetchStations).not.toHaveBeenCalled();
    });

    it('サーバーで calendar_id も向きも無ければ、今日のダイヤと上りで取る（URL は移さない）', async () => {
        const { navigate, service } = await setUp({}, [
            { provide: PLATFORM_ID, useValue: 'server' },
        ]);

        expect(navigate).not.toHaveBeenCalled();
        const store = TestBed.inject(TimetableAllLineStore);
        expect(store.calendarId()).toBe('cal-today');
        expect(store.tripDirection()).toBe(0);
        expect(service.fetchStations).toHaveBeenCalled();
    });

    it('サーバーで calendar_id が無く向きだけあれば、今日のダイヤとその向きで取る', async () => {
        const { navigate } = await setUp({ trip_direction: '1' }, [
            { provide: PLATFORM_ID, useValue: 'server' },
        ]);

        expect(navigate).not.toHaveBeenCalled();
        const store = TestBed.inject(TimetableAllLineStore);
        expect(store.calendarId()).toBe('cal-today');
        expect(store.tripDirection()).toBe(1);
    });

    it('サーバーで calendar_id も今日のダイヤも無ければ、取りに行かない', async () => {
        const { navigate, service } = await setUp(
            {},
            [{ provide: PLATFORM_ID, useValue: 'server' }],
            [],
        );

        expect(navigate).not.toHaveBeenCalled();
        expect(service.fetchTripBlocks).not.toHaveBeenCalled();
    });

    it('ブラウザで calendar_id も向きも無ければ、サーバーと同じ今日のダイヤと上りで取る（hydration を骨組みに戻さない）', async () => {
        const { navigate, service } = await setUp({});

        expect(navigate).not.toHaveBeenCalled();
        const store = TestBed.inject(TimetableAllLineStore);
        expect(store.calendarId()).toBe('cal-today');
        expect(store.tripDirection()).toBe(0);
        expect(service.fetchTripBlocks).toHaveBeenCalledTimes(1);
    });

    it('サーバーではダイヤのタグを付ける', async () => {
        const addCacheTags = jest.fn();

        await setUp(
            {
                calendar_id: '00000000-0000-4000-8000-000000000001',
                trip_direction: '0',
            },
            [
                { provide: PLATFORM_ID, useValue: 'server' },
                {
                    provide: SsrResponse,
                    useValue: { addCacheTags, setCachePolicy: jest.fn() },
                },
            ],
        );

        // 臨時の書き込みは親の定期のタグも捨てるので、臨時のタグは足さない
        expect(addCacheTags).toHaveBeenCalledTimes(1);
        expect(addCacheTags).toHaveBeenCalledWith([
            'calendar:00000000-0000-4000-8000-000000000001',
        ]);
    });

    describe('編集リンク', () => {
        const CAL = '00000000-0000-4000-8000-000000000001';
        const trip = (tripId: string, calendarId: string) =>
            ({
                tripId,
                tripBlockId: `b-${tripId}`,
                calendarId,
                tripNumber: '1',
                times: [],
            }) as never;

        const open = async (calendarId: string, contextCalendarId = CAL) => {
            const { navigate } = await setUp(
                { calendar_id: CAL, trip_direction: '0' },
                [
                    {
                        provide: TimetableAllLineService,
                        useValue: {
                            operationScope: signal(
                                buildCalendarOperationScope(
                                    CAL,
                                    new Map([
                                        [CAL, []],
                                        ['sp-1', []],
                                    ]),
                                ),
                            ),
                            fetchStations: () => of(undefined),
                            fetchTripBlocks: () => of(undefined),
                            fetchSpecialTripContext: () => of(undefined),
                            usedTransferredTrips: () => false,
                            publishFirstPage: jest.fn(),
                        },
                    },
                ],
            );
            navigate.mockClear();
            const store = TestBed.inject(TimetableAllLineStore);
            store.setSpecialTripContext({
                openCalendarId: contextCalendarId,
                specials: [
                    {
                        calendarId: 'sp-1',
                        calendarName: '花博臨',
                        dates: '3/19',
                        replacedTripIds: ['t'],
                    },
                ],
                cancelDates: '9/19',
            } as never);
            store.setTripBlocks([
                {
                    tripBlockId: 'b-t',
                    trips: [trip('t', calendarId)],
                },
            ] as never);
            const fixture = TestBed.createComponent(TimetableAllLineComponent);
            fixture.componentInstance.onClickedEditButton(
                trip('t', calendarId),
            );
            return navigate;
        };

        it('運休日つきの列車は、列車のダイヤのまま開き、operation_calendar_id を付けない', async () => {
            const navigate = await open('cancel-1');

            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'update',
                { calendar_id: 'cancel-1', trip_block_id: 'b-t' },
            ]);
        });

        it('臨時の運転日の文脈がまだ無い・古いときも、operation_calendar_id を付けない', async () => {
            const navigate = await open('cancel-1', 'previous-calendar');

            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'update',
                { calendar_id: 'cancel-1', trip_block_id: 'b-t' },
            ]);
        });

        it('臨時の列車と定期の列車にも operation_calendar_id を付けない', async () => {
            for (const calendarId of ['sp-1', CAL]) {
                TestBed.resetTestingModule();
                const navigate = await open(calendarId);
                expect(navigate).toHaveBeenCalledWith([
                    '/admin/timetable',
                    'update',
                    { calendar_id: calendarId, trip_block_id: 'b-t' },
                ]);
            }
        });
    });

    describe('運転日の行の印', () => {
        const openDialog = async (
            calendarId: string,
            mark: 'special' | 'cancellable',
            contextCalendarId = 'cal-1',
            endpoints?: Record<string, string>,
        ) => {
            const CAL = 'cal-1';
            await setUp({ calendar_id: CAL, trip_direction: '0' }, [
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        operationScope: signal(null),
                        fetchStations: () => of(undefined),
                        fetchTripBlocks: () => of(undefined),
                        fetchSpecialTripContext: () => of(undefined),
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
            ]);
            const store = TestBed.inject(TimetableAllLineStore);
            store.setSpecialTripContext({
                openCalendarId: contextCalendarId,
                specials: [
                    {
                        calendarId: 'sp-1',
                        calendarName: '花博臨',
                        dates: '3/19',
                        operatingDates: ['2027-03-19'],
                        replacedTripIds: ['t'],
                    },
                ],
                cancelDates: '3/19',
            } as never);
            store.setCalendarId(CAL);
            store.setTripBlocks([
                {
                    tripBlockId: 'b-t',
                    trips: [
                        {
                            tripId: 't',
                            tripBlockId: 'b-t',
                            calendarId,
                            tripNumber: '3824',
                            times: [],
                        },
                    ],
                },
            ] as never);
            const dialog = TestBed.inject(MatDialog);
            const open = jest
                .spyOn(dialog, 'open')
                .mockReturnValue(undefined as never);
            const fixture = TestBed.createComponent(TimetableAllLineComponent);
            if (endpoints) {
                Object.defineProperty(fixture.componentInstance, 'endpoints', {
                    value: () => new Map([['t', endpoints]]),
                });
            }
            fixture.componentInstance.onSpecialMarkSelected({
                tripId: 't',
                tripNumber: '3824',
                mark,
            });
            return open;
        };

        it('◇ の枠を選ぶと、運休させる臨時の名前と日付を渡してダイアログを開く', async () => {
            const open = await openDialog('cancel-1', 'cancellable');

            expect(open).toHaveBeenCalledTimes(1);
            expect(open.mock.calls[0][1]?.data).toEqual({
                tripNumber: '3824',
                detail: {
                    mark: 'cancellable',
                    entries: [
                        {
                            calendarName: '花博臨',
                            dates: '3/19',
                            dateKeys: ['2027-03-19'],
                        },
                    ],
                },
                today: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
                tripClass: undefined,
                origin: { stationName: '', time: '' },
                destination: { stationName: '', time: '' },
            });
        });

        it('始発・終着の時刻は、管理の列車の一覧と同じ「HH:mm」で渡す', async () => {
            const open = await openDialog('cancel-1', 'cancellable', 'cal-1', {
                originName: 'かしわ台',
                originTime: '-439',
                originClock: '04:39',
                terminusName: '横浜',
                terminusTime: '-515',
                terminusClock: '05:15',
            });

            const data = open.mock.calls[0][1]?.data as {
                origin: unknown;
                destination: unknown;
            };
            expect(data?.origin).toEqual({
                stationName: 'かしわ台',
                time: '04:39',
            });
            expect(data?.destination).toEqual({
                stationName: '横浜',
                time: '05:15',
            });
        });

        it('ダイヤを切り替えた直後の古い文脈では、ダイアログを開かない', async () => {
            const open = await openDialog(
                'cancel-1',
                'cancellable',
                'previous-calendar',
            );

            expect(open).not.toHaveBeenCalled();
        });
    });

    it('列車と一緒に、臨時の運転日（◆ と注記の元）も取る', async () => {
        const { service } = await setUp({});

        expect(service.fetchSpecialTripContext).toHaveBeenCalledTimes(1);
    });
});

describe('TimetableAllLineComponent の URL の値', () => {
    const CALENDAR = '00000000-0000-4000-8000-000000000001';
    const BLOCK = '00000000-0000-4000-8000-0000000000b1';
    const mark = jest.fn();
    const clear = jest.fn();
    const setTitle = jest.fn();
    const fetchStations = jest.fn(() => of(undefined));
    let fetchTripBlocks: jest.Mock;
    let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let navigate: jest.SpyInstance;

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    async function create(
        params: Record<string, string>,
    ): Promise<ComponentFixture<TimetableAllLineComponent>> {
        params$ = new BehaviorSubject(convertToParamMap(params));
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: params$, snapshot: { params } },
                },
                { provide: PageNotFound, useValue: { mark, clear } },
                { provide: PageMeta, useValue: { setTitle } },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        fetchSpecialTripContext: () => of(undefined),
                        specialTripContext: signal(null),
                        operationScope: signal(null),
                        fetchStations,
                        fetchTripBlocks,
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: {
                    imports: [LazyOptionsDirective],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();
        navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        const fixture = TestBed.createComponent(TimetableAllLineComponent);
        fixture.detectChanges();
        await flush();
        fixture.detectChanges();
        return fixture;
    }

    const hasNotFound = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector('app-not-found-content') !== null;
    const hasBody = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector('app-timetable-all-line-table') !== null;
    const hasBand = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector('app-timetable-all-line-route-filter') !==
        null;

    beforeEach(() => {
        fetchTripBlocks = jest.fn(() => of(undefined));
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    // Angular は matrix の値の undefined を "undefined" と書く（2026-11-07 の本番で 422）
    it.each([
        { calendar_id: 'undefined', trip_direction: '0' },
        { calendar_id: CALENDAR, trip_direction: 'abc' },
        { calendar_id: CALENDAR, trip_direction: '2' },
        { calendar_id: CALENDAR, trip_direction: '0', trip_block_id: 'abc' },
        { trip_direction: 'abc' },
    ])('%j は見つからない表示にして、補いも取得もしない', async (params) => {
        const fixture = await create(params as Record<string, string>);

        expect(mark).toHaveBeenCalledTimes(1);
        expect(fetchStations).not.toHaveBeenCalled();
        expect(fetchTripBlocks).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(true);
        expect(hasBody(fixture)).toBe(false);
    });

    it('値が全部正しければ取得し、見つからない表示にしない', async () => {
        fetchTripBlocks = jest.fn(() => {
            const found: TripBlockWithTripsDto = {
                tripBlockId: BLOCK,
                trips: [],
            };
            TestBed.inject(TimetableAllLineStore).setTripBlocks([found]);
            return of(undefined);
        });
        const fixture = await create({
            calendar_id: CALENDAR,
            trip_direction: '1',
            trip_block_id: BLOCK,
        });

        expect(mark).not.toHaveBeenCalled();
        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('値が無い URL は今までどおり（向きは上りに補い、ダイヤが無ければ取らない）', async () => {
        const fixture = await create({});

        expect(mark).not.toHaveBeenCalled();
        expect(fetchTripBlocks).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('存在しない列車の運行（api が null を返し、空の配列になる）は、取得のあとで見つからない表示にする', async () => {
        const fixture = await create({
            calendar_id: CALENDAR,
            trip_direction: '0',
            trip_block_id: BLOCK,
        });

        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(mark).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(true);
        expect(hasBody(fixture)).toBe(false);
    });

    it('trip_block_id が無いとき、運行が 0 件でも見つからない表示にしない', async () => {
        const fixture = await create({
            calendar_id: CALENDAR,
            trip_direction: '0',
        });

        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
    });

    it('取得の失敗（5xx・通信の失敗）は見つからない表示にせず、今までどおり失敗として扱う', async () => {
        fetchTripBlocks = jest.fn(() => throwError(() => new Error('500')));
        // fetchData() は失敗を投げ直す（既存の振る舞い）。本物の失敗だけ受け流す
        const original = TimetableAllLineComponent.prototype.fetchData;
        jest.spyOn(
            TimetableAllLineComponent.prototype,
            'fetchData',
        ).mockImplementation(function (this: TimetableAllLineComponent) {
            return original.call(this).catch(() => undefined);
        });
        const fixture = await create({
            calendar_id: CALENDAR,
            trip_direction: '0',
            trip_block_id: BLOCK,
        });

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('前の URL の「無い」が遅れて届いても、今の正しい URL を見つからない表示にしない', async () => {
        const first$ = new Subject<undefined>();
        fetchTripBlocks = jest
            .fn()
            .mockReturnValueOnce(first$)
            .mockReturnValue(of(undefined));
        const fixture = await create({
            calendar_id: CALENDAR,
            trip_direction: '0',
            trip_block_id: BLOCK,
        });

        params$.next(
            convertToParamMap({ calendar_id: CALENDAR, trip_direction: '1' }),
        );
        await flush();
        first$.next(undefined);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('見つからない表示から正しい URL へ移ると、本体に戻って取得し題名も付け直す', async () => {
        const fixture = await create({
            calendar_id: 'undefined',
            trip_direction: '0',
        });
        expect(hasNotFound(fixture)).toBe(true);
        setTitle.mockClear();

        params$.next(
            convertToParamMap({ calendar_id: CALENDAR, trip_direction: '0' }),
        );
        await flush();
        fixture.detectChanges();

        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(setTitle).toHaveBeenCalledWith(
            expect.stringContaining('全線時刻表'),
        );
    });

    it('見つからない表示でも操作帯は出し、本体の表だけを置き換える', async () => {
        const fixture = await create({
            calendar_id: 'undefined',
            trip_direction: '0',
        });

        expect(hasNotFound(fixture)).toBe(true);
        expect(hasBand(fixture)).toBe(true);
        expect(hasBody(fixture)).toBe(false);
    });

    it('見つからない表示の操作帯でダイヤを選ぶと、不正な値を持ち越さず Router で遷移する', async () => {
        const fixture = await create({
            calendar_id: CALENDAR,
            trip_direction: 'abc',
        });
        navigate.mockClear();

        fixture.componentInstance.onCalendarChange(
            '99999999-2222-3333-4444-555555555555',
        );

        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'all-line',
            { calendar_id: '99999999-2222-3333-4444-555555555555' },
        ]);
    });

    it('存在しない運行の取得が遅れて届く間に、値の無い URL へ移っても、見つからない表示にしない', async () => {
        const first$ = new Subject<undefined>();
        fetchTripBlocks = jest
            .fn()
            .mockReturnValueOnce(first$)
            .mockReturnValue(of(undefined));
        const fixture = await create({
            calendar_id: CALENDAR,
            trip_direction: '0',
            trip_block_id: BLOCK,
        });

        params$.next(convertToParamMap({}));
        await flush();
        first$.next(undefined);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
    });

    it('見つからない表示のとき、題名を上書きしない', async () => {
        await create({ calendar_id: 'undefined', trip_direction: '0' });
        TestBed.inject(TimetableAllLineStore).setTripDirection(1);
        TestBed.tick();

        expect(setTitle).not.toHaveBeenCalled();
    });

    it('見つからない表示のとき、読み込みの帯は出さない', async () => {
        const fixture = await create({
            calendar_id: 'undefined',
            trip_direction: '0',
        });
        TestBed.inject(TimetableAllLineStore).enableLoading();
        fixture.detectChanges();

        expect(
            fixture.nativeElement.querySelector('mat-progress-bar'),
        ).toBeNull();
    });
});

describe('TimetableAllLineComponent の読み込み中', () => {
    let fixture: ComponentFixture<TimetableAllLineComponent>;
    let tripBlocks$: Subject<undefined>;
    let stations$: Observable<undefined>;
    let fetchTripBlocksCalls = 0;
    let canEditTimetable: boolean;

    beforeEach(() => {
        stations$ = of(undefined);
    });

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const query = (selector: string) =>
        (fixture.nativeElement as HTMLElement).querySelector(selector);

    const setup = async (
        params: Record<string, string>,
        beforeCreate?: (
            store: InstanceType<typeof TimetableAllLineStore>,
        ) => void,
    ) => {
        tripBlocks$ = new ReplaySubject<undefined>(1);
        fetchTripBlocksCalls = 0;
        canEditTimetable = false;
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap(params)),
                        snapshot: { params },
                    },
                },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        fetchSpecialTripContext: () => of(undefined),
                        specialTripContext: signal(null),
                        operationScope: signal(null),
                        fetchStations: () => stations$,
                        fetchTripBlocks: () => {
                            fetchTripBlocksCalls++;
                            return tripBlocks$;
                        },
                        deleteTripFromTripBlock: () => of(undefined),
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                {
                    provide: ConfirmDialogService,
                    useValue: { open: () => ({ afterClosed: () => of(true) }) },
                },
                { provide: CalendarSelectDialogService, useValue: {} },
                {
                    provide: UserState,
                    useValue: { canEditTimetable: () => canEditTimetable },
                },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: {
                    imports: [LazyOptionsDirective],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();
        beforeCreate?.(TestBed.inject(TimetableAllLineStore));
        fixture = TestBed.createComponent(TimetableAllLineComponent);
        fixture.detectChanges();
    };

    afterEach(() => {
        jest.restoreAllMocks();
        fixture.destroy();
    });

    it('ダイヤがあって取り終わるまでは、表の骨組みを出し、本物の表は出さない', async () => {
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });

        expect(query('[data-testid="all-line-table-skeleton"]')).not.toBeNull();
        expect(query('app-timetable-all-line-table')).toBeNull();
        // 路線の絞り込みは自分で骨組みを出すので、取る前から置く
        expect(query('app-timetable-all-line-route-filter')).not.toBeNull();
    });

    it('取り終えたら骨組みを消して表を出す', async () => {
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });

        tripBlocks$.next(undefined);
        tripBlocks$.complete();
        await flush();
        fixture.detectChanges();

        expect(query('[data-testid="all-line-table-skeleton"]')).toBeNull();
        expect(query('app-timetable-all-line-table')).not.toBeNull();
    });

    it.each([
        [false, false],
        [true, true],
    ])(
        '編集の操作を出すかは、役割から決めて表に渡す（編集者か=%s なら canEdit=%s）',
        async (isEditor, expected) => {
            await setup({
                calendar_id: '00000000-0000-4000-8000-000000000001',
                trip_direction: '0',
            });
            fixture.destroy();
            canEditTimetable = isEditor;
            fixture = TestBed.createComponent(TimetableAllLineComponent);
            fixture.detectChanges();
            tripBlocks$.next(undefined);
            tripBlocks$.complete();
            await flush();
            fixture.detectChanges();

            const table = query('app-timetable-all-line-table') as unknown as {
                canEdit: boolean;
            };
            expect(table.canEdit).toBe(expected);
        },
    );

    it('失敗しても骨組みを消す', async () => {
        // fetchData() は失敗を投げ直す（既存の振る舞い）。コンストラクタは受け止めないので、ここだけ受け流す
        const original = TimetableAllLineComponent.prototype.fetchData;
        const spy = jest
            .spyOn(TimetableAllLineComponent.prototype, 'fetchData')
            .mockImplementation(function (this: TimetableAllLineComponent) {
                return original.call(this).catch(() => undefined);
            });
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });

        tripBlocks$.error(new Error('offline'));
        await flush();
        fixture.detectChanges();
        spy.mockRestore();

        expect(query('[data-testid="all-line-table-skeleton"]')).toBeNull();
    });

    it('駅一覧の応答を待たずに、trip-blocks の取得を始める', async () => {
        stations$ = new Subject<undefined>();
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });
        await flush();

        expect(fetchTripBlocksCalls).toBe(1);
        // 片方が残っている間は、まだ取り終わらない
        expect(query('[data-testid="all-line-table-skeleton"]')).not.toBeNull();
    });

    it('駅一覧と trip-blocks の両方が終わってから、骨組みを消す', async () => {
        const stations = new Subject<undefined>();
        stations$ = stations;
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });

        tripBlocks$.next(undefined);
        tripBlocks$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="all-line-table-skeleton"]')).not.toBeNull();

        stations.next(undefined);
        stations.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="all-line-table-skeleton"]')).toBeNull();
    });

    it.each([
        ['駅一覧', true],
        ['trip-blocks', false],
    ])(
        '%s の取得が失敗したら、失敗は fetchData の外へ出て、読み込み中は戻る',
        async (_, stationsFail) => {
            const original = TimetableAllLineComponent.prototype.fetchData;
            let rejected: unknown;
            jest.spyOn(
                TimetableAllLineComponent.prototype,
                'fetchData',
            ).mockImplementation(function (this: TimetableAllLineComponent) {
                return original.call(this).catch((e) => {
                    rejected = e;
                });
            });
            if (stationsFail) {
                stations$ = throwError(() => new Error('offline'));
            }
            await setup({
                calendar_id: '00000000-0000-4000-8000-000000000001',
                trip_direction: '0',
            });
            if (stationsFail) {
                // 失敗を決めるのは両方の取得が終わってから（もう片方は成功で終わらせる）
                tripBlocks$.next(undefined);
                tripBlocks$.complete();
            } else {
                tripBlocks$.error(new Error('offline'));
            }
            await flush();

            expect(rejected).toBeInstanceOf(Error);
            expect(TestBed.inject(TimetableAllLineStore).isLoading()).toBe(
                false,
            );
        },
    );

    it('ダイヤが無ければ骨組みを出さない（検索カードも置かない）', async () => {
        await setup({});

        expect(query('[data-testid="all-line-table-skeleton"]')).toBeNull();
        expect(query('app-timetable-search-card')).toBeNull();
    });

    it('条件を変えて取り直すときは骨組みに戻す', async () => {
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });
        tripBlocks$.next(undefined);
        tripBlocks$.complete();
        await flush();
        fixture.detectChanges();

        tripBlocks$ = new ReplaySubject<undefined>(1);
        fixture.componentInstance.fetchData().catch(() => undefined);
        fixture.detectChanges();

        expect(query('[data-testid="all-line-table-skeleton"]')).not.toBeNull();
    });

    it('入ったときは前の訪問の「取り終えた」を引き継がない', async () => {
        // 向きの無い URL は取得せず置き換えるだけ（取得の始めのリセットでは骨組みに戻らない道）
        jest.spyOn(Router.prototype, 'navigate').mockResolvedValue(true);

        await setup(
            { calendar_id: '00000000-0000-4000-8000-000000000001' },
            (store) => {
                store.setCalendarId('00000000-0000-4000-8000-0000000000aa');
                store.setHasFetchedTripBlocks(true);
            },
        );

        expect(fetchTripBlocksCalls).toBe(0);
        expect(query('[data-testid="all-line-table-skeleton"]')).not.toBeNull();
    });

    it('取得中はプログレスバーがヘッダーの下に出て、スピナーは出さない。取り終えたらバーは消える', async () => {
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });

        const bar = query('mat-progress-bar');
        expect(bar).not.toBeNull();
        expect(bar?.getAttribute('color')).toBe('accent');
        expect(bar?.parentElement?.className).toContain('tw-top-[48px]');
        expect(bar?.parentElement?.className).toContain('md:tw-top-[64px]');
        expect(query('app-loading')).toBeNull();

        tripBlocks$.next(undefined);
        tripBlocks$.complete();
        await flush();
        fixture.detectChanges();

        expect(query('mat-progress-bar')).toBeNull();
    });

    it('取り終えた後の編集・削除の取り直し（fetchTripBlocks を直接呼ぶ道）では骨組みに戻らず、表を出したまま差し替える', async () => {
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });
        tripBlocks$.next(undefined);
        tripBlocks$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="all-line-table-skeleton"]')).toBeNull();
        expect(fetchTripBlocksCalls).toBe(1);

        // 取り直しは終わらせない（取り直しの最中に骨組みへ戻らないことを見る）
        tripBlocks$ = new Subject<undefined>();
        fixture.componentInstance.onClickedDeleteTripInGroup({
            base: { tripNumber: '1' } as never,
            target: { tripId: 't2', tripNumber: '2' } as never,
        });
        await flush();
        fixture.detectChanges();

        expect(fetchTripBlocksCalls).toBe(2);
        expect(query('[data-testid="all-line-table-skeleton"]')).toBeNull();
        expect(query('app-timetable-all-line-table')).not.toBeNull();
    });

    it('ページを離れてすぐ戻ったとき、前のインスタンスの取得が後から終わっても、新しい取得が終わるまで骨組みは消えない', async () => {
        await setup({
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        });
        // 1 つ目の取得が駅を取り終えて trip-blocks を取りに行くまで待つ（待たないと 1 つ目も新しい Subject を受け取る）
        await flush();
        expect(fetchTripBlocksCalls).toBe(1);
        const previousTripBlocks$ = tripBlocks$;
        fixture.destroy();
        tripBlocks$ = new ReplaySubject<undefined>(1);
        fixture = TestBed.createComponent(TimetableAllLineComponent);
        fixture.detectChanges();

        previousTripBlocks$.next(undefined);
        previousTripBlocks$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="all-line-table-skeleton"]')).not.toBeNull();

        tripBlocks$.next(undefined);
        tripBlocks$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="all-line-table-skeleton"]')).toBeNull();
    });
});

describe('TimetableAllLineComponent の帯の操作', () => {
    let component: TimetableAllLineComponent;
    let navigate: jest.SpyInstance;
    const params: Record<string, string> = {
        calendar_id: '00000000-0000-4000-8000-000000000001',
        trip_direction: '1',
    };

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        snapshot: { params },
                        paramMap: of(convertToParamMap(params)),
                    },
                },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        fetchSpecialTripContext: () => of(undefined),
                        specialTripContext: signal(null),
                        operationScope: signal(null),
                        fetchStations: jest.fn(() => of(undefined)),
                        fetchTripBlocks: jest.fn(() => of(undefined)),
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
        navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        component = TestBed.createComponent(
            TimetableAllLineComponent,
        ).componentInstance;
        navigate.mockClear();
    });

    afterEach(() => {
        jest.restoreAllMocks();
        delete params['trip_block_id'];
    });

    it('列車番号のリンクで開いた画面でダイヤ・方向を替えると、trip_block_id を落として全列車に戻す', () => {
        params['trip_block_id'] = 'tb-1';
        component.onCalendarChange('00000000-0000-4000-8000-000000000002');
        component.onDirectionChange(0);
        expect(navigate).toHaveBeenNthCalledWith(1, [
            'timetable',
            'all-line',
            {
                calendar_id: '00000000-0000-4000-8000-000000000002',
                trip_direction: '1',
            },
        ]);
        expect(navigate).toHaveBeenNthCalledWith(2, [
            'timetable',
            'all-line',
            {
                calendar_id: '00000000-0000-4000-8000-000000000001',
                trip_direction: 0,
            },
        ]);
    });

    it('ダイヤを替えると、方向などはそのままで calendar_id だけ替える', () => {
        component.onCalendarChange('00000000-0000-4000-8000-000000000002');
        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'all-line',
            {
                calendar_id: '00000000-0000-4000-8000-000000000002',
                trip_direction: '1',
            },
        ]);
    });

    it('同じダイヤを選んでも移らない', () => {
        TestBed.inject(TimetableAllLineStore).setCalendarId(
            '00000000-0000-4000-8000-000000000001',
        );
        component.onCalendarChange('00000000-0000-4000-8000-000000000001');
        expect(navigate).not.toHaveBeenCalled();
    });

    it('駅を選ぶと、同じダイヤ・方向で駅別時刻表へ移る', () => {
        TestBed.inject(TimetableAllLineStore).setCalendarId(
            '00000000-0000-4000-8000-000000000001',
        );
        TestBed.inject(TimetableAllLineStore).setTripDirection(1);
        component.onStationSelect('st-9');
        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'station',
            {
                calendar_id: '00000000-0000-4000-8000-000000000001',
                station_id: 'st-9',
                trip_direction: 1,
            },
        ]);
    });

    it('臨時ダイヤ S を選んでいるときは、駅別時刻表へも special_id を引き継ぐ', () => {
        const store = TestBed.inject(TimetableAllLineStore);
        store.setCalendarSelection({
            calendarId: '00000000-0000-4000-8000-000000000001',
            specialId: '00000000-0000-4000-8000-0000000000a1',
        });
        store.setTripDirection(1);
        component.onStationSelect('st-9');
        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'station',
            {
                calendar_id: '00000000-0000-4000-8000-000000000001',
                special_id: '00000000-0000-4000-8000-0000000000a1',
                station_id: 'st-9',
                trip_direction: 1,
            },
        ]);
    });

    it('上り下りの切替は、押した向きへ移る', () => {
        component.onDirectionChange(0);
        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'all-line',
            {
                calendar_id: '00000000-0000-4000-8000-000000000001',
                trip_direction: 0,
            },
        ]);
    });
});

describe('TimetableAllLineComponent の圏外の保存', () => {
    let fixture: ComponentFixture<TimetableAllLineComponent>;
    let fetchDataSpy: jest.SpyInstance;
    let originalFetchData: TimetableAllLineComponent['fetchData'];
    let stations$: Observable<undefined>;
    let tripBlocks$: Observable<undefined>;
    let usedTransferred = false;
    const fetchTripBlocks = jest.fn(() => tripBlocks$);
    const save = jest.fn(() => Promise.resolve());
    const restore = jest.fn();

    const stations = [{ stationId: 'st-1' }] as never;
    const agencies = [{ agencyId: 'ag-1' }] as never;
    const routeOrder = ['route-1'];
    const tripBlocks = [{ tripBlockId: 'block-1' }] as never;
    const conditions = {
        calendarId: '00000000-0000-4000-8000-000000000001',
        tripDirection: 0,
        specialId: null,
    };

    const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
    // 次のタスクで失敗する取得。すぐ失敗させると、Zone の Promise と async/await の順序の都合で
    // 「処理されない拒否」と見なされ、ComponentFixture が投げ直してしまう
    const failLater = (message: string) =>
        timer(0).pipe(switchMap(() => throwError(() => new Error(message))));

    const setup = async () => {
        // fetchData() は失敗を投げ直す（既存の振る舞い）。コンストラクタは受け止めないので、
        // 本物の fetchData の失敗だけ受け流す
        originalFetchData = TimetableAllLineComponent.prototype.fetchData;
        const original = originalFetchData;
        fetchDataSpy = jest
            .spyOn(TimetableAllLineComponent.prototype, 'fetchData')
            .mockImplementation(function (this: TimetableAllLineComponent) {
                return original.call(this).catch(() => undefined);
            });
        const params = {
            calendar_id: '00000000-0000-4000-8000-000000000001',
            trip_direction: '0',
        };
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap(params)),
                        snapshot: { params },
                    },
                },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        fetchSpecialTripContext: () => of(undefined),
                        specialTripContext: signal(null),
                        operationScope: signal(null),
                        fetchStations: () => stations$,
                        fetchTripBlocks,
                        usedTransferredTrips: () => usedTransferred,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: AgencyListState,
                    useValue: { agencies: signal(agencies) },
                },
                {
                    provide: RouteStationListState,
                    useValue: {
                        routeStations: signal(
                            routeOrder.map((routeId) => ({ routeId })),
                        ),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
                {
                    provide: UserState,
                    useValue: { canEditTimetable: () => false },
                },
                { provide: OfflineSnapshots, useValue: { save, restore } },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
    };

    afterEach(() => {
        fetchDataSpy.mockRestore();
        fixture?.destroy();
        jest.clearAllMocks();
        restore.mockReset();
        usedTransferred = false;
        fetchTripBlocks.mockClear();
    });

    it('成功したら条件と中身を保存する', async () => {
        stations$ = of(undefined);
        tripBlocks$ = of(undefined);
        await setup();
        TestBed.inject(TimetableAllLineStore).setStations(stations);
        TestBed.inject(TimetableAllLineStore).setTripBlocks(tripBlocks);

        fixture = TestBed.createComponent(TimetableAllLineComponent);
        await flush();

        expect(save).toHaveBeenCalledWith({
            key: 'TimetableAllLine',
            conditions,
            data: { stations, agencies, routeOrder, tripBlocks },
        });
        expect(restore).not.toHaveBeenCalled();
    });

    it('サーバーの削った運行で描いた回は、保存せず、全量を取り直したあとに保存する', async () => {
        stations$ = of(undefined);
        tripBlocks$ = of(undefined);
        usedTransferred = true;
        await setup();
        const store = TestBed.inject(TimetableAllLineStore);
        store.setStations(stations);
        store.setPartialTripBlocks({
            tripBlocks: tripBlocks,
            pageSize: 10,
            listedCount: 1,
        });
        // 取り直しは、全量を入れて「削った運行で埋めた」印を戻す
        const order: string[] = [];
        save.mockImplementationOnce(() => {
            order.push('save');
            return Promise.resolve();
        });
        fetchTripBlocks.mockImplementationOnce(() => {
            order.push('fetch-partial');
            return of(undefined);
        });
        fetchTripBlocks.mockImplementationOnce(() => {
            order.push('fetch-full');
            usedTransferred = false;
            store.setTripBlocks(tripBlocks);
            return of(undefined);
        });

        fixture = TestBed.createComponent(TimetableAllLineComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        await flush();

        expect(order).toEqual(['fetch-partial', 'fetch-full', 'save']);
        expect(store.isPartial()).toBe(false);
        expect(save).toHaveBeenCalledTimes(1);
        expect(save).toHaveBeenCalledWith({
            key: 'TimetableAllLine',
            conditions,
            data: { stations, agencies, routeOrder, tripBlocks },
        });
    });

    it('失敗したら保存した中身を、読み込み中を解く前に戻し、路線の選択を中身に合わせる', async () => {
        stations$ = of(undefined);
        tripBlocks$ = failLater('offline');
        await setup();
        let isLoadingWhenRestored: boolean | undefined;
        restore.mockImplementation(
            (params: { apply: (data: unknown, savedAt: number) => void }) => {
                isLoadingWhenRestored = fixture.componentInstance.isLoading();
                params.apply(
                    {
                        stations: [
                            {
                                stationId: 'st-1',
                                routeStationLists: [
                                    { route: { routeId: 'route-9' } },
                                ],
                            },
                        ],
                        agencies,
                        routeOrder,
                        tripBlocks,
                    },
                    0,
                );
                return Promise.resolve(null);
            },
        );

        fixture = TestBed.createComponent(TimetableAllLineComponent);
        await flush();

        expect(save).not.toHaveBeenCalled();
        expect(restore).toHaveBeenCalledWith({
            key: 'TimetableAllLine',
            conditions,
            apply: expect.any(Function),
        });
        expect(isLoadingWhenRestored).toBe(true);
        expect(TestBed.inject(TimetableAllLineStore).visibleStations()).toEqual(
            [expect.objectContaining({ stationId: 'st-1' })],
        );
        // 戻した駅の路線に選択を合わせている（自社の路線が無いので全路線 ON のフォールバック）
        expect(
            TestBed.inject(TimetableAllLineStore).selectedRouteIds(),
        ).toEqual(['route-9']);
        expect(fixture.componentInstance.isLoading()).toBe(false);
    });

    it('片方が先に失敗しても、もう片方が終わってから戻す', async () => {
        const tripBlocksLate = new Subject<undefined>();
        stations$ = failLater('offline');
        tripBlocks$ = tripBlocksLate;
        await setup();

        fixture = TestBed.createComponent(TimetableAllLineComponent);
        await flush();
        expect(restore).not.toHaveBeenCalled();

        tripBlocksLate.next(undefined);
        tripBlocksLate.complete();
        await flush();

        expect(restore).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
    });

    it('古い取得が失敗しても、保存した中身は戻さない', async () => {
        stations$ = of(undefined);
        // 先の取得の失敗は、取り直しが終わってから手で届ける。
        // 時間で届けると、遅い CI では取り直しより先に届いてしまう（2026-10-28 に CI で落ちた）
        const firstTripBlocks = new Subject<undefined>();
        tripBlocks$ = firstTripBlocks;
        await setup();
        fixture = TestBed.createComponent(TimetableAllLineComponent);
        // 先の取得が trip-blocks を取りに行くまで待つ（取る前に差し替えると先の取得も成功してしまう）
        while (!firstTripBlocks.observed) {
            await new Promise((resolve) => setTimeout(resolve, 0));
        }

        tripBlocks$ = of(undefined);
        await fixture.componentInstance.fetchData();
        firstTripBlocks.error(new Error('offline-first'));
        await flush();

        expect(restore).not.toHaveBeenCalled();
    });

    it('戻す処理が壊れていても、元の取得の失敗を投げ直す', async () => {
        stations$ = of(undefined);
        tripBlocks$ = failLater('offline');
        await setup();
        restore.mockRejectedValue(new Error('restore broken'));

        fixture = TestBed.createComponent(TimetableAllLineComponent);
        await flush();

        // コンストラクタの取得は失敗を受け流すので、本物の fetchData を直接呼んで確かめる
        await expect(
            originalFetchData.call(fixture.componentInstance),
        ).rejects.toThrow('offline');

        expect(restore).toHaveBeenCalled();
        expect(fixture.componentInstance.isLoading()).toBe(false);
        expect(
            TestBed.inject(TimetableAllLineStore).hasFetchedTripBlocks(),
        ).toBe(true);
    });
});

describe('TimetableAllLineComponent がストアから読む名前', () => {
    const route = (routeId: string) => ({
        routeStationListId: routeId,
        route: { routeId, routeName: routeId },
    });
    const rawStations = [
        {
            stationId: 'st-1',
            stationName: 'A',
            routeStationLists: [route('r1')],
        },
        {
            stationId: 'st-2',
            stationName: 'B',
            routeStationLists: [route('r2')],
        },
    ] as never;
    const tripBlocks = [
        {
            tripBlockId: 'tb-1',
            trips: [
                {
                    tripId: 't-1',
                    tripBlockId: 'tb-1',
                    times: [
                        {
                            stationId: 'st-1',
                            stopSequence: 1,
                            arrivalTime: null,
                            departureTime: '05:00:00',
                        },
                    ],
                },
            ],
        },
    ] as never;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap({})),
                        snapshot: { params: {} },
                    },
                },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        fetchSpecialTripContext: () => of(undefined),
                        specialTripContext: signal(null),
                        operationScope: signal(null),
                        fetchStations: () => of(undefined),
                        fetchTripBlocks: () => of(undefined),
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
    });

    it('stations は取得したままの駅でなく、路線で絞った表示駅を読む', () => {
        const store = TestBed.inject(TimetableAllLineStore);
        const component = TestBed.createComponent(
            TimetableAllLineComponent,
        ).componentInstance;
        store.setStations(rawStations);
        store.setSelectedRouteIds(['r1']);

        expect(store.stations().length).toBe(2);
        expect(component.stations().map((s) => s.stationId)).toEqual(['st-1']);
    });

    it('pageSettings は件数（length）を列に出す列車の本数にしたものを読む', () => {
        const store = TestBed.inject(TimetableAllLineStore);
        const component = TestBed.createComponent(
            TimetableAllLineComponent,
        ).componentInstance;
        store.setStations(rawStations);
        store.setTripBlocks(tripBlocks);
        store.setSelectedRouteIds(['r1']);
        store.setPageSettings({ pageIndex: 0, pageSize: 10, length: 0 });

        expect(store.pageSettings().length).toBe(0);
        expect(component.pageSettings()).toEqual({
            pageIndex: 0,
            pageSize: 10,
            length: 1,
        });
        expect(component.trips().map((t) => t.tripId)).toEqual(['t-1']);
    });
});

describe('TimetableAllLineComponent の古い operation_calendar_id', () => {
    const CAL = '00000000-0000-4000-8000-000000000001';
    const SPECIAL = '00000000-0000-4000-8000-000000000002';
    const trip = (tripId: string, calendarId: string) =>
        ({
            tripId,
            tripBlockId: `b-${tripId}`,
            calendarId,
            tripNumber: '1',
            times: [],
        }) as never;

    const setUp = async (
        params: Record<string, string>,
        specials: { calendarId: string; calendarName: string }[] = [
            { calendarId: SPECIAL, calendarName: '花博臨' },
        ],
    ) => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap(params)),
                        snapshot: { params },
                    },
                },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        specialTripContext: signal({
                            openCalendarId: CAL,
                            specials: specials.map((s) => ({
                                ...s,
                                dates: '3/19',
                            })),
                            cancelDates: '',
                        }),
                        operationScope: signal(
                            buildCalendarOperationScope(
                                CAL,
                                new Map([
                                    [CAL, []],
                                    [SPECIAL, []],
                                ]),
                            ),
                        ),
                        fetchStations: jest.fn(() => of(undefined)),
                        fetchTripBlocks: jest.fn(() => of(undefined)),
                        fetchSpecialTripContext: jest.fn(() => of(undefined)),
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({}),
                        calendars: signal([]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: {
                    imports: [
                        LazyOptionsDirective,
                        MatButtonModule,
                        DateFnsPipe,
                    ],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        const fixture = TestBed.createComponent(TimetableAllLineComponent);
        fixture.detectChanges();
        navigate.mockClear();
        return { fixture, navigate };
    };

    const notice = (fixture: ComponentFixture<TimetableAllLineComponent>) =>
        (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="all-line-assign-notice"]',
        );

    afterEach(() => jest.restoreAllMocks());

    it('operation_calendar_id 付きで開いても、割り当て中の案内は出さない', async () => {
        const { fixture } = await setUp({
            calendar_id: CAL,
            trip_direction: '0',
            operation_calendar_id: SPECIAL,
        });
        expect(notice(fixture)).toBeNull();
        expect(fixture.componentInstance.notFound()).toBe(false);
    });

    it('operation_calendar_id が不正でも、見つからない表示にしない（無視する）', async () => {
        const { fixture } = await setUp({
            calendar_id: CAL,
            trip_direction: '0',
            operation_calendar_id: 'abc',
        });
        expect(fixture.componentInstance.notFound()).toBe(false);
        expect(notice(fixture)).toBeNull();
    });

    it('編集は、operation_calendar_id 付きで開いても付けずに列車のダイヤで開く', async () => {
        const { fixture, navigate } = await setUp({
            calendar_id: CAL,
            trip_direction: '0',
            operation_calendar_id: SPECIAL,
        });
        fixture.componentInstance.onClickedEditButton(trip('t', CAL));
        expect(navigate).toHaveBeenCalledWith([
            '/admin/timetable',
            'update',
            { calendar_id: CAL, trip_block_id: 'b-t' },
        ]);
    });
});

describe('TimetableAllLineComponent の臨時ダイヤの選択', () => {
    const P = '00000000-0000-4000-8000-000000000001';
    const S = '00000000-0000-4000-8000-0000000000a1';
    const OTHER = '00000000-0000-4000-8000-0000000000a2';
    const mark = jest.fn();
    const clear = jest.fn();
    const setTitle = jest.fn();
    let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let navigate: jest.SpyInstance;
    let contextValue: unknown;
    let fetchSpecialTripContext: jest.Mock;

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    const tripBlock = (id: string, calendarId: string, time: string) =>
        ({
            tripBlockId: id,
            trips: [
                {
                    tripId: `${id}-trip`,
                    tripBlockId: id,
                    calendarId,
                    tripNumber: id,
                    times: [
                        {
                            timeId: id,
                            stationId: 'st-1',
                            stopSequence: 1,
                            arrivalTime: time,
                            departureTime: time,
                            arrivalDays: 0,
                            departureDays: 0,
                        },
                    ],
                },
            ],
        }) as never;
    const blocks = [
        tripBlock('regular', P, '09:00:00'),
        tripBlock('replaced', P, '09:30:00'),
        tripBlock('onS', S, '10:00:00'),
        tripBlock('onOther', OTHER, '11:00:00'),
    ];
    const special = (
        calendarId: string,
        calendarName: string,
        ids: string[],
    ) => ({
        calendarId,
        calendarName,
        dates: '3/19',
        operatingDates: ['2027-03-19'],
        replacedTripIds: ids,
    });
    const fullContext = () => ({
        openCalendarId: P,
        specials: [
            special(S, '花博臨', ['replaced-trip']),
            special(OTHER, '別の臨', []),
        ],
        cancelDates: '9/19',
    });

    async function create(params: Record<string, string>) {
        params$ = new BehaviorSubject(convertToParamMap(params));
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: params$, snapshot: { params } },
                },
                { provide: PageNotFound, useValue: { mark, clear } },
                { provide: PageMeta, useValue: { setTitle } },
                {
                    provide: TimetableAllLineService,
                    useValue: {
                        fetchSpecialTripContext,
                        operationScope: signal(null),
                        fetchStations: () => of(undefined),
                        fetchTripBlocks: () => {
                            const store = TestBed.inject(TimetableAllLineStore);
                            store.setStations([
                                {
                                    stationId: 'st-1',
                                    stationName: 'st-1',
                                    routeStationLists: [
                                        {
                                            routeStationListId: 'r1',
                                            route: {
                                                routeId: 'r1',
                                                routeName: 'r1',
                                            },
                                        },
                                    ],
                                } as never,
                            ]);
                            store.setTripBlocks(blocks);
                            return of(undefined);
                        },
                        usedTransferredTrips: () => false,
                        publishFirstPage: jest.fn(),
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: {
                        entityMap: signal({
                            [P]: {
                                calendarId: P,
                                calendarName: '平日',
                                startDate: '2026-03-14',
                            },
                        }),
                        calendars: signal([]),
                    },
                },
                {
                    provide: SpecialCalendarListState,
                    useValue: {
                        specials: signal([
                            {
                                ...special(S, '花博臨', []),
                                parentCalendarIds: [P],
                                startDate: '2027-03-19',
                            },
                        ]),
                    },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                { provide: ConfirmDialogService, useValue: {} },
                { provide: CalendarSelectDialogService, useValue: {} },
            ],
        })
            .overrideComponent(TimetableAllLineComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
        navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        const fixture = TestBed.createComponent(TimetableAllLineComponent);
        fixture.detectChanges();
        await flush();
        fixture.detectChanges();
        return fixture;
    }

    const tripIds = (f: ComponentFixture<TimetableAllLineComponent>) =>
        f.componentInstance.trips().map((t) => t.tripId);

    beforeEach(() => {
        contextValue = fullContext();
        fetchSpecialTripContext = jest.fn(() => {
            TestBed.inject(TimetableAllLineStore).setSpecialTripContext(
                contextValue as never,
            );
            return of(undefined);
        });
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    it('臨時 S を開くと、置き換えた列車と別の臨時の列車が無く、S の列車に ◆、◇ は無い', async () => {
        const f = await create({
            calendar_id: P,
            special_id: S,
            trip_direction: '0',
        });

        expect(mark).not.toHaveBeenCalled();
        expect(tripIds(f)).toEqual(['regular-trip', 'onS-trip']);
        expect([...f.componentInstance.specialMarks().entries()]).toEqual([
            ['onS-trip', 'special'],
        ]);
    });

    it('定期を開くと、今のまま臨時を混ぜ、運休日つきの列車に ◇ を付ける', async () => {
        const f = await create({ calendar_id: P, trip_direction: '0' });

        expect(tripIds(f)).toHaveLength(4);
        const marks = f.componentInstance.specialMarks();
        expect(marks.get('onS-trip')).toBe('special');
        expect(marks.get('onOther-trip')).toBe('special');
    });

    it('special_id だけの URL は見つからない表示にして、取得しない', async () => {
        await create({ special_id: S, trip_direction: '0' });

        expect(mark).toHaveBeenCalledTimes(1);
        expect(fetchSpecialTripContext).not.toHaveBeenCalled();
    });

    it('文脈に S が無い URL は見つからない表示にする', async () => {
        contextValue = {
            ...fullContext(),
            specials: [special(OTHER, '別の臨', [])],
        };
        const f = await create({
            calendar_id: P,
            special_id: S,
            trip_direction: '0',
        });

        expect(mark).toHaveBeenCalledTimes(1);
        expect(f.componentInstance.notFound()).toBe(true);
    });

    it('文脈が取れなかった（null）ときは、親の定期の姿で出す', async () => {
        contextValue = null;
        const f = await create({
            calendar_id: P,
            special_id: S,
            trip_direction: '0',
        });

        expect(mark).not.toHaveBeenCalled();
        expect(tripIds(f)).toHaveLength(4);
        expect(f.componentInstance.specialMarks().size).toBe(0);
    });

    it('S から定期へ移ると、外した列車が戻り、題名と要約から S の名前が消える', async () => {
        const f = await create({
            calendar_id: P,
            special_id: S,
            trip_direction: '0',
        });
        expect(f.componentInstance.pageTitle()).toContain('花博臨');
        expect(summaryPartsText(f.componentInstance.summaryLead())).toContain(
            '花博臨',
        );

        params$.next(
            convertToParamMap({ calendar_id: P, trip_direction: '0' }),
        );
        await flush();
        f.detectChanges();

        expect(tripIds(f)).toHaveLength(4);
        expect(f.componentInstance.pageTitle()).not.toContain('花博臨');
        expect(
            summaryPartsText(f.componentInstance.summaryLead()),
        ).not.toContain('花博臨');
    });

    it('題名と要約には「ダイヤ名 臨時の名前」が入る', async () => {
        const f = await create({
            calendar_id: P,
            special_id: S,
            trip_direction: '0',
        });

        expect(summaryPartsText(f.componentInstance.summaryLead())).toBe(
            '2026/3/14改正 平日 花博臨 上り',
        );
        expect(f.componentInstance.pageTitle()).toBe(
            '全線時刻表（上り・2026/3/14改正 平日・花博臨）',
        );
    });

    it('S のときのダイヤ替えは encode した値を受け、special_id も付けて移る', async () => {
        const f = await create({
            calendar_id: P,
            special_id: S,
            trip_direction: '0',
        });
        navigate.mockClear();

        f.componentInstance.onCalendarChange(`${P}:${OTHER}`);
        f.componentInstance.onCalendarChange(P);

        expect(navigate).toHaveBeenNthCalledWith(1, [
            'timetable',
            'all-line',
            { calendar_id: P, special_id: OTHER, trip_direction: '0' },
        ]);
        // 臨時から同じ親の定期へ戻れる。special_id は持ち越さない
        expect(navigate).toHaveBeenNthCalledWith(2, [
            'timetable',
            'all-line',
            { calendar_id: P, trip_direction: '0' },
        ]);
    });

    it('サーバーでは親と S のタグを付ける', async () => {
        const addCacheTags = jest.fn();
        TestBed.configureTestingModule({
            providers: [
                { provide: PLATFORM_ID, useValue: 'server' },
                {
                    provide: SsrResponse,
                    useValue: { addCacheTags, setCachePolicy: jest.fn() },
                },
            ],
        });
        await create({ calendar_id: P, special_id: S, trip_direction: '0' });

        expect(addCacheTags).toHaveBeenCalledWith([
            calendarCacheTag(P),
            calendarCacheTag(S),
        ]);
    });
});
