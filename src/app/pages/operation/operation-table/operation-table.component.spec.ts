import { NO_ERRORS_SCHEMA, PLATFORM_ID, Provider, signal } from '@angular/core';
import {
    ComponentFixture,
    DeferBlockState,
    TestBed,
} from '@angular/core/testing';
import {
    ActivatedRoute,
    Router,
    convertToParamMap,
    provideRouter,
} from '@angular/router';
import {
    BehaviorSubject,
    Observable,
    Subject,
    of,
    switchMap,
    throwError,
    timer,
} from 'rxjs';

import { OfflineSnapshots } from 'src/app/core/offline/offline-snapshots';
import { NotificationService } from 'src/app/core/services/notification.service';
import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { calendarCacheTag } from 'src/app/core/ssr/cache-control';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { OperationTableComponent } from './operation-table.component';
import { OperationTableService } from './services/operation-table.service';
import { OperationTableStore } from './stores/operation-table.store';
import {
    SERVER_RENDERED_CARDS,
    pruneOperationTrips,
} from './utils/prune-operation-trips.util';

const deviceStorageStub = {
    provide: DeviceStorage,
    useValue: {
        getItem: () => Promise.resolve(null),
        setItem: () => Promise.resolve(),
        removeItem: () => Promise.resolve(),
    },
};

describe('OperationTableComponent', () => {
    let component: OperationTableComponent;
    let fixture: ComponentFixture<OperationTableComponent>;
    let router: Router;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [OperationTableComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                {
                    provide: OperationTableService,
                    useValue: {
                        fetchCalendar: () => of(undefined),
                        fetchOperationTrips: () => of(undefined),
                        fetchTripClasses: () => of(undefined),
                        fetchItineraryLinks: () => of(undefined),
                        fetchSpecial: () => of(true),
                        usedTransferredTrips: () => false,
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([]) },
                },
                {
                    provide: NotificationService,
                    useValue: { open: () => {} },
                },
            ],
        })
            .overrideComponent(OperationTableComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars(['todays-calendar-id']);

        router = TestBed.inject(Router);
    });

    const createComponent = () => {
        fixture = TestBed.createComponent(OperationTableComponent);
        component = fixture.componentInstance;
    };

    it('should create', () => {
        createComponent();
        expect(component).toBeTruthy();
    });

    it('無パラメータ時は今日の calendar_id へ replaceUrl でフォールバックする', () => {
        const navigateSpy = jest
            .spyOn(router, 'navigate')
            .mockResolvedValue(true);

        createComponent();

        expect(navigateSpy).toHaveBeenCalledWith(
            ['/operation/table', { calendar_id: 'todays-calendar-id' }],
            { replaceUrl: true },
        );
    });

    it('onCalendarChange で calendar_id を差し替えて遷移する', () => {
        const navigateSpy = jest
            .spyOn(router, 'navigate')
            .mockResolvedValue(true);

        createComponent();
        navigateSpy.mockClear();

        component.onCalendarChange({
            calendarId: 'next-calendar-id',
            specialId: null,
        });

        expect(navigateSpy).toHaveBeenCalledWith([
            '/operation/table',
            { calendar_id: 'next-calendar-id' },
        ]);
    });

    it('onCalendarChange: 臨時を選ぶと calendar_id と special_id で遷移する', () => {
        const navigateSpy = jest
            .spyOn(router, 'navigate')
            .mockResolvedValue(true);

        createComponent();
        navigateSpy.mockClear();

        component.onCalendarChange({
            calendarId: 'parent-id',
            specialId: 'special-id',
        });

        expect(navigateSpy).toHaveBeenCalledWith([
            '/operation/table',
            { calendar_id: 'parent-id', special_id: 'special-id' },
        ]);
    });

    it('onCalendarChange: 空値では遷移しない', () => {
        const navigateSpy = jest
            .spyOn(router, 'navigate')
            .mockResolvedValue(true);

        createComponent();
        navigateSpy.mockClear();

        component.onCalendarChange({ calendarId: '', specialId: null });

        expect(navigateSpy).not.toHaveBeenCalled();
    });

    it('isCardVisible: 群未選択時は常に true（全カード表示）', () => {
        createComponent();
        expect(component.isCardVisible('11')).toBe(true);
    });

    it('groupNameFor: 群は運用番号から導く（リアルタイム運用情報と同じ規則）', () => {
        createComponent();

        expect(component.groupNameFor('31')).toBe('3群');
        expect(component.groupNameFor('91G')).toBe('G群（東横線）');
        expect(component.groupNameFor('79')).toBe('7群');
    });

    it('groupNameFor: 休車（運用番号100）は「休」', () => {
        createComponent();

        expect(component.groupNameFor('100')).toBe('休');
    });

    it('groupNameFor: 導けない運用番号なら undefined を返す（バッジ非表示）', () => {
        createComponent();

        expect(component.groupNameFor('K11')).toBeUndefined();
    });

    it('fetchData: 取得に失敗しても読み込み中を解く（通信断では保存済みのデータでカードを出す）', async () => {
        createComponent();
        const service = TestBed.inject(OperationTableService);
        jest.spyOn(service, 'fetchOperationTrips').mockReturnValue(
            throwError(() => new Error('offline')),
        );

        await expect(component.fetchData()).rejects.toThrow('offline');

        expect(TestBed.inject(OperationTableStore).isLoading()).toBe(false);
    });

    describe('isEmpty: 運用が 0 件のときの案内', () => {
        beforeEach(() => {
            createComponent();
            TestBed.inject(OperationTableStore).setCalendar({
                calendarId: 'c1',
            } as never);
            TestBed.inject(OperationTableStore).setOperationTrips([]);
        });

        it('取得中は出さない（届く前に「登録されていません」と見せない）', () => {
            TestBed.inject(OperationTableStore).enableLoading();
            TestBed.inject(OperationTableStore).setHasFetchedOperationTrips(
                false,
            );

            expect(component.isEmpty()).toBe(false);
        });

        it('取得が終わって 0 件なら出す', () => {
            TestBed.inject(OperationTableStore).setHasFetchedOperationTrips(
                true,
            );

            expect(component.isEmpty()).toBe(true);
        });
    });

    it('placeholderHeight: 見出しと余白 63px + 列車 32px + つなぎの行 8px', () => {
        createComponent();
        const trip = (tripDirection: number, depotIn = false) => ({
            trip: {
                tripId: `t${tripDirection}`,
                tripDirection,
                depotIn,
                depotOut: false,
            },
        });

        // 上り → 上り（つなぎ）→ 下り（折り返し）→ 下りで入庫（つなぎ）→ 下り（入庫後なのでつながない）
        const operationTrip = {
            operation: { operationId: 'op-1' },
            trips: [trip(0), trip(0), trip(1), trip(1, true), trip(1)],
        } as unknown as OperationTripsDto;

        expect(component.placeholderHeight(operationTrip)).toBe(
            63 + 5 * 32 + 2 * 8,
        );
    });

    it('placeholderHeight: 5 枚目からの列車を削っても、削る前と同じ高さになる', () => {
        createComponent();
        const tripOperationList = (
            operationNumber: string,
            i: number,
            tripDirection: number,
            depotIn = false,
            depotOut = false,
        ) => ({
            tripOperationListId: `tol-${operationNumber}-${i}`,
            startTime: { timeId: 'a' },
            trip: {
                tripId: `t-${operationNumber}-${i}`,
                tripNumber: `${i}K`,
                tripDirection,
                depotIn,
                depotOut,
                times: [{ timeId: 'x' }],
            },
        });
        const sorted = ['11', '12', '13', '14', '21', '22', '31'].map(
            (n, k) =>
                ({
                    operation: { operationId: `op-${n}`, operationNumber: n },
                    trips: [
                        tripOperationList(n, 0, 0, false, true),
                        tripOperationList(n, 1, 0),
                        tripOperationList(n, 2, 1),
                        tripOperationList(n, 3, 1, true),
                        ...(k % 2 ? [tripOperationList(n, 4, 1)] : []),
                    ],
                }) as unknown as OperationTripsDto,
        );

        const pruned = pruneOperationTrips(sorted, SERVER_RENDERED_CARDS);

        expect(pruned[5]).not.toEqual(sorted[5]);
        for (const [i, operationTrip] of sorted.entries()) {
            expect(component.placeholderHeight(pruned[i])).toBe(
                component.placeholderHeight(operationTrip),
            );
        }
    });

    describe('fetchData: サーバーの削った列車で描いた回', () => {
        it('圏外用の保存は全量を取り直したあとにする（削った列車は保存しない）', async () => {
            createComponent();
            const store = TestBed.inject(OperationTableStore);
            const service = TestBed.inject(OperationTableService);
            const saveSpy = jest
                .spyOn(store, 'saveOfflineSnapshot')
                .mockResolvedValue(undefined);
            store.setCalendarId('cal-1');
            store.setPartialOperationTrips([]);
            jest.spyOn(service, 'usedTransferredTrips').mockReturnValue(true);
            const refetch = jest
                .spyOn(service, 'fetchOperationTrips')
                .mockReturnValueOnce(of(undefined))
                .mockImplementationOnce(() => {
                    store.setOperationTrips([]);
                    return of(undefined);
                });

            await component.fetchData();
            expect(saveSpy).not.toHaveBeenCalled();
            expect(store.isPartial()).toBe(true);

            // 次の描画のあとに全量を取り直し、届いてから保存する
            fixture.detectChanges();
            await new Promise((resolve) => setTimeout(resolve, 0));

            expect(refetch).toHaveBeenCalledTimes(2);
            expect(store.isPartial()).toBe(false);
            expect(saveSpy).toHaveBeenCalledTimes(1);
        });
    });

    describe('fetchData: つながりの取得', () => {
        it('つながりの取得が失敗しても fetchData は成功し、読み込み中を解く', async () => {
            createComponent();
            const service = TestBed.inject(OperationTableService);
            jest.spyOn(service, 'fetchItineraryLinks').mockReturnValue(
                throwError(() => new Error('500')),
            );

            await expect(component.fetchData()).resolves.toBeUndefined();

            expect(TestBed.inject(OperationTableStore).isLoading()).toBe(false);
        });

        it('種別の取得が失敗したら、これまでどおり fetchData は失敗する', async () => {
            createComponent();
            const service = TestBed.inject(OperationTableService);
            jest.spyOn(service, 'fetchTripClasses').mockReturnValue(
                throwError(() => new Error('tripClasses failed')),
            );

            await expect(component.fetchData()).rejects.toThrow(
                'tripClasses failed',
            );
        });
    });

    describe('placeholderHeight: 前後の運用の文言', () => {
        const end = (p: object) =>
            ({
                stationId: 's',
                rule: 2,
                operationNumber: '12K',
                ...p,
            }) as never;
        const operationTrip = {
            operation: { operationId: 'op-1' },
            trips: [
                { trip: { tripId: 't1', tripDirection: 0, depotIn: true } },
                { trip: { tripId: 't2', tripDirection: 1, depotIn: true } },
            ],
        } as unknown as OperationTripsDto;
        const base = 63 + 2 * 32;

        const heightWith = (links: object[]) => {
            createComponent();
            TestBed.inject(OperationTableStore).setItineraryLinks(
                links as never,
            );
            fixture.detectChanges();
            return component.placeholderHeight(operationTrip);
        };

        it('つながりが無ければ増えない', () => {
            expect(heightWith([])).toBe(base);
        });

        it('頭は 24px 増える', () => {
            expect(
                heightWith([
                    {
                        tripId: 't1',
                        operationId: 'op-1',
                        previous: end({}),
                        next: null,
                    },
                ]),
            ).toBe(base + 24);
        });

        it('末尾は 24px 増える', () => {
            expect(
                heightWith([
                    {
                        tripId: 't2',
                        operationId: 'op-1',
                        previous: null,
                        next: end({}),
                    },
                ]),
            ).toBe(base + 24);
        });

        it('列車の途中の切り替えは 1 件ごとに 20px 増える', () => {
            expect(
                heightWith([
                    {
                        tripId: 't1',
                        operationId: 'op-1',
                        previous: null,
                        next: end({ rule: 1 }),
                    },
                    {
                        tripId: 't2',
                        operationId: 'op-1',
                        previous: null,
                        next: end({ rule: 1 }),
                    },
                ]),
            ).toBe(base + 40);
        });
    });

    it('isCardVisible: 選択した群の運用だけを出す', () => {
        TestBed.inject(OperationTableStore).setSelectedGroupNames(['7群']);
        createComponent();

        expect(component.isCardVisible('79')).toBe(true);
        expect(component.isCardVisible('11')).toBe(false);
    });
});

describe('OperationTableComponent の読み込み中', () => {
    let fixture: ComponentFixture<OperationTableComponent>;
    let trips$: Subject<undefined>;

    // jsdom には IntersectionObserver が無い。zoneless の detectChanges は afterRender まで回り、
    // @defer の on viewport が観測を始めるため、何も通知しない代役を置く（描画は getDeferBlocks で進める）
    const originalObserver = globalThis.IntersectionObserver;
    beforeAll(() => {
        globalThis.IntersectionObserver = class {
            observe(): void {}
            unobserve(): void {}
            disconnect(): void {}
            takeRecords(): IntersectionObserverEntry[] {
                return [];
            }
        } as never;
    });
    afterAll(() => {
        globalThis.IntersectionObserver = originalObserver;
    });

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const query = (selector: string) =>
        (fixture.nativeElement as HTMLElement).querySelector(selector);

    beforeEach(async () => {
        trips$ = new Subject<undefined>();
        await TestBed.configureTestingModule({
            imports: [OperationTableComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(
                            convertToParamMap({
                                calendar_id:
                                    '00000000-0000-4000-8000-000000000001',
                            }),
                        ),
                    },
                },
                {
                    provide: OperationTableService,
                    useValue: {
                        fetchCalendar: () => of(undefined),
                        fetchOperationTrips: () => trips$,
                        fetchTripClasses: () => of(undefined),
                        fetchItineraryLinks: () => of(undefined),
                        fetchSpecial: () => of(true),
                        usedTransferredTrips: () => false,
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([]) },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
            ],
        })
            .overrideComponent(OperationTableComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars(['cal-1']);
    });

    afterEach(() => {
        fixture.destroy();
    });

    const finishFetch = async () => {
        trips$.next(undefined);
        trips$.complete();
        await flush();
        fixture.detectChanges();
    };

    it('取り終わるまでは骨組みを出し、空表示もカードも出さない', () => {
        fixture = TestBed.createComponent(OperationTableComponent);
        TestBed.inject(OperationTableStore).setCalendar({
            calendarId: 'cal-1',
        } as never);
        fixture.detectChanges();

        expect(
            query('[data-testid="operation-table-skeleton"]'),
        ).not.toBeNull();
        expect(query('app-empty-state')).toBeNull();
        expect(query('app-operation-table-card')).toBeNull();
    });

    it('取り終えたら骨組みを消す', async () => {
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();

        await finishFetch();

        expect(query('[data-testid="operation-table-skeleton"]')).toBeNull();
    });

    it('取り終えて 0 件なら空表示を出す', async () => {
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();
        TestBed.inject(OperationTableStore).setCalendar({
            calendarId: 'cal-1',
        } as never);

        await finishFetch();

        expect(query('app-empty-state')).not.toBeNull();
    });

    it('描いたカードは、画面の外の描画を省き（content-visibility）、省く間の高さは場所取りと同じにする', async () => {
        const operationTrip = {
            operation: { operationNumber: '11', operationId: 'op-1' },
            trips: [
                {
                    trip: {
                        tripId: 't0',
                        tripDirection: 0,
                        depotIn: false,
                        depotOut: false,
                    },
                },
            ],
        } as unknown as OperationTripsDto;
        TestBed.inject(OperationTableStore).setOperationTrips([operationTrip]);
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();
        await finishFetch();

        const blocks = await fixture.getDeferBlocks();
        await blocks[0].render(DeferBlockState.Complete);
        fixture.detectChanges();

        const card = query('app-operation-table-card') as HTMLElement;
        expect(card.classList).toContain('[content-visibility:auto]');
        expect(card.style.getPropertyValue('contain-intrinsic-size')).toBe(
            `auto ${fixture.componentInstance.placeholderHeight(operationTrip)}px`,
        );
    });

    it('5 枚目からのカードは、isPartial の間は場所取りのまま描かず、全量が届くと描く', async () => {
        const operationTrips = ['11', '12', '13', '14', '21'].map(
            (n) =>
                ({
                    operation: { operationNumber: n, operationId: `op-${n}` },
                    trips: [
                        {
                            tripOperationListId: `tol-${n}`,
                            trip: {
                                tripId: `t-${n}`,
                                tripDirection: 0,
                                depotIn: false,
                                depotOut: false,
                            },
                        },
                    ],
                }) as unknown as OperationTripsDto,
        );
        const store = TestBed.inject(OperationTableStore);
        store.setPartialOperationTrips(operationTrips);
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();
        await finishFetch();

        // 5 枚目（$index 4）の defer を描く
        const blocks = await fixture.getDeferBlocks();
        await blocks[4].render(DeferBlockState.Complete);
        fixture.detectChanges();
        expect(query('app-operation-table-card')).toBeNull();

        store.setOperationTrips(operationTrips);
        fixture.detectChanges();
        expect(query('app-operation-table-card')).not.toBeNull();
    });

    it('取得に失敗しても骨組みを消す（保存していたカードを出すため）', async () => {
        // fetchData() は失敗を投げ直す（既存の振る舞い）。コンストラクタは受け止めないので、
        // 未処理の拒否としてテストを落とす。ここだけ本物の fetchData の失敗を受け流す
        const original = OperationTableComponent.prototype.fetchData;
        const spy = jest
            .spyOn(OperationTableComponent.prototype, 'fetchData')
            .mockImplementation(function (this: OperationTableComponent) {
                return original.call(this).catch(() => undefined);
            });
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();

        trips$.error(new Error('offline'));
        await flush();
        fixture.detectChanges();
        spy.mockRestore();

        expect(query('[data-testid="operation-table-skeleton"]')).toBeNull();
    });

    it('取り直しが重なったとき、先に終わった古い取得は骨組みを消さない', async () => {
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();
        const firstTrips$ = trips$;
        const secondTrips$ = new Subject<undefined>();
        trips$ = secondTrips$;
        fixture.componentInstance.fetchData().catch(() => undefined);

        firstTrips$.next(undefined);
        firstTrips$.complete();
        await flush();
        fixture.detectChanges();
        expect(
            query('[data-testid="operation-table-skeleton"]'),
        ).not.toBeNull();

        secondTrips$.next(undefined);
        secondTrips$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="operation-table-skeleton"]')).toBeNull();
    });

    it('取り直すときは骨組みに戻す（保存した古いフラグが残っていても）', () => {
        TestBed.inject(OperationTableStore).setHasFetchedOperationTrips(true);

        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();

        expect(
            query('[data-testid="operation-table-skeleton"]'),
        ).not.toBeNull();
    });

    it('ページを離れてすぐ戻ったとき、前のインスタンスの取得が後から終わっても、新しい取得が終わるまで骨組みは消えない', async () => {
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();
        const previousTrips$ = trips$;
        fixture.destroy();
        trips$ = new Subject<undefined>();
        fixture = TestBed.createComponent(OperationTableComponent);
        fixture.detectChanges();

        previousTrips$.next(undefined);
        previousTrips$.complete();
        await flush();
        fixture.detectChanges();
        expect(
            query('[data-testid="operation-table-skeleton"]'),
        ).not.toBeNull();

        await finishFetch();
        expect(query('[data-testid="operation-table-skeleton"]')).toBeNull();
    });
});

describe('OperationTableComponent のサーバー', () => {
    const fetchCalendar = jest.fn(() => of(undefined));
    const addCacheTags = jest.fn();

    const setup = async (
        params: Record<string, string>,
        extraProviders: Provider[] = [],
    ) => {
        await TestBed.configureTestingModule({
            imports: [OperationTableComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                { provide: PLATFORM_ID, useValue: 'server' },
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: of(convertToParamMap(params)) },
                },
                {
                    provide: OperationTableService,
                    useValue: {
                        fetchCalendar,
                        fetchOperationTrips: () => of(undefined),
                        fetchTripClasses: () => of(undefined),
                        fetchItineraryLinks: () => of(undefined),
                        fetchSpecial: () => of(true),
                        usedTransferredTrips: () => false,
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([]) },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                ...extraProviders,
            ],
        })
            .overrideComponent(OperationTableComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars(['todays-calendar-id']);
    };

    afterEach(() => {
        jest.clearAllMocks();
    });

    it('サーバーで calendar_id が無く、今日のダイヤがあれば、その値で取る（URL は移さない）', async () => {
        await setup({}, [
            {
                provide: SsrResponse,
                useValue: { addCacheTags, setCachePolicy: jest.fn() },
            },
        ]);
        setTodaysCalendars(['cal-today']);
        const navigateSpy = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);

        TestBed.createComponent(OperationTableComponent);

        expect(navigateSpy).not.toHaveBeenCalled();
        expect(TestBed.inject(OperationTableStore).calendarId()).toBe(
            'cal-today',
        );
        expect(addCacheTags).toHaveBeenCalledWith(['calendar:cal-today']);
        expect(fetchCalendar).toHaveBeenCalled();
    });

    it('サーバーで calendar_id が無く、今日のダイヤも無ければ、今までどおり取りにも行かない', async () => {
        await setup({});
        setTodaysCalendars([]);
        const navigateSpy = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);

        TestBed.createComponent(OperationTableComponent);

        expect(navigateSpy).not.toHaveBeenCalled();
        expect(fetchCalendar).not.toHaveBeenCalled();
    });

    it('サーバーではダイヤのタグを付ける', async () => {
        await setup({ calendar_id: '00000000-0000-4000-8000-000000000001' }, [
            {
                provide: SsrResponse,
                useValue: { addCacheTags, setCachePolicy: jest.fn() },
            },
        ]);

        TestBed.createComponent(OperationTableComponent);

        expect(addCacheTags).toHaveBeenCalledWith([
            'calendar:00000000-0000-4000-8000-000000000001',
        ]);
        expect(fetchCalendar).toHaveBeenCalled();
    });
});

describe('OperationTableComponent のブラウザで引数なしに開いたとき', () => {
    const fetchCalendar = jest.fn(() => of(undefined));
    let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let navigateSpy: jest.SpyInstance;
    const order: string[] = [];

    beforeEach(async () => {
        order.length = 0;
        fetchCalendar.mockClear();
        fetchCalendar.mockImplementation(() => {
            order.push('fetch');
            return of(undefined);
        });
        params$ = new BehaviorSubject(convertToParamMap({}));
        await TestBed.configureTestingModule({
            imports: [OperationTableComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: params$ },
                },
                {
                    provide: OperationTableService,
                    useValue: {
                        fetchCalendar,
                        fetchOperationTrips: () => of(undefined),
                        fetchTripClasses: () => of(undefined),
                        fetchItineraryLinks: () => of(undefined),
                        fetchSpecial: () => of(true),
                        usedTransferredTrips: () => false,
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([]) },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
            ],
        })
            .overrideComponent(OperationTableComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars([UUID_A]);
        navigateSpy = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockImplementation(() => {
                order.push('navigate');
                return Promise.resolve(true);
            });
    });

    const UUID_A = '00000000-0000-4000-8000-0000000000a1';
    const UUID_B = '00000000-0000-4000-8000-0000000000b2';

    it('今日のダイヤで取り始めてから replaceUrl で移る', () => {
        TestBed.createComponent(OperationTableComponent);

        expect(TestBed.inject(OperationTableStore).calendarId()).toBe(UUID_A);
        expect(fetchCalendar).toHaveBeenCalledTimes(1);
        expect(navigateSpy).toHaveBeenCalledWith(
            ['/operation/table', { calendar_id: UUID_A }],
            { replaceUrl: true },
        );
        expect(order).toEqual(['fetch', 'navigate']);
    });

    it('移った後の同じ条件の emission では取り直さない', () => {
        TestBed.createComponent(OperationTableComponent);
        params$.next(convertToParamMap({ calendar_id: UUID_A }));

        expect(fetchCalendar).toHaveBeenCalledTimes(1);
    });

    it('移れなかったとき、同じダイヤの emission は取り直す', async () => {
        navigateSpy.mockResolvedValue(false);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        TestBed.createComponent(OperationTableComponent);
        await Promise.resolve();
        await Promise.resolve();
        params$.next(convertToParamMap({ calendar_id: UUID_A }));

        expect(fetchCalendar).toHaveBeenCalledTimes(2);
    });

    it('そのあとダイヤが替われば取る', () => {
        TestBed.createComponent(OperationTableComponent);
        params$.next(convertToParamMap({ calendar_id: UUID_A }));
        params$.next(convertToParamMap({ calendar_id: UUID_B }));

        expect(fetchCalendar).toHaveBeenCalledTimes(2);
        expect(TestBed.inject(OperationTableStore).calendarId()).toBe(UUID_B);
    });
});

describe('OperationTableComponent の圏外の保存', () => {
    let fixture: ComponentFixture<OperationTableComponent>;
    let fetchDataSpy: jest.SpyInstance;
    let originalFetchData: OperationTableComponent['fetchData'];
    let calendar$: Observable<undefined>;
    let trips$: Observable<undefined>;
    let tripClasses$: Observable<undefined>;
    let links$: Observable<undefined>;
    const save = jest.fn(() => Promise.resolve());
    const restore = jest.fn();

    const calendar = { calendarId: 'cal-1' } as never;
    const operationTrips = [
        {
            operation: { operationId: 'op-1', operationNumber: '11' },
            trips: [],
        },
    ] as never;
    const itineraryLinks = [{ tripOperationListId: 'link-1' }] as never;
    const tripClasses = [{ tripClassId: 'class-1' }] as never;
    const conditions = {
        calendarId: '00000000-0000-4000-8000-000000000001',
        specialId: null,
    };

    const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
    // 取得が全部終わった後を確かめる。flush の固定の 10ms だけだと、jest を全部流して重いときに
    // fetchData の終わりより先に確かめてしまう。失敗を起こす timer(0) を進めてから fetchData の Promise を待つ
    const settle = async () => {
        await flush();
        await Promise.all(
            fetchDataSpy.mock.results.map((result) => result.value),
        );
    };
    // 次のタスクで失敗する取得。すぐ失敗させると、Zone の Promise と async/await の順序の都合で
    // 「処理されない拒否」と見なされ、ComponentFixture が投げ直してしまう
    const failLater = (message: string) =>
        timer(0).pipe(switchMap(() => throwError(() => new Error(message))));

    const setup = async () => {
        // fetchData() は失敗を投げ直す（既存の振る舞い）。コンストラクタは受け止めないので、
        // 本物の fetchData の失敗だけ受け流す
        originalFetchData = OperationTableComponent.prototype.fetchData;
        const original = originalFetchData;
        fetchDataSpy = jest
            .spyOn(OperationTableComponent.prototype, 'fetchData')
            .mockImplementation(function (this: OperationTableComponent) {
                return original.call(this).catch(() => undefined);
            });
        await TestBed.configureTestingModule({
            imports: [OperationTableComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(
                            convertToParamMap({
                                calendar_id:
                                    '00000000-0000-4000-8000-000000000001',
                            }),
                        ),
                    },
                },
                {
                    provide: OperationTableService,
                    useValue: {
                        fetchCalendar: () => calendar$,
                        fetchOperationTrips: () => trips$,
                        fetchTripClasses: () => tripClasses$,
                        fetchItineraryLinks: () => links$,
                        fetchSpecial: () => of(true),
                        usedTransferredTrips: () => false,
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([]) },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                { provide: OfflineSnapshots, useValue: { save, restore } },
            ],
        })
            .overrideComponent(OperationTableComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
        setTodaysCalendars(['cal-1']);
    };

    const succeedAll = () => {
        calendar$ = of(undefined);
        trips$ = of(undefined);
        tripClasses$ = of(undefined);
        links$ = of(undefined);
    };

    // 取得は成功した形のストア（サービスの差し替えはストアへ書かないので、先に入れておく）
    const fillStore = () => {
        TestBed.inject(OperationTableStore).setCalendar(calendar);
        TestBed.inject(OperationTableStore).setOperationTrips(operationTrips);
        TestBed.inject(OperationTableStore).setItineraryLinks(itineraryLinks);
        TestBed.inject(OperationTableStore).setTripClasses(tripClasses);
    };

    afterEach(() => {
        fetchDataSpy.mockRestore();
        fixture?.destroy();
        jest.clearAllMocks();
        restore.mockReset();
    });

    it('成功したら条件と中身を保存する', async () => {
        succeedAll();
        await setup();
        fillStore();

        fixture = TestBed.createComponent(OperationTableComponent);
        await flush();

        expect(save).toHaveBeenCalledWith({
            key: 'OperationTable',
            conditions,
            data: {
                calendar,
                special: null,
                operationTrips,
                itineraryLinks,
                tripClasses,
            },
        });
        expect(restore).not.toHaveBeenCalled();
    });

    it('前後の運用の取得だけが失敗したときは、保存も戻しもしない', async () => {
        succeedAll();
        links$ = failLater('offline-links');
        await setup();
        fillStore();

        fixture = TestBed.createComponent(OperationTableComponent);
        await settle();

        expect(save).not.toHaveBeenCalled();
        expect(restore).not.toHaveBeenCalled();
        expect(fixture.componentInstance.isLoading()).toBe(false);
    });

    it('失敗したら保存した中身を、読み込み中を解く前に戻す', async () => {
        succeedAll();
        trips$ = failLater('offline');
        await setup();
        let isLoadingWhenRestored: boolean | undefined;
        restore.mockImplementation(
            (params: { apply: (data: unknown, savedAt: number) => void }) => {
                isLoadingWhenRestored = fixture.componentInstance.isLoading();
                params.apply(
                    {
                        calendar,
                        operationTrips,
                        itineraryLinks,
                        tripClasses,
                    },
                    0,
                );
                return Promise.resolve(null);
            },
        );

        fixture = TestBed.createComponent(OperationTableComponent);
        await flush();

        expect(save).not.toHaveBeenCalled();
        expect(restore).toHaveBeenCalledWith({
            key: 'OperationTable',
            conditions,
            apply: expect.any(Function),
        });
        expect(isLoadingWhenRestored).toBe(true);
        const store = TestBed.inject(OperationTableStore);
        expect(store.calendar()).toEqual(calendar);
        expect(store.operationTrips()).toEqual(operationTrips);
        expect(store.itineraryLinks()).toEqual(itineraryLinks);
        expect(store.tripClasses()).toEqual(tripClasses);
        expect(fixture.componentInstance.isLoading()).toBe(false);
    });

    it('片方が先に失敗しても、残りの取得（前後の運用を含む）が終わってから戻す', async () => {
        const tripClassesLate = new Subject<undefined>();
        const linksLate = new Subject<undefined>();
        succeedAll();
        trips$ = failLater('offline');
        tripClasses$ = tripClassesLate;
        links$ = linksLate;
        await setup();

        fixture = TestBed.createComponent(OperationTableComponent);
        await flush();
        expect(restore).not.toHaveBeenCalled();

        tripClassesLate.next(undefined);
        tripClassesLate.complete();
        await flush();
        expect(restore).not.toHaveBeenCalled();

        linksLate.next(undefined);
        linksLate.complete();
        await flush();

        expect(restore).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
    });

    it('古い取得が失敗しても、保存した中身は戻さない', async () => {
        succeedAll();
        trips$ = failLater('offline-first');
        await setup();
        fixture = TestBed.createComponent(OperationTableComponent);

        // 取り直しを始めてから、先の取得の失敗が届く
        trips$ = of(undefined);
        await fixture.componentInstance.fetchData();
        await flush();

        expect(restore).not.toHaveBeenCalled();
    });

    it('戻す処理が壊れていても、読み込み中を解き、取得の失敗を投げる', async () => {
        succeedAll();
        trips$ = failLater('offline');
        await setup();
        restore.mockRejectedValue(new Error('broken snapshot'));
        fixture = TestBed.createComponent(OperationTableComponent);
        // コンストラクタの取得の失敗は受け流す
        await flush();

        trips$ = failLater('offline-again');
        await expect(
            originalFetchData.call(fixture.componentInstance),
        ).rejects.toThrow('offline-again');

        expect(restore).toHaveBeenCalled();
        expect(fixture.componentInstance.isLoading()).toBe(false);
    });
});

describe('OperationTableComponent の URL の値', () => {
    const CALENDAR = '00000000-0000-4000-8000-000000000001';
    const OTHER_CALENDAR = '00000000-0000-4000-8000-000000000002';
    const mark = jest.fn();
    const clear = jest.fn();
    const setTitle = jest.fn();
    const addCacheTags = jest.fn();
    const fetchCalendar = jest.fn();
    const fetchOperationTrips = jest.fn();
    const fetchTripClasses = jest.fn();
    const fetchItineraryLinks = jest.fn();
    const fetchSpecial = jest.fn();
    let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let navigate: jest.SpyInstance;
    let lastFixture: ComponentFixture<OperationTableComponent>;

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const calls = () => [
        fetchCalendar,
        fetchOperationTrips,
        fetchTripClasses,
        fetchItineraryLinks,
    ];

    async function create(
        params: Record<string, string>,
        setupToday?: () => void,
    ): Promise<ComponentFixture<OperationTableComponent>> {
        params$ = new BehaviorSubject(convertToParamMap(params));
        await TestBed.configureTestingModule({
            imports: [OperationTableComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: params$ },
                },
                { provide: PageNotFound, useValue: { mark, clear } },
                { provide: PageMeta, useValue: { setTitle } },
                { provide: SsrResponse, useValue: { addCacheTags } },
                {
                    provide: OperationTableService,
                    useValue: {
                        fetchCalendar,
                        fetchOperationTrips,
                        fetchTripClasses,
                        fetchItineraryLinks,
                        fetchSpecial,
                        usedTransferredTrips: () => false,
                    },
                },
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([]) },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
            ],
        })
            .overrideComponent(OperationTableComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars(['todays-calendar-id']);
        setupToday?.();
        navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        const fixture = TestBed.createComponent(OperationTableComponent);
        lastFixture = fixture;
        fixture.detectChanges();
        await flush();
        fixture.detectChanges();
        return fixture;
    }

    const hasNotFound = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector('app-not-found-content') !== null;
    const hasBand = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector('app-control-band') !== null;
    const hasBody = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector(
            '[data-testid="operation-table-skeleton"], .tw-grid',
        ) !== null;

    beforeEach(() => {
        fetchCalendar.mockReturnValue(of(true));
        fetchOperationTrips.mockReturnValue(of(undefined));
        fetchTripClasses.mockReturnValue(of(undefined));
        fetchItineraryLinks.mockReturnValue(of(undefined));
        fetchSpecial.mockReturnValue(of(true));
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    // Angular は matrix の値の undefined を "undefined" と書く（2026-11-07 の本番で 422）
    it.each(['undefined', 'abc', 'cal-1'])(
        'calendar_id=%s は見つからない表示にして、補いも取得もしない',
        async (calendarId) => {
            const fixture = await create({ calendar_id: calendarId });

            expect(mark).toHaveBeenCalledTimes(1);
            for (const call of calls()) expect(call).not.toHaveBeenCalled();
            expect(navigate).not.toHaveBeenCalled();
            expect(addCacheTags).not.toHaveBeenCalled();
            expect(hasNotFound(fixture)).toBe(true);
            expect(hasBody(fixture)).toBe(false);
            expect(hasBand(fixture)).toBe(true);
        },
    );

    it('正しい calendar_id なら取得し、見つからない表示にしない', async () => {
        const fixture = await create({ calendar_id: CALENDAR });

        expect(mark).not.toHaveBeenCalled();
        expect(fetchCalendar).toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('calendar_id が無い URL は今までどおり今日のダイヤへ置き換える', async () => {
        const fixture = await create({});

        expect(mark).not.toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledWith(
            ['/operation/table', { calendar_id: 'todays-calendar-id' }],
            { replaceUrl: true },
        );
        expect(hasNotFound(fixture)).toBe(false);
    });

    it('存在しないダイヤ（api が null を返す）は、取得のあとで見つからない表示にする', async () => {
        fetchCalendar.mockReturnValue(of(false));
        const fixture = await create({ calendar_id: CALENDAR });

        expect(fetchCalendar).toHaveBeenCalled();
        expect(mark).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(true);
        expect(hasBody(fixture)).toBe(false);
        expect(hasBand(fixture)).toBe(true);
        expect(TestBed.inject(OperationTableStore).isLoading()).toBe(false);
    });

    it('取得の失敗（5xx・通信の失敗）は見つからない表示にせず、今までどおり失敗として扱う', async () => {
        fetchCalendar.mockReturnValue(throwError(() => new Error('500')));
        // fetchData() は失敗を投げ直す（既存の振る舞い）。本物の失敗だけ受け流す
        const original = OperationTableComponent.prototype.fetchData;
        jest.spyOn(
            OperationTableComponent.prototype,
            'fetchData',
        ).mockImplementation(function (this: OperationTableComponent) {
            return original.call(this).catch(() => undefined);
        });
        const fixture = await create({ calendar_id: CALENDAR });

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(TestBed.inject(OperationTableStore).isLoading()).toBe(false);
    });

    it('前の URL の「無い」が遅れて届いても、今の正しい URL を見つからない表示にしない', async () => {
        const first$ = new Subject<boolean>();
        fetchCalendar.mockReturnValueOnce(first$).mockReturnValue(of(true));
        const fixture = await create({ calendar_id: CALENDAR });

        params$.next(convertToParamMap({ calendar_id: OTHER_CALENDAR }));
        await flush();
        first$.next(false);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('見つからない表示から正しい URL へ移ると、本体に戻って取得し題名も付け直す', async () => {
        const fixture = await create({ calendar_id: 'undefined' });
        expect(hasNotFound(fixture)).toBe(true);
        setTitle.mockClear();

        params$.next(convertToParamMap({ calendar_id: CALENDAR }));
        await flush();
        fixture.detectChanges();

        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(fetchCalendar).toHaveBeenCalled();
        expect(setTitle).toHaveBeenCalledWith(
            expect.stringContaining('運用表'),
        );
    });

    it('存在しないダイヤから正しいダイヤへ移ると、本体に戻る', async () => {
        fetchCalendar.mockReturnValueOnce(of(false));
        const fixture = await create({ calendar_id: CALENDAR });
        expect(hasNotFound(fixture)).toBe(true);
        setTitle.mockClear();

        params$.next(convertToParamMap({ calendar_id: OTHER_CALENDAR }));
        await flush();
        fixture.detectChanges();

        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(setTitle).toHaveBeenCalledWith(
            expect.stringContaining('運用表'),
        );
    });

    it('見つからない表示のとき、題名を上書きしない', async () => {
        await create({ calendar_id: 'undefined' });
        setTitle.mockClear();
        const calendar: CalendarDetailsDto = {
            calendarId: CALENDAR,
            calendarName: '平日',
            startDate: '2026-03-14',
        } as CalendarDetailsDto;
        TestBed.inject(OperationTableStore).setCalendar(calendar);
        TestBed.tick();

        expect(setTitle).not.toHaveBeenCalled();
    });

    it('見つからない表示のとき、読み込みの帯は出さない', async () => {
        const fixture = await create({ calendar_id: 'undefined' });
        TestBed.inject(OperationTableStore).enableLoading();
        fixture.detectChanges();

        expect(
            fixture.nativeElement.querySelector('mat-progress-bar'),
        ).toBeNull();
    });

    describe('臨時ダイヤ', () => {
        const SPECIAL = '00000000-0000-4000-8000-000000000055';

        it('calendar_id と special_id で、臨時の日の運用を取り、タグは親と臨時の 2 つ', async () => {
            await create({ calendar_id: CALENDAR, special_id: SPECIAL });

            const store = TestBed.inject(OperationTableStore);
            expect(store.calendarId()).toBe(CALENDAR);
            expect(store.specialId()).toBe(SPECIAL);
            expect(fetchSpecial).toHaveBeenCalled();
            expect(addCacheTags).toHaveBeenCalledWith([
                calendarCacheTag(CALENDAR),
                calendarCacheTag(SPECIAL),
            ]);
        });

        it('定期だけのとき、タグは親の 1 つ', async () => {
            await create({ calendar_id: CALENDAR });

            expect(addCacheTags).toHaveBeenCalledWith([
                calendarCacheTag(CALENDAR),
            ]);
        });

        it('URL にダイヤが無く今日の臨時が 1 つなら、臨時で取り始めて replaceUrl で移り、移った先では取り直さない', async () => {
            await create({}, () =>
                setTodaysCalendars(
                    [CALENDAR],
                    [CALENDAR],
                    [
                        {
                            calendarId: SPECIAL,
                            parentCalendarIds: [CALENDAR],
                        } as never,
                    ],
                ),
            );

            expect(navigate).toHaveBeenCalledWith(
                [
                    '/operation/table',
                    { calendar_id: CALENDAR, special_id: SPECIAL },
                ],
                { replaceUrl: true },
            );
            expect(TestBed.inject(OperationTableStore).specialId()).toBe(
                SPECIAL,
            );
            expect(fetchCalendar).toHaveBeenCalledTimes(1);

            params$.next(
                convertToParamMap({
                    calendar_id: CALENDAR,
                    special_id: SPECIAL,
                }),
            );
            await flush();

            expect(fetchCalendar).toHaveBeenCalledTimes(1);
        });

        it('臨時から同じ親の定期を選ぶと、URL は calendar_id だけになる', async () => {
            await create({ calendar_id: CALENDAR, special_id: SPECIAL });
            navigate.mockClear();

            fixtureComponent().onCalendarChange({
                calendarId: CALENDAR,
                specialId: null,
            });

            expect(navigate).toHaveBeenCalledWith([
                '/operation/table',
                { calendar_id: CALENDAR },
            ]);
        });

        it('フィルターへ今の臨時の id を渡す（臨時から同じ親の定期へ戻せるように）', async () => {
            const fixture = await create({
                calendar_id: CALENDAR,
                special_id: SPECIAL,
            });

            const filter = fixture.nativeElement.querySelector(
                'app-operation-table-filter',
            ) as { specialId?: string | null };
            expect(filter.specialId).toBe(SPECIAL);
        });

        it('「今日」は押した値でなく、今日の選択の組（臨時を含む）へ移る', async () => {
            await create({ calendar_id: OTHER_CALENDAR }, () =>
                setTodaysCalendars(
                    [CALENDAR],
                    [CALENDAR],
                    [
                        {
                            calendarId: SPECIAL,
                            parentCalendarIds: [CALENDAR],
                        } as never,
                    ],
                ),
            );
            navigate.mockClear();

            fixtureComponent().onSelectToday();

            expect(navigate).toHaveBeenCalledWith([
                '/operation/table',
                { calendar_id: CALENDAR, special_id: SPECIAL },
            ]);
        });

        it('special_id が UUID でないと、見つからない表示にして取得しない', async () => {
            const fixture = await create({
                calendar_id: CALENDAR,
                special_id: 'abc',
            });

            expect(mark).toHaveBeenCalledTimes(1);
            for (const call of calls()) expect(call).not.toHaveBeenCalled();
            expect(hasNotFound(fixture)).toBe(true);
        });

        it('special_id だけで calendar_id が無いと、見つからない表示にする', async () => {
            await create({ special_id: SPECIAL });

            expect(mark).toHaveBeenCalledTimes(1);
            for (const call of calls()) expect(call).not.toHaveBeenCalled();
        });

        it('fetchSpecial が false なら、見つからない表示にする', async () => {
            fetchSpecial.mockReturnValue(of(false));
            const fixture = await create({
                calendar_id: CALENDAR,
                special_id: SPECIAL,
            });

            expect(mark).toHaveBeenCalledTimes(1);
            expect(hasNotFound(fixture)).toBe(true);
        });

        it('fetchSpecial が false なら、同じ組の取得の失敗（422）を投げない', async () => {
            fetchSpecial.mockReturnValue(of(false));
            fetchOperationTrips.mockReturnValue(
                throwError(() => new Error('422')),
            );
            const original = OperationTableComponent.prototype.fetchData;
            jest.spyOn(
                OperationTableComponent.prototype,
                'fetchData',
            ).mockImplementation(function (this: OperationTableComponent) {
                return original.call(this).catch(() => undefined);
            });
            await create({ calendar_id: CALENDAR, special_id: SPECIAL });

            await expect(
                original.call(fixtureComponent()),
            ).resolves.toBeUndefined();
            expect(mark).toHaveBeenCalled();
        });

        it('題名に臨時の名前を足す', async () => {
            await create({ calendar_id: CALENDAR, special_id: SPECIAL });
            const store = TestBed.inject(OperationTableStore);
            store.setCalendar({
                calendarId: CALENDAR,
                calendarName: '平日',
                startDate: '2026-03-14',
            } as CalendarDetailsDto);
            store.setSpecial({
                calendarId: SPECIAL,
                calendarName: '花博臨',
            } as never);

            expect(fixtureComponent().pageTitle()).toBe(
                '運用表（2026/3/14改正 平日・花博臨）',
            );
        });

        function fixtureComponent(): OperationTableComponent {
            return lastFixture.componentInstance;
        }
    });
});
