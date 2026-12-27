import {
    makeStateKey,
    NO_ERRORS_SCHEMA,
    PLATFORM_ID,
    Provider,
    signal,
    TransferState,
    WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Location } from '@angular/common';
import {
    ActivatedRoute,
    Router,
    convertToParamMap,
    provideRouter,
    withRouterConfig,
} from '@angular/router';
import {
    BehaviorSubject,
    EMPTY,
    Observable,
    Subject,
    of,
    throwError,
} from 'rxjs';
import { OfflineSnapshots } from 'src/app/core/offline/offline-snapshots';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { NotificationService } from 'src/app/core/services/notification.service';
import { OperationPostCardService } from 'src/app/shared/operation-post-card/operation-post-card.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { RouteDetailsDto } from 'src/app/libs/route/usecase/dtos/route-details.dto';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { TrainDiagramComponent } from './train-diagram.component';
import { TrainDiagramService } from './services/train-diagram.service';
import { provideTrainDiagramServiceStub } from './testing/train-diagram-service-stub';
import { TrainDiagramStore } from './stores/train-diagram.store';

const CAL_1 = '11111111-1111-4111-8111-111111111111';
const CAL_2 = '22222222-2222-4222-8222-222222222222';
const CAL_TODAY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CAL_OTHER = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ROUTE_1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ROUTE_2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';

/**
 * 渡した駅の並びをそれぞれ 1 本の路線として置き、全部選ぶ。縮尺・線のつながりを見るテストは
 * これで駅軸と分岐駅の判定に使う路線をそろえる。
 */
function selectRoutesThrough(...routes: string[][]): void {
    const store = TestBed.inject(TrainDiagramStore);
    // この spec の RouteStationListState は routeStations だけを持つ差し替え（signal）
    const state = TestBed.inject(RouteStationListState) as unknown as {
        routeStations: WritableSignal<RouteDetailsDto[]>;
    };
    state.routeStations.set(
        routes.map(
            (stationIds, index) =>
                ({
                    routeId: `fixture-route-${index}`,
                    routeName: `fixture-${index}`,
                    routeStationLists: stationIds.map((stationId) => ({
                        stationId,
                        station: { stationId, stationName: stationId },
                    })),
                }) as unknown as RouteDetailsDto,
        ),
    );
    store.setSelectedRouteIds(
        routes.map((_, index) => `fixture-route-${index}`),
    );
}

describe('TrainDiagramComponent', () => {
    let component: TrainDiagramComponent;
    let store: InstanceType<typeof TrainDiagramStore>;
    let fixture: ComponentFixture<TrainDiagramComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                provideRouter(
                    [],
                    withRouterConfig({ resolveNavigationPromiseOnError: true }),
                ),
                ...provideTrainDiagramServiceStub({
                    fetchTripClasses: () => of(undefined),
                    fetchTripBlocks: () => of(undefined),
                    fetchItineraryLinks: () => of(undefined),
                    fetchOperationIds: () => of(undefined),
                    fetchCalendar: () => of(true),
                    fetchNetworkStations: () => of(undefined),
                    fetchOperationSightingTimeCrossSection: () => of(undefined),
                }),
                {
                    provide: RouteStationListState,
                    useValue: {
                        routeStations: signal([
                            {
                                routeId: 'route-1',
                                routeName: '本線',
                                // Task 14: 最終の行先テストで駅名を引けるように、s1〜s5 の
                                // stationId → 駅名 を用意する（既存テストはこの詳細を使わない）。
                                routeStationLists: [
                                    's1',
                                    's2',
                                    's3',
                                    's4',
                                    's5',
                                ].map((stationId) => ({
                                    station: {
                                        stationId,
                                        stationName: `${stationId.toUpperCase()}駅`,
                                    },
                                })),
                            },
                        ]),
                    },
                },
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars(['cal-today']);

        store = TestBed.inject(TrainDiagramStore);
        fixture = TestBed.createComponent(TrainDiagramComponent);
        component = fixture.componentInstance;
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('stationAxis はストアの駅軸（選んだ路線の駅だけ）を読む', () => {
        store.setNetworkStations(
            ['s1', 's2', 's3'].map(
                (stationId) => ({ stationId, stationName: stationId }) as any,
            ),
        );
        selectRoutesThrough(['s1', 's2']);

        const axis = component.stationAxis();

        expect(axis?.map((entry) => entry.stationId)).toEqual(['s1', 's2']);
        expect(component.stationAxis()).toBe(store.stationAxis());
    });

    it('onInfoPanelClosed: 選択列車をクリアする', () => {
        store.setSelectedTripId('t1');
        component.onInfoPanelClosed();
        expect(store.selectedTripId()).toBeNull();
    });

    it('onZoomStep: 横の縮尺を次の段へ移す', () => {
        store.setPxPerMinute(10);
        component.onZoomStep(1);
        expect(store.pxPerMinute()).toBe(16);

        store.setPxPerMinute(10);
        component.onZoomStep(-1);
        expect(store.pxPerMinute()).toBe(6);
    });

    describe('日付モードの運休日つきの列車', () => {
        const trip = (tripId: string, calendarId: string) => ({
            tripId,
            tripNumber: tripId,
            tripBlockId: 'b1',
            tripDirection: 0,
            calendarId,
            times: [
                {
                    stationId: 's1',
                    stopSequence: 1,
                    departureTime: '07:00:00',
                    arrivalDays: 1,
                    departureDays: 1,
                },
                {
                    stationId: 's2',
                    stopSequence: 2,
                    arrivalTime: '07:10:00',
                    arrivalDays: 1,
                    departureDays: 1,
                },
            ],
        });

        beforeEach(() => {
            store.setActiveCalendars([
                {
                    calendarId: 'cancel',
                    kind: 'cancellable',
                    parentCalendarIds: ['regular'],
                },
                {
                    calendarId: 'regular',
                    kind: 'regular',
                    parentCalendarIds: [],
                },
            ] as never);
            store.setTripBlocksByDirection({
                0: [
                    {
                        tripBlockId: 'b1',
                        trips: [
                            trip('t-cancel', 'cancel'),
                            trip('t-reg', 'regular'),
                        ],
                    } as never,
                ],
            });
        });

        it('全線時刻表のリンクと情報カードは、運休日つきの列車でも結んだ定期のダイヤを指す', () => {
            const navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);

            component.onTripSelected('t-cancel');
            expect(component.infoCalendarId()).toBe('regular');

            component.onTripActivated('t-cancel');
            expect(navigate.mock.calls[0][0]).toEqual([
                '/timetable',
                'all-line',
                expect.objectContaining({ calendar_id: 'regular' }),
            ]);
        });

        it('定期の列車はそのままのダイヤを指す', () => {
            component.onTripSelected('t-reg');
            expect(component.infoCalendarId()).toBe('regular');
        });
    });

    it('onTripActivated: 対象 trip が無くても例外を投げない', () => {
        expect(() => component.onTripActivated('unknown')).not.toThrow();
    });

    it('ロード中はプログレスバーだけを出し、スピナーは出さない', () => {
        store.enableLoading();
        fixture.detectChanges();

        expect(
            fixture.nativeElement.querySelector('mat-progress-bar'),
        ).toBeTruthy();
        expect(fixture.nativeElement.querySelector('app-loading')).toBeNull();

        store.disableLoading();
        fixture.detectChanges();

        expect(
            fixture.nativeElement.querySelector('mat-progress-bar'),
        ).toBeNull();
        expect(fixture.nativeElement.querySelector('app-loading')).toBeNull();
    });

    it('fetchData: フェッチが reject しても isLoading が回復する（try/finally）', async () => {
        const service = TestBed.inject(TrainDiagramService) as {
            fetchTripBlocks: () => unknown;
        };
        service.fetchTripBlocks = () =>
            throwError(() => new Error('fetch failed'));

        await expect(
            component.fetchData({ refetchTripBlocks: true }),
        ).rejects.toThrow('fetch failed');

        expect(store.isLoading()).toBe(false);
    });

    it('列車を取り終わるまでは図の代わりに骨組みを出し、空表示も出さない', () => {
        store.setHasFetchedTrainDiagram(false);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;

        expect(
            el.querySelector('[data-testid="train-diagram-skeleton"]'),
        ).not.toBeNull();
        expect(el.querySelector('app-train-diagram-chart')).toBeNull();
        expect(el.querySelector('app-empty-state')).toBeNull();
    });

    it('取り終えたら骨組みを消して図を出す', () => {
        store.setHasFetchedTrainDiagram(true);
        fixture.detectChanges();
        const el = fixture.nativeElement as HTMLElement;

        expect(
            el.querySelector('[data-testid="train-diagram-skeleton"]'),
        ).toBeNull();
    });

    it('列車の取得が失敗しても骨組みを消す', async () => {
        const service = TestBed.inject(TrainDiagramService) as {
            fetchTripBlocks: () => unknown;
        };
        service.fetchTripBlocks = () =>
            throwError(() => new Error('fetch failed'));

        await component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);

        expect(store.hasFetchedTrainDiagram()).toBe(true);
    });

    it('路線・方向だけを変えた取得では骨組みに戻さない', async () => {
        await component.fetchData({ refetchTripBlocks: true });
        const pending = new Subject<undefined>();
        const service = TestBed.inject(TrainDiagramService) as {
            fetchTripBlocks: () => unknown;
        };
        service.fetchTripBlocks = () => pending;

        void component.fetchData({ refetchTripBlocks: false });

        expect(store.hasFetchedTrainDiagram()).toBe(true);
    });

    it('ダイヤを変えた取得の途中で路線だけの取得が先に終わっても、骨組みのまま', async () => {
        await component.fetchData({ refetchTripBlocks: true });
        const pending = new Subject<undefined>();
        const service = TestBed.inject(TrainDiagramService) as {
            fetchTripBlocks: () => unknown;
        };
        service.fetchTripBlocks = () => pending;

        void component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);
        await component.fetchData({ refetchTripBlocks: false });

        expect(store.hasFetchedTrainDiagram()).toBe(false);
    });

    it('ページを離れてすぐ戻ったとき、前のインスタンスの取得が後から終わっても、新しい取得が終わるまで骨組みは消えない', async () => {
        // 実タイマーは使わない（コンストラクタの Router.navigate の失敗が他のテストに漏れるため）
        const flush = async () => {
            for (let i = 0; i < 20; i++) await Promise.resolve();
        };
        const service = TestBed.inject(TrainDiagramService) as {
            fetchTripBlocks: () => unknown;
        };
        let calls = 0;
        let tripBlocks$ = new Subject<undefined>();
        service.fetchTripBlocks = () => {
            calls++;
            return tripBlocks$;
        };

        void component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);
        // 1 つ目の取得が fetchTripBlocks を購読するまで待つ（待たないと 1 つ目も新しい Subject を受け取る）
        await flush();
        expect(calls).toBe(1);
        const previousTripBlocks$ = tripBlocks$;
        fixture.destroy();

        tripBlocks$ = new Subject<undefined>();
        fixture = TestBed.createComponent(TrainDiagramComponent);
        component = fixture.componentInstance;
        void component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);
        await flush();
        // 引数なし（今日の日付モード）は、コンストラクタでも取る（その分 1 回多い）
        expect(calls).toBe(3);

        previousTripBlocks$.next(undefined);
        previousTripBlocks$.complete();
        await flush();
        expect(store.hasFetchedTrainDiagram()).toBe(false);

        tripBlocks$.next(undefined);
        tripBlocks$.complete();
        await flush();
        expect(store.hasFetchedTrainDiagram()).toBe(true);
    });

    it('highlightedTripIds: 続きのある2本を持つ block で片方を選ぶと、つながりの両方の tripId が入る', () => {
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b1',
                    trips: [
                        {
                            tripId: 't1',
                            tripNumber: '1',
                            times: [
                                {
                                    stationId: 's1',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's2',
                                    stopSequence: 2,
                                    arrivalTime: '07:10:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                        {
                            tripId: 't2',
                            tripNumber: '2',
                            times: [
                                {
                                    stationId: 's2',
                                    stopSequence: 1,
                                    departureTime: '07:12:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's3',
                                    stopSequence: 2,
                                    arrivalTime: '07:20:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                        {
                            tripId: 't3',
                            tripNumber: '3',
                            times: [
                                {
                                    stationId: 's4',
                                    stopSequence: 1,
                                    departureTime: '08:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's5',
                                    stopSequence: 2,
                                    arrivalTime: '08:10:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });

        component.onTripSelected('t1');

        expect(Array.from(component.highlightedTripIds()).sort()).toEqual([
            't1',
            't2',
        ]);

        component.onTripSelected('t3');

        expect(Array.from(component.highlightedTripIds())).toEqual(['t3']);
    });

    it('filteredTripBlocksByDirection: directionFilter に応じて chart へ渡す列車を絞る', () => {
        store.setTripBlocksByDirection({
            0: [{ tripBlockId: 'b-up', trips: [] } as any],
            1: [{ tripBlockId: 'b-down', trips: [] } as any],
        });

        store.setDirectionFilter('both');
        expect(
            Object.keys(component.filteredTripBlocksByDirection()).sort(),
        ).toEqual(['0', '1']);

        store.setDirectionFilter('up');
        expect(Object.keys(component.filteredTripBlocksByDirection())).toEqual([
            '0',
        ]);

        store.setDirectionFilter('down');
        expect(Object.keys(component.filteredTripBlocksByDirection())).toEqual([
            '1',
        ]);
    });

    it('Task 8: stationTimetableLink の tripDirection は、下りだけなら 1・上りだけ・両方なら 0', () => {
        store.setCalendarId('regular');
        store.setDirectionFilter('up');
        expect(component.stationTimetableLink()?.tripDirection).toBe(0);
        store.setDirectionFilter('down');
        expect(component.stationTimetableLink()?.tripDirection).toBe(1);
        store.setDirectionFilter('both');
        expect(component.stationTimetableLink()?.tripDirection).toBe(0);
    });

    it('Task 8: ダイヤも日付の定期のダイヤも決まらなければ stationTimetableLink は null', () => {
        store.setCalendarId(null);
        store.setActiveCalendars([]);
        setTodaysCalendars([]);
        expect(component.infoCalendarId()).toBeNull();
        expect(component.stationTimetableLink()).toBeNull();
    });

    it('Task 8: specialId があれば stationTimetableLink に渡る', () => {
        store.setCalendarId('regular');
        store.setSpecialId('sp-1');
        expect(component.stationTimetableLink()?.specialId).toBe('sp-1');
    });

    it('Task 14: selectedTripInfo.destinationName は種別変更・列番変更を含む最終の行先になる', () => {
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b1',
                    trips: [
                        {
                            tripId: 'p',
                            tripNumber: 'P',
                            times: [
                                {
                                    stationId: 's1',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's2',
                                    stopSequence: 2,
                                    arrivalTime: '07:10:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                        {
                            tripId: 'q',
                            tripNumber: 'Q',
                            times: [
                                {
                                    stationId: 's2',
                                    stopSequence: 1,
                                    departureTime: '07:12:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's3',
                                    stopSequence: 2,
                                    arrivalTime: '07:20:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });

        // P(A=s1→B=s2) を選ぶ。P だけの終着は B(s2) だが、続く Q(B=s2→C=s3) の
        // 最後の停車駅 C(s3) が最終の行先になるはず。
        component.onTripSelected('p');

        expect(component.selectedTripInfo()?.destinationName).toBe('S3駅');
    });

    it('Task 14: 続きの無い列車の destinationName は今どおりその列車自身の終着', () => {
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b-solo',
                    trips: [
                        {
                            tripId: 'solo',
                            tripNumber: 'S',
                            times: [
                                {
                                    stationId: 's1',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's4',
                                    stopSequence: 2,
                                    arrivalTime: '07:10:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });

        component.onTripSelected('solo');

        expect(component.selectedTripInfo()?.destinationName).toBe('S4駅');
    });

    it('Task 14（追加指示）: hasDepotOut/hasDepotIn は描かれた線の depotMarks から決まる', () => {
        store.setNetworkStations(
            ['s1', 's2'].map(
                (stationId, index) =>
                    ({
                        stationId,
                        stationName: stationId,
                        stationSequence: index + 1,
                    }) as any,
            ),
        );
        selectRoutesThrough(['s1', 's2']);
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b-depot',
                    trips: [
                        {
                            tripId: 'out-trip',
                            tripNumber: 'O',
                            depotOut: true,
                            times: [
                                {
                                    stationId: 's1',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's2',
                                    stopSequence: 2,
                                    arrivalTime: '07:10:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });

        expect(component.hasDepotOut()).toBe(true);
        expect(component.hasDepotIn()).toBe(false);
    });

    it('fix round 1: 同じ運用・同じ方向で trip block をまたぐ列車は1つのつながりにまとまり、折り返しにしない', () => {
        store.setNetworkStations(
            ['s1', 's2', 's3'].map(
                (stationId, index) =>
                    ({
                        stationId,
                        stationName: stationId,
                        stationSequence: index + 1,
                    }) as any,
            ),
        );
        selectRoutesThrough(['s1', 's2', 's3']);
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b1',
                    trips: [
                        {
                            tripId: 'p1',
                            tripNumber: 'P1',
                            tripDirection: 0,
                            tripOperationLists: [
                                { operationId: 'op-1' } as any,
                            ],
                            times: [
                                {
                                    stationId: 's1',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's2',
                                    stopSequence: 2,
                                    arrivalTime: '07:10:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
                {
                    // 別の trip block（同じ運用・同じ方向で続く。findContinuations は
                    // trip block をまたがないため、これは別チェーンとして始まる）。
                    tripBlockId: 'b2',
                    trips: [
                        {
                            tripId: 'p2',
                            tripNumber: 'P2',
                            tripDirection: 0,
                            tripOperationLists: [
                                { operationId: 'op-1' } as any,
                            ],
                            times: [
                                {
                                    stationId: 's2',
                                    stopSequence: 1,
                                    departureTime: '07:15:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's3',
                                    stopSequence: 2,
                                    arrivalTime: '07:30:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });

        // 1本のつながりにまとまるため、片方を選ぶと両方が強調される。
        expect(
            Array.from(component.tripIdsByChainOf().get('p1') ?? []).sort(),
        ).toEqual(['p1', 'p2']);
        expect(
            Array.from(component.tripIdsByChainOf().get('p2') ?? []).sort(),
        ).toEqual(['p1', 'p2']);

        // 向きが変わっていない継続なので、折り返しのコの字リンクは作られない。
        expect(component.turnbackLinks()).toEqual([]);
    });

    it('fix round 1: 同じ運用でも向きが変われば折り返しのコの字リンクを作る', () => {
        store.setNetworkStations(
            ['s1', 's2', 's3'].map(
                (stationId, index) =>
                    ({
                        stationId,
                        stationName: stationId,
                        stationSequence: index + 1,
                    }) as any,
            ),
        );
        selectRoutesThrough(['s1', 's2', 's3']);
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b1',
                    trips: [
                        {
                            tripId: 'p1',
                            tripNumber: 'P1',
                            tripDirection: 0,
                            tripOperationLists: [
                                { operationId: 'op-1' } as any,
                            ],
                            times: [
                                {
                                    stationId: 's1',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's2',
                                    stopSequence: 2,
                                    arrivalTime: '07:10:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
            1: [
                {
                    tripBlockId: 'b2',
                    trips: [
                        {
                            tripId: 'p2',
                            tripNumber: 'P2',
                            tripDirection: 1,
                            tripOperationLists: [
                                { operationId: 'op-1' } as any,
                            ],
                            times: [
                                {
                                    stationId: 's2',
                                    stopSequence: 1,
                                    departureTime: '07:15:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 's1',
                                    stopSequence: 2,
                                    arrivalTime: '07:30:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });

        // 別のつながりのまま（方向が違うので merge されない）。
        expect(
            Array.from(component.tripIdsByChainOf().get('p1') ?? []),
        ).toEqual(['p1']);
        expect(
            Array.from(component.tripIdsByChainOf().get('p2') ?? []),
        ).toEqual(['p2']);

        // 向きが変わる継続 = 折り返しなので、コの字リンクが1本作られる。
        expect(component.turnbackLinks().length).toBe(1);
        expect(component.turnbackLinks()[0]).toMatchObject({
            arrivingTripId: 'p1',
            departingTripId: 'p2',
        });
    });

    /**
     * Task 13 フィックス用の固定データ: A→B→C を2本の列車（各停寄り・急行寄り）で走らせ、
     * D は誰も走らない継ぎ目（観測なし）にする。A-B・B-C は観測あり（A-B が最小二乗後に
     * 最小の区間）、C-D は観測なしで λ の引き寄せ値がそのまま使われる旧実装の再現条件。
     */
    function setupScaleFixture(): void {
        store.setNetworkStations(
            ['A', 'B', 'C', 'D'].map(
                (stationId, index) =>
                    ({
                        stationId,
                        stationName: stationId,
                        stationSequence: index + 1,
                    }) as any,
            ),
        );
        selectRoutesThrough(['A', 'B', 'C', 'D']);
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b-local',
                    trips: [
                        {
                            tripId: 'local-1',
                            tripNumber: 'L1',
                            times: [
                                {
                                    stationId: 'A',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'B',
                                    stopSequence: 2,
                                    arrivalTime: '07:03:00',
                                    departureTime: '07:03:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'C',
                                    stopSequence: 3,
                                    arrivalTime: '07:06:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
                {
                    tripBlockId: 'b-fast',
                    trips: [
                        {
                            tripId: 'fast-1',
                            tripNumber: 'F1',
                            times: [
                                {
                                    stationId: 'A',
                                    stopSequence: 1,
                                    departureTime: '07:20:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'B',
                                    stopSequence: 2,
                                    arrivalTime: '07:21:00',
                                    departureTime: '07:21:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'C',
                                    stopSequence: 3,
                                    arrivalTime: '07:24:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });
    }

    it('Task 13 フィックス（縦の縮尺・自動）: 観測のある駅間はどれも最小行高16px以上で比例', () => {
        store.setAxisPxPerMinute(null); // 自動（既定）
        setupScaleFixture();

        const rows = component.stationRows();
        expect(rows.map((r) => r.stationId)).toEqual(['A', 'B', 'C', 'D']);

        const gapAB = rows[1].y - rows[0].y;
        const gapBC = rows[2].y - rows[1].y;
        const gapCD = rows[3].y - rows[2].y;

        // A-B は最小二乗後に最小の観測区間になるため、自動縮尺でちょうど最小行高(16px)に
        // 合わせられる。B-C はそれより長い所要分なので比例して大きい（=底上げで潰れない）。
        expect(gapAB).toBeCloseTo(16, 5);
        expect(gapBC).toBeGreaterThan(gapAB);

        // Task 14（コントローラ判断）: C-D は誰も走らない継ぎ目（観測なし）だが、
        // A・B・C・D はどれも軸に1回しか出ない（複製した駅の行の前後ではない）ため、
        // もう 16px には圧縮せず、最小二乗の結果（λ の正則化で初期値へ寄った値）を
        // そのまま使う。総延長（A→D）は最小二乗前後で保たれる（fitStationAxisToTrips が
        // 最後に全体を初期の長さへスケールし直すため）ので、
        // gapCD = 9分(初期の総延長) * px − gapAB − gapBC が成り立つ。
        const px = component.effectiveAxisPxPerMinute();
        const expectedGapCD = 9 * px - gapAB - gapBC;
        expect(gapCD).toBeCloseTo(expectedGapCD, 5);
        expect(gapCD).not.toBeCloseTo(16, 1);
    });

    it('Task 13 フィックス（縦の縮尺・手動）: 明示的な値でも観測区間の比例は保たれる', () => {
        store.setAxisPxPerMinute(null);
        setupScaleFixture();

        const autoRows = component.stationRows();
        const autoRatio =
            (autoRows[2].y - autoRows[1].y) / (autoRows[1].y - autoRows[0].y);

        component.onAxisPxPerMinuteChange(10);

        const rows = component.stationRows();
        const gapAB = rows[1].y - rows[0].y;
        const gapBC = rows[2].y - rows[1].y;
        const gapCD = rows[3].y - rows[2].y;

        // 縮尺を変えても観測区間どうしの比（最小二乗の結果）は保たれる。
        expect(gapBC / gapAB).toBeCloseTo(autoRatio, 3);
        // Task 14: 複製の前後でない C-D は縮尺（自動/手動）によらず、同じ
        // 「9分 * px − gapAB − gapBC」の関係を保つ（もう固定16pxではない）。
        expect(gapCD).toBeCloseTo(9 * 10 - gapAB - gapBC, 5);
    });

    /**
     * Task 14（コントローラ判断）: 圧縮の対象は「観測ゼロ **かつ** その駅間の
     * 片方の端が複製した駅の行（軸に2回以上出るstationId）」だけにする。
     * A→B→C→B(複製)→D→E という軸を作り、B が2回出る前後（C-B(複製)・B(複製)-D）は
     * 観測ゼロでも 16px に圧縮し、複製の前後でない D-E（観測ゼロ）は圧縮しない。
     */
    function setupDuplicatedJunctionFixture(): void {
        store.setNetworkStations(
            ['A', 'B', 'C', 'B', 'D', 'E'].map(
                (stationId, index) =>
                    ({
                        stationId,
                        stationName: stationId,
                        stationSequence: index + 1,
                    }) as any,
            ),
        );
        selectRoutesThrough(['A', 'B', 'C'], ['B', 'D', 'E']);
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b-local',
                    trips: [
                        {
                            tripId: 'local-1',
                            tripNumber: 'L1',
                            times: [
                                {
                                    stationId: 'A',
                                    stopSequence: 1,
                                    departureTime: '07:00:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'B',
                                    stopSequence: 2,
                                    arrivalTime: '07:03:00',
                                    departureTime: '07:03:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'C',
                                    stopSequence: 3,
                                    arrivalTime: '07:06:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
                {
                    tripBlockId: 'b-fast',
                    trips: [
                        {
                            tripId: 'fast-1',
                            tripNumber: 'F1',
                            times: [
                                {
                                    stationId: 'A',
                                    stopSequence: 1,
                                    departureTime: '07:20:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'B',
                                    stopSequence: 2,
                                    arrivalTime: '07:21:00',
                                    departureTime: '07:21:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                                {
                                    stationId: 'C',
                                    stopSequence: 3,
                                    arrivalTime: '07:24:00',
                                    arrivalDays: 1,
                                    departureDays: 1,
                                },
                            ],
                        },
                    ],
                } as any,
            ],
        });
    }

    it('Task 14: 複製した駅の行の前後（観測ゼロ）は16pxに圧縮し、複製の前後でない観測ゼロの駅間は最小二乗の値のまま', () => {
        store.setAxisPxPerMinute(null);
        setupDuplicatedJunctionFixture();

        const rows = component.stationRows();
        expect(rows.map((r) => r.stationId)).toEqual([
            'A',
            'B',
            'C',
            'B',
            'D',
            'E',
        ]);

        const gapAB = rows[1].y - rows[0].y;
        const gapBC = rows[2].y - rows[1].y;
        const gapC_Bdup = rows[3].y - rows[2].y;
        const gapBdup_D = rows[4].y - rows[3].y;
        const gapD_E = rows[5].y - rows[4].y;

        // C→B(複製)・B(複製)→D はどちらも観測ゼロだが、複製した B の行に隣接するため
        // 16px に圧縮される。
        expect(gapC_Bdup).toBeCloseTo(16, 5);
        expect(gapBdup_D).toBeCloseTo(16, 5);

        // D→E も観測ゼロだが、複製の前後ではないため圧縮しない（最小二乗の結果のまま）。
        // 総延長（A→E）は初期の 15 分に保たれ、C-Bdup・Bdup-D・D-E はどれも
        // 初期値 3 分から同じ倍率でスケールされる（3区間とも観測が無く、正則化項だけで
        // 独立に初期値へ収束するため）ので、以下の関係が成り立つ。
        const px = component.effectiveAxisPxPerMinute();
        const expectedRawSeamPx = (15 * px - gapAB - gapBC) / 3;
        expect(gapD_E).toBeCloseTo(expectedRawSeamPx, 5);
        expect(gapD_E).not.toBeCloseTo(16, 1);
    });
});

describe('TrainDiagramComponent: URL の解釈（time / window）', () => {
    let fixture: ComponentFixture<TrainDiagramComponent>;
    let store: InstanceType<typeof TrainDiagramStore>;
    let component: TrainDiagramComponent;
    let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let router: {
        navigate: jest.Mock;
        events: Observable<never>;
        url: string;
        currentNavigation: jest.Mock;
        parseUrl: jest.Mock;
        createUrlTree: jest.Mock;
        serializeUrl: jest.Mock;
    };
    let location: { replaceState: jest.Mock };

    beforeEach(async () => {
        paramMap$ = new BehaviorSubject(
            convertToParamMap({
                calendar_id: CAL_1,
                route_ids: ROUTE_1,
                time: '0700',
            }),
        );
        router = {
            navigate: jest.fn(),
            events: EMPTY,
            // PageNotFound.mark が現在の path を読む
            url: '/train-diagram',
            currentNavigation: jest.fn(() => null),
            parseUrl: jest.fn(() => ({ root: { children: {} } })),
            // createUrlTree/serializeUrl は本物の Router と同じ役割
            // （matrix params → URL 文字列）を、テストで検証しやすい形で模する。
            createUrlTree: jest.fn(
                (commands: [string, Record<string, string>]) => commands[1],
            ),
            serializeUrl: jest.fn((params: Record<string, string>) => {
                const matrix = Object.entries(params)
                    .map(([key, value]) => `${key}=${value}`)
                    .join(';');
                return `/train-diagram;${matrix}`;
            }),
        };
        location = { replaceState: jest.fn() };

        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                { provide: Router, useValue: router },
                { provide: Location, useValue: location },
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: paramMap$, snapshot: { params: {} } },
                },
                ...provideTrainDiagramServiceStub({
                    fetchTripClasses: () => of(undefined),
                    fetchTripBlocks: () => of(undefined),
                    fetchItineraryLinks: () => of(undefined),
                    fetchOperationIds: () => of(undefined),
                    fetchCalendar: () => of(true),
                    fetchNetworkStations: () => of(undefined),
                    fetchOperationSightingTimeCrossSection: () => of(undefined),
                }),
                {
                    provide: RouteStationListState,
                    useValue: {
                        routeStations: signal([
                            { routeId: ROUTE_1, routeName: '本線' },
                        ]),
                    },
                },
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars([CAL_TODAY]);

        store = TestBed.inject(TrainDiagramStore);
        fixture = TestBed.createComponent(TrainDiagramComponent);
        component = fixture.componentInstance;
    });

    it('time だけが変わった URL では選択を解かない', () => {
        store.setSelectedTripId('t1');

        paramMap$.next(
            convertToParamMap({
                calendar_id: CAL_1,
                route_ids: ROUTE_1,
                time: '0800',
            }),
        );

        expect(store.selectedTripId()).toBe('t1');
    });

    it('window 付きの古い URL は time に置き換えて replaceUrl する', () => {
        paramMap$.next(
            convertToParamMap({
                calendar_id: CAL_1,
                route_ids: ROUTE_1,
                window: '1800-1900',
            }),
        );

        expect(router.navigate).toHaveBeenCalledWith(
            [
                '/train-diagram',
                { calendar_id: CAL_1, route_ids: ROUTE_1, time: '1800' },
            ],
            { replaceUrl: true },
        );
    });

    it('I2: window 付きの古い URL は direction を保ったまま time に置き換える', () => {
        paramMap$.next(
            convertToParamMap({
                calendar_id: CAL_1,
                route_ids: ROUTE_1,
                direction: 'up',
                window: '1800-1900',
            }),
        );

        expect(router.navigate).toHaveBeenCalledWith(
            [
                '/train-diagram',
                {
                    calendar_id: CAL_1,
                    route_ids: ROUTE_1,
                    direction: 'up',
                    time: '1800',
                },
            ],
            { replaceUrl: true },
        );
    });

    it('M2: 不正な time（例: 9999）は補わず、見つからない表示にする', () => {
        paramMap$.next(
            convertToParamMap({
                calendar_id: CAL_1,
                route_ids: ROUTE_1,
                time: '9999',
            }),
        );

        expect(router.navigate).not.toHaveBeenCalled();
        expect(component.notFound()).toBe(true);
    });

    it('I1: onLeftMinuteChange は Location.replaceState のみで Router.navigate を呼ばず、後続の #navigate は最新の time を載せる', () => {
        // 初回ロードの正規化・購読処理を一旦落ち着かせる（初期 URL は正規なので navigate は呼ばれない）。
        router.navigate.mockClear();

        component.onLeftMinuteChange(210); // 4:00 起点で 210 分 = 7:30

        expect(location.replaceState).toHaveBeenCalledTimes(1);
        expect(router.navigate).not.toHaveBeenCalled();

        const url = location.replaceState.mock.calls[0][0];
        expect(url).toContain('time=0730');

        component.onCalendarIdChange(CAL_2);

        expect(router.navigate).toHaveBeenCalledWith([
            '/train-diagram',
            expect.objectContaining({ time: '0730', calendar_id: CAL_2 }),
        ]);
    });

    it('方向・路線の切り替えは Router を通さず、ストアへ反映して URL だけ書き換える。後続の遷移にも載る', () => {
        router.navigate.mockClear();
        location.replaceState.mockClear();
        store.setSelectedTripId('t1');

        component.onDirectionFilterChange('up');
        component.onRouteIdsChange([ROUTE_1, ROUTE_2]);

        expect(router.navigate).not.toHaveBeenCalled();
        expect(store.directionFilter()).toBe('up');
        expect(store.selectedRouteIds()).toEqual([ROUTE_1, ROUTE_2]);
        expect(store.selectedTripId()).toBeNull();
        const url = location.replaceState.mock.calls[1][0];
        expect(url).toContain('direction=up');
        expect(url).toContain(`route_ids=${ROUTE_1},${ROUTE_2}`);

        component.onCalendarIdChange(CAL_2);

        expect(router.navigate).toHaveBeenCalledWith([
            '/train-diagram',
            expect.objectContaining({
                calendar_id: CAL_2,
                direction: 'up',
                route_ids: `${ROUTE_1},${ROUTE_2}`,
            }),
        ]);
    });

    it('I3: 該当列車が無い（isEmpty）状態から復帰したら、最新の左端の分（onLeftMinuteChange）へ跳ぶ', () => {
        // fetchData（fire-and-forget）の enableLoading が効いたままだと isLoading()===true で
        // isEmpty() が常に false になるため、ロード完了相当の状態にしておく。
        store.resetLoading();

        component.onLeftMinuteChange(300);

        store.setTripBlocksByDirection({});
        fixture.detectChanges();
        expect(component.isEmpty()).toBe(true);

        const seqBefore = component.jumpRequest()?.seq ?? 0;

        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b1',
                    trips: [{ tripId: 't1' }],
                } as any,
            ],
        });
        fixture.detectChanges();
        expect(component.isEmpty()).toBe(false);

        const jump = component.jumpRequest();
        expect(jump?.minute).toBe(300);
        expect(jump?.align).toBe('start');
        expect(jump?.seq).toBeGreaterThan(seqBefore);
    });

    it('ダイヤを替える取得（骨組みに戻る）が終わったら、最新の左端の分へ跳ぶ', async () => {
        store.setTripBlocksByDirection({
            0: [
                {
                    tripBlockId: 'b1',
                    trips: [{ tripId: 't1' }],
                } as any,
            ],
        });
        fixture.detectChanges();
        // 最初の取得（コンストラクタ）が終わるまで待つ
        for (let i = 0; i < 10; i++) {
            await Promise.resolve();
        }
        fixture.detectChanges();
        expect(component.hasFetchedTrainDiagram()).toBe(true);
        expect(component.isEmpty()).toBe(false);

        component.onLeftMinuteChange(300);
        const seqBefore = component.jumpRequest()?.seq ?? 0;

        // ダイヤを替える取得: 取っている間は骨組み（chart は破棄される）
        const refetch = component.fetchData({ refetchTripBlocks: true });
        fixture.detectChanges();
        await refetch;
        fixture.detectChanges();

        const jump = component.jumpRequest();
        expect(jump?.minute).toBe(300);
        expect(jump?.align).toBe('start');
        expect(jump?.seq).toBeGreaterThan(seqBefore);
    });
});

describe('TrainDiagramComponent の URL の値が不正なとき', () => {
    const mark = jest.fn();
    const clear = jest.fn();
    const setTitle = jest.fn();
    const addCacheTags = jest.fn();
    const fetchTripClasses = jest.fn();
    const fetchTripBlocks = jest.fn();
    const fetchItineraryLinks = jest.fn();
    const fetchNetworkStations = jest.fn();
    const fetchCalendar = jest.fn();
    const save = jest.fn(() => Promise.resolve());
    const routeStations = signal<{ routeId: string; routeName: string }[]>([]);
    let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let navigate: jest.SpyInstance;

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const calls = () => [
        fetchTripClasses,
        fetchTripBlocks,
        fetchItineraryLinks,
        fetchNetworkStations,
        fetchCalendar,
    ];
    const valid = { calendar_id: CAL_1, route_ids: ROUTE_1, time: '0700' };

    async function create(
        params: Record<string, string>,
        beforeCreate?: () => void,
    ): Promise<ComponentFixture<TrainDiagramComponent>> {
        params$ = new BehaviorSubject(convertToParamMap(params));
        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                provideRouter([]),
                { provide: Location, useValue: { replaceState: jest.fn() } },
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: params$, snapshot: { params } },
                },
                { provide: PageNotFound, useValue: { mark, clear } },
                { provide: PageMeta, useValue: { setTitle } },
                { provide: SsrResponse, useValue: { addCacheTags } },
                ...provideTrainDiagramServiceStub({
                    fetchTripClasses,
                    fetchTripBlocks,
                    fetchItineraryLinks,
                    fetchOperationIds: () => of(undefined),
                    fetchNetworkStations,
                    fetchCalendar,
                    fetchOperationSightingTimeCrossSection: () => of(undefined),
                }),
                { provide: RouteStationListState, useValue: { routeStations } },
                { provide: NotificationService, useValue: { open: jest.fn() } },
                {
                    provide: OfflineSnapshots,
                    useValue: { save, restore: jest.fn() },
                },
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars([CAL_TODAY]);
        navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        beforeCreate?.();
        const fixture = TestBed.createComponent(TrainDiagramComponent);
        fixture.detectChanges();
        await flush();
        fixture.detectChanges();
        return fixture;
    }

    const has = (f: ComponentFixture<unknown>, selector: string) =>
        f.nativeElement.querySelector(selector) !== null;
    const hasNotFound = (f: ComponentFixture<unknown>) =>
        has(f, 'app-not-found-content');
    const hasBand = (f: ComponentFixture<unknown>) =>
        has(f, 'app-control-band');
    const hasBody = (f: ComponentFixture<unknown>) =>
        has(f, 'app-train-diagram-legend');

    beforeEach(() => {
        routeStations.set([
            { routeId: ROUTE_1, routeName: '本線' },
            { routeId: ROUTE_2, routeName: 'いずみ野線' },
        ]);
        fetchTripClasses.mockReturnValue(of(undefined));
        fetchTripBlocks.mockReturnValue(of(undefined));
        fetchItineraryLinks.mockReturnValue(of({ failed: false }));
        fetchNetworkStations.mockReturnValue(of(undefined));
        fetchCalendar.mockReturnValue(of(true));
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    it.each([
        ['calendar_id', 'undefined'],
        ['calendar_id', 'cal-1'],
        ['route_ids', 'abc'],
        ['route_ids', `${ROUTE_1},abc`],
        ['route_ids', `${ROUTE_1},,${ROUTE_2}`],
        ['direction', 'sideways'],
        ['direction', 'UP'],
        ['time', 'abc'],
        ['time', '9999'],
        ['time', '0760'],
        ['window', 'abc'],
        ['window', '2600-2700'],
        ['window', '1830-1930'],
    ])(
        '%s=%s は見つからない表示にして、補いも取得もしない',
        async (key, value) => {
            const fixture = await create({ ...valid, [key]: value });

            expect(mark).toHaveBeenCalledTimes(1);
            for (const call of calls()) expect(call).not.toHaveBeenCalled();
            expect(navigate).not.toHaveBeenCalled();
            expect(addCacheTags).not.toHaveBeenCalled();
            expect(hasNotFound(fixture)).toBe(true);
            expect(hasBody(fixture)).toBe(false);
            expect(hasBand(fixture)).toBe(true);
        },
    );

    it('路線の一覧に無い route_ids は見つからない表示にして、取得しない', async () => {
        const fixture = await create({
            ...valid,
            route_ids: `${ROUTE_1},eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee`,
        });

        expect(mark).toHaveBeenCalledTimes(1);
        for (const call of calls()) expect(call).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(true);
    });

    it('路線の一覧がまだ空のときは、route_ids の存在を確かめず取得する', async () => {
        routeStations.set([]);
        const fixture = await create({
            ...valid,
            route_ids: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        });

        expect(mark).not.toHaveBeenCalled();
        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
    });

    it('見つからない URL でも、ストアの選択（路線・方向）は消さない', async () => {
        await create({ ...valid, direction: 'sideways' });
        const store = TestBed.inject(TrainDiagramStore);
        store.setSelectedRouteIds([ROUTE_2]);
        store.setDirectionFilter('up');

        params$.next(convertToParamMap({ ...valid, time: '9999' }));
        await flush();

        expect(store.selectedRouteIds()).toEqual([ROUTE_2]);
        expect(store.directionFilter()).toBe('up');
    });

    it.each(['up', 'down', 'both'])(
        'direction=%s は受け付けて取得する',
        async (direction) => {
            const fixture = await create({ ...valid, direction });

            expect(mark).not.toHaveBeenCalled();
            expect(fetchTripBlocks).toHaveBeenCalled();
            expect(hasNotFound(fixture)).toBe(false);
            expect(TestBed.inject(TrainDiagramStore).directionFilter()).toBe(
                direction,
            );
        },
    );

    it('正しい URL は取得し、見つからない表示にしない', async () => {
        const fixture = await create(valid);

        expect(mark).not.toHaveBeenCalled();
        expect(fetchCalendar).toHaveBeenCalledTimes(1);
        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it.each([
        ['route_ids', {}],
        ['time', {}],
        ['route_ids が空', { route_ids: '' }],
        ['time が空', { time: '' }],
        ['direction が空', { direction: '' }],
    ])(
        '値が無い（%s）URL は今までどおり補い、見つからない表示にしない',
        async (name, extra) => {
            const base: Record<string, string> = { ...valid };
            if (name === 'route_ids') delete base['route_ids'];
            if (name === 'time') delete base['time'];
            const fixture = await create({ ...base, ...extra });

            expect(mark).not.toHaveBeenCalled();
            expect(hasNotFound(fixture)).toBe(false);
            if (name === 'direction が空') {
                expect(fetchTripBlocks).toHaveBeenCalled();
            } else {
                expect(navigate).toHaveBeenCalledTimes(1);
                expect(navigate.mock.calls[0][1]).toEqual({ replaceUrl: true });
            }
        },
    );

    it('calendar_id も date も無い URL は、今日の日付モードとして書き換えずに取得する', async () => {
        const base: Record<string, string> = { ...valid };
        delete base['calendar_id'];
        const fixture = await create(base);

        expect(mark).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(TestBed.inject(TrainDiagramStore).calendarId()).toBeNull();
        expect(TestBed.inject(TrainDiagramStore).date()).toBe(railwayDateKey());
        expect(hasNotFound(fixture)).toBe(false);
    });

    it('最初の描画の「今日か」は、サーバーが決めた今日と比べる', async () => {
        const fixture = await create(
            { date: '2000-01-01', route_ids: ROUTE_1, time: '0700' },
            () =>
                TestBed.inject(TransferState).set(
                    makeStateKey<string>('train-diagram-today'),
                    '2000-01-01',
                ),
        );

        expect(fixture.componentInstance.isTodaySelected()).toBe(true);
    });

    it('正しい形の古い window は今までどおり time に置き換える', async () => {
        const fixture = await create({
            calendar_id: CAL_1,
            route_ids: ROUTE_1,
            window: '1800-1900',
        });

        expect(mark).not.toHaveBeenCalled();
        expect(navigate).toHaveBeenCalledWith(
            [
                '/train-diagram',
                { calendar_id: CAL_1, route_ids: ROUTE_1, time: '1800' },
            ],
            { replaceUrl: true },
        );
        expect(hasNotFound(fixture)).toBe(false);
    });

    it('存在しないダイヤ（api が null を返す）は、取得のあとで見つからない表示にする', async () => {
        fetchCalendar.mockReturnValue(of(false));
        const fixture = await create(valid);

        expect(fetchCalendar).toHaveBeenCalled();
        expect(mark).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(true);
        expect(hasBody(fixture)).toBe(false);
        expect(hasBand(fixture)).toBe(true);
        expect(TestBed.inject(TrainDiagramStore).isLoading()).toBe(false);
    });

    it('ダイヤの取得の失敗（5xx・通信の失敗）は見つからない表示にしない', async () => {
        fetchCalendar.mockReturnValue(throwError(() => new Error('500')));
        const fixture = await create(valid);

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('列車の取得の失敗は見つからない表示にせず、今までの失敗のまま', async () => {
        fetchTripBlocks.mockReturnValue(throwError(() => new Error('500')));
        const original = TrainDiagramComponent.prototype.fetchData;
        jest.spyOn(
            TrainDiagramComponent.prototype,
            'fetchData',
        ).mockImplementation(function (this: TrainDiagramComponent, flags) {
            return original.call(this, flags).catch(() => undefined);
        });
        const fixture = await create(valid);

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(TestBed.inject(TrainDiagramStore).isLoading()).toBe(false);
    });

    it('前の URL の「無い」が遅れて届いても、今の正しい URL を見つからない表示にしない', async () => {
        const first$ = new Subject<boolean>();
        fetchCalendar.mockReturnValueOnce(first$).mockReturnValue(of(true));
        const fixture = await create(valid);

        params$.next(convertToParamMap({ ...valid, calendar_id: CAL_2 }));
        await flush();
        first$.next(false);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('前の URL の「無い」が遅れて届いても、値の無い URL（取得を始めない）を見つからない表示にしない', async () => {
        const first$ = new Subject<boolean>();
        fetchCalendar.mockReturnValueOnce(first$).mockReturnValue(of(true));
        const fixture = await create(valid);

        params$.next(convertToParamMap({}));
        await flush();
        first$.next(false);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
    });

    it('前の URL の「無い」が遅れて届いても、不正な URL（取得を始めない）の見つからない表示は 1 回だけ', async () => {
        const first$ = new Subject<boolean>();
        fetchCalendar.mockReturnValueOnce(first$);
        const fixture = await create(valid);

        params$.next(convertToParamMap({ ...valid, time: '9999' }));
        await flush();
        expect(mark).toHaveBeenCalledTimes(1);
        first$.next(false);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(true);
    });

    it('見つからない表示から正しい URL へ移ると、本体に戻って取得し題名も付け直す', async () => {
        const fixture = await create({ ...valid, calendar_id: 'undefined' });
        expect(hasNotFound(fixture)).toBe(true);
        setTitle.mockClear();

        params$.next(convertToParamMap(valid));
        await flush();
        fixture.detectChanges();

        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(setTitle).toHaveBeenCalledWith(
            expect.stringContaining('ダイヤグラム'),
        );
    });

    it('取得の途中で見つからない URL へ移り、同じ URL へ戻ると、取り直す', async () => {
        const first$ = new Subject<undefined>();
        fetchTripBlocks.mockReturnValueOnce(first$);
        const fixture = await create(valid);

        params$.next(convertToParamMap({ ...valid, time: '9999' }));
        await flush();
        params$.next(convertToParamMap(valid));
        await flush();
        fixture.detectChanges();

        expect(fetchTripBlocks).toHaveBeenCalledTimes(2);
        expect(hasNotFound(fixture)).toBe(false);
        expect(TestBed.inject(TrainDiagramStore).hasFetchedTrainDiagram()).toBe(
            true,
        );
    });

    it('取得の途中で値の無い URL へ移り、補いが同じダイヤへ戻るとき、取り直す（骨組みのままにならない）', async () => {
        const first$ = new Subject<undefined>();
        fetchTripBlocks.mockReturnValueOnce(first$);
        const fixture = await create(valid);

        params$.next(convertToParamMap({ calendar_id: CAL_1 }));
        await flush();
        params$.next(convertToParamMap(valid));
        await flush();
        fixture.detectChanges();

        expect(fetchTripBlocks).toHaveBeenCalledTimes(2);
        expect(TestBed.inject(TrainDiagramStore).hasFetchedTrainDiagram()).toBe(
            true,
        );
    });

    it('取り終えたあとの同じ URL では、取り直さない', async () => {
        await create(valid);

        params$.next(convertToParamMap({ ...valid }));
        await flush();

        expect(fetchTripBlocks).toHaveBeenCalledTimes(1);
    });

    it('見つからない表示のまま操作帯で方向を替えると、Router を通して URL を確かめ直す', async () => {
        const fixture = await create({ ...valid, direction: 'sideways' });
        expect(hasNotFound(fixture)).toBe(true);
        navigate.mockImplementation(
            async (commands: [string, Record<string, string>]) => {
                params$.next(convertToParamMap(commands[1]));
                return true;
            },
        );

        fixture.componentInstance.onDirectionFilterChange('up');
        await flush();
        fixture.detectChanges();

        expect(navigate).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(fetchTripBlocks).toHaveBeenCalled();
        expect(TestBed.inject(TrainDiagramStore).directionFilter()).toBe('up');
    });

    it('ダイヤが無いと分かったときは、圏外用の保存をしない', async () => {
        fetchCalendar.mockReturnValue(of(false));
        await create(valid);

        expect(save).not.toHaveBeenCalled();
    });

    it('存在しないダイヤから正しいダイヤへ移ると、本体に戻る', async () => {
        fetchCalendar.mockReturnValueOnce(of(false));
        const fixture = await create(valid);
        expect(hasNotFound(fixture)).toBe(true);
        setTitle.mockClear();

        params$.next(convertToParamMap({ ...valid, calendar_id: CAL_2 }));
        await flush();
        fixture.detectChanges();

        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(setTitle).toHaveBeenCalledWith(
            expect.stringContaining('ダイヤグラム'),
        );
    });

    it('見つからない表示のとき、題名を上書きしない', async () => {
        await create({ ...valid, calendar_id: 'undefined' });
        setTitle.mockClear();
        TestBed.inject(TrainDiagramStore).setCalendarId(CAL_2);
        TestBed.tick();

        expect(setTitle).not.toHaveBeenCalled();
    });

    it('見つからない表示のとき、読み込みの帯は出さない', async () => {
        const fixture = await create({ ...valid, calendar_id: 'undefined' });
        TestBed.inject(TrainDiagramStore).enableLoading();
        fixture.detectChanges();

        expect(has(fixture, 'mat-progress-bar')).toBe(false);
    });
});

describe('TrainDiagramComponent のサーバー', () => {
    const fetchTripClasses = jest.fn(() => of(undefined));
    const addCacheTags = jest.fn();

    const setup = async (
        params: Record<string, string>,
        extraProviders: Provider[] = [],
    ) => {
        const router = { navigate: jest.fn(), events: EMPTY };
        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                { provide: PLATFORM_ID, useValue: 'server' },
                { provide: Router, useValue: router },
                { provide: Location, useValue: { replaceState: jest.fn() } },
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap(params)),
                        snapshot: { params },
                    },
                },
                ...provideTrainDiagramServiceStub({
                    fetchTripClasses,
                    fetchTripBlocks: () => of(undefined),
                    fetchItineraryLinks: () => of(undefined),
                    fetchOperationIds: () => of(undefined),
                    fetchCalendar: () => of(true),
                    fetchNetworkStations: () => of(undefined),
                    fetchOperationSightingTimeCrossSection: () => of(undefined),
                }),
                {
                    provide: RouteStationListState,
                    useValue: {
                        routeStations: signal([
                            { routeId: ROUTE_1, routeName: '本線' },
                        ]),
                    },
                },
                ...extraProviders,
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars([CAL_TODAY]);
        return router;
    };

    afterEach(() => {
        jest.clearAllMocks();
    });

    it('サーバーではパラメータの足りない URL を補わず、取りにも行かない', async () => {
        const router = await setup({ calendar_id: CAL_1 });

        TestBed.createComponent(TrainDiagramComponent);

        expect(router.navigate).not.toHaveBeenCalled();
        expect(fetchTripClasses).not.toHaveBeenCalled();
    });

    it('サーバーでも、引数なしは今日の日付モードで取りに行く（URL は書き換えない）', async () => {
        const router = await setup({});

        const component = TestBed.createComponent(
            TrainDiagramComponent,
        ).componentInstance;

        expect(router.navigate).not.toHaveBeenCalled();
        expect(fetchTripClasses).toHaveBeenCalled();
        expect(component.date()).toBe(railwayDateKey());
        expect(component.calendarId()).toBeNull();
    });

    it('サーバーでも、date だけで route_ids・time が足りなければ補わず、取りにも行かない', async () => {
        const router = await setup({ date: '2027-03-19' });

        TestBed.createComponent(TrainDiagramComponent);

        expect(router.navigate).not.toHaveBeenCalled();
        expect(fetchTripClasses).not.toHaveBeenCalled();
    });

    it('サーバーが決めた今日を TransferState に積む', async () => {
        await setup({});

        TestBed.createComponent(TrainDiagramComponent);

        expect(
            TestBed.inject(TransferState).get(
                makeStateKey<string>('train-diagram-today'),
                '',
            ),
        ).toBe(railwayDateKey());
    });

    it('サーバーではダイヤのタグを付ける', async () => {
        await setup({ calendar_id: CAL_1, route_ids: ROUTE_1, time: '0700' }, [
            {
                provide: SsrResponse,
                useValue: { addCacheTags, setCachePolicy: jest.fn() },
            },
        ]);

        TestBed.createComponent(TrainDiagramComponent);

        expect(addCacheTags).toHaveBeenCalledWith([`calendar:${CAL_1}`]);
    });

    it('サーバーでは今日のダイヤでも「今」の表示を出さない（ブラウザの最初の描画と形をそろえる）', async () => {
        await setup(
            { calendar_id: CAL_TODAY, route_ids: ROUTE_1, time: '0700' },
            [
                {
                    provide: SsrResponse,
                    useValue: { addCacheTags, setCachePolicy: jest.fn() },
                },
            ],
        );

        const component = TestBed.createComponent(
            TrainDiagramComponent,
        ).componentInstance;

        expect(component.isTodaySelected()).toBe(true);
        expect(component.showTodayParts()).toBe(false);
        expect(component.nowMinute()).toBeNull();
    });
});

describe('TrainDiagramComponent の圏外の保存', () => {
    let fixture: ComponentFixture<TrainDiagramComponent>;
    let store: InstanceType<typeof TrainDiagramStore>;
    let component: TrainDiagramComponent;
    let tripBlocks$: Observable<undefined>;
    // 前後の運用の取得の結果（failed が true なら取得に失敗している）
    let itineraryLinks$: Observable<{ failed: boolean } | undefined>;
    let networkStations$: Observable<undefined>;
    // 運用の目撃（列車を選んだときに取る）の取得
    let sighting$: Observable<undefined>;
    const fetchTripClasses = jest.fn(() => of(undefined));
    const fetchNetworkStations = jest.fn(() => networkStations$);
    const save = jest.fn(() => Promise.resolve());
    const restore = jest.fn();

    const routeStations = [{ routeId: 'route-1', routeName: '本線' }] as never;
    const networkStations = [{ stationId: 'st-1' }] as never;
    const tripClasses = [{ tripClassId: 'tc-1' }] as never;
    const tripBlocksByDirection = { 0: [{ tripBlockId: 'tb-1' }] } as never;
    const itineraryLinks = [{ operationId: 'op-1' }] as never;
    const conditions = { calendarId: 'cal-1', routeIds: 'route-1,route-2' };

    // 実タイマーは使わない（他の describe の Router の失敗が、待っている間に漏れてくるため）
    const flush = async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
    };

    beforeEach(async () => {
        tripBlocks$ = of(undefined);
        itineraryLinks$ = of(undefined);
        networkStations$ = of(undefined);
        sighting$ = of(undefined);
        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                // 実際の Router だとコンストラクタの補正の navigate が後から失敗して他のテストへ漏れる
                {
                    provide: Router,
                    useValue: {
                        navigate: jest.fn(),
                        events: EMPTY,
                        // 列車を選ぶと URL（trip_id）を書き換える
                        createUrlTree: jest.fn(() => ({})),
                        serializeUrl: jest.fn(() => '/train-diagram'),
                    },
                },
                { provide: Location, useValue: { replaceState: jest.fn() } },
                {
                    provide: ActivatedRoute,
                    // route_ids・time が足りないダイヤ指定の URL（補う遷移だけして、コンストラクタでは取らない）
                    useValue: {
                        paramMap: of(convertToParamMap({ calendar_id: CAL_1 })),
                        snapshot: { params: { calendar_id: CAL_1 } },
                    },
                },
                ...provideTrainDiagramServiceStub({
                    fetchTripClasses,
                    fetchTripBlocks: () => tripBlocks$,
                    fetchItineraryLinks: () => itineraryLinks$,
                    fetchOperationIds: () => of(undefined),
                    fetchCalendar: () => of(true),
                    fetchNetworkStations,
                    fetchOperationSightingTimeCrossSection: () => sighting$,
                }),
                {
                    provide: RouteStationListState,
                    useValue: { routeStations: signal(routeStations) },
                },
                { provide: OfflineSnapshots, useValue: { save, restore } },
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars(['cal-today']);

        store = TestBed.inject(TrainDiagramStore);
        fixture = TestBed.createComponent(TrainDiagramComponent);
        component = fixture.componentInstance;
        // 条件（順番の違う路線の選択は同じ条件として並べ替えて保存する）
        store.setCalendarId('cal-1');
        store.setSelectedRouteIds(['route-2', 'route-1']);
    });

    afterEach(() => {
        fixture.destroy();
        jest.clearAllMocks();
        restore.mockReset();
    });

    it('成功したら条件と中身を保存する', async () => {
        store.setNetworkStations(networkStations);
        store.setTripClasses(tripClasses);
        store.setTripBlocksByDirection(tripBlocksByDirection);
        store.setItineraryLinks(itineraryLinks);

        await component.fetchData({ refetchTripBlocks: true });

        expect(save).toHaveBeenCalledWith({
            key: 'TrainDiagram',
            conditions,
            data: {
                networkStations,
                tripClasses,
                tripBlocksByDirection,
                itineraryLinks,
            },
        });
        expect(restore).not.toHaveBeenCalled();
    });

    it('前後の運用の取得だけ失敗したら、保存も戻しもしない（図は出す）', async () => {
        itineraryLinks$ = of({ failed: true });

        await component.fetchData({ refetchTripBlocks: true });

        expect(save).not.toHaveBeenCalled();
        expect(restore).not.toHaveBeenCalled();
        expect(store.isLoading()).toBe(false);
        expect(store.hasFetchedTrainDiagram()).toBe(true);
    });

    it('前後の運用の取得だけ失敗したら知らせの帯を出し、次に取れたら消す', async () => {
        const notice = () =>
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-partial-failure-notice',
            );
        itineraryLinks$ = of({ failed: true });

        await component.fetchData({ refetchTripBlocks: true });
        fixture.detectChanges();

        expect(store.partialFailure()).toBe(true);
        expect(notice()).not.toBeNull();

        itineraryLinks$ = of({ failed: false });
        await component.fetchData({ refetchTripBlocks: true });
        fixture.detectChanges();

        expect(store.partialFailure()).toBe(false);
        expect(notice()).toBeNull();
    });

    it('全部取れたら知らせの帯を出さない', async () => {
        await component.fetchData({ refetchTripBlocks: true });
        fixture.detectChanges();

        expect(store.partialFailure()).toBe(false);
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-partial-failure-notice',
            ),
        ).toBeNull();
    });

    it('失敗したら保存した中身を、読み込み中を解く前に戻し、失敗は今までどおり投げる', async () => {
        const failing$ = new Subject<undefined>();
        tripBlocks$ = failing$;
        let isLoadingWhenRestored: boolean | undefined;
        restore.mockImplementation(
            (params: { apply: (data: unknown, savedAt: number) => void }) => {
                isLoadingWhenRestored = component.isLoading();
                params.apply(
                    {
                        networkStations,
                        routeStations,
                        tripClasses,
                        tripBlocksByDirection,
                        itineraryLinks,
                    },
                    0,
                );
                return Promise.resolve(null);
            },
        );

        const fetching = component.fetchData({ refetchTripBlocks: true });
        await flush();
        failing$.error(new Error('offline'));
        await expect(fetching).rejects.toThrow('offline');

        expect(save).not.toHaveBeenCalled();
        expect(restore).toHaveBeenCalledWith({
            key: 'TrainDiagram',
            conditions,
            apply: expect.any(Function),
        });
        expect(isLoadingWhenRestored).toBe(true);
        expect(store.networkStations()).toEqual(networkStations);
        expect(store.tripClasses()).toEqual(tripClasses);
        expect(store.tripBlocksByDirection()).toEqual(tripBlocksByDirection);
        expect(store.itineraryLinks()).toEqual(itineraryLinks);
        expect(store.isLoading()).toBe(false);
    });

    it('戻した後も初回扱いのまま（次の取得で最初から取り直す）', async () => {
        const failing$ = new Subject<undefined>();
        tripBlocks$ = failing$;
        restore.mockResolvedValue(null);
        const failed = component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);
        await flush();
        failing$.error(new Error('offline'));
        await failed;
        expect(fetchTripClasses).toHaveBeenCalledTimes(1);

        tripBlocks$ = of(undefined);
        await component.fetchData({ refetchTripBlocks: true });

        expect(fetchTripClasses).toHaveBeenCalledTimes(2);
        expect(fetchNetworkStations).toHaveBeenCalledTimes(2);
    });

    it('片方が先に失敗しても、駅の取得が終わってから戻す', async () => {
        const networkStationsLate = new Subject<undefined>();
        const failing$ = new Subject<undefined>();
        networkStations$ = networkStationsLate;
        tripBlocks$ = failing$;
        restore.mockResolvedValue(null);

        const fetching = component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);
        await flush();
        failing$.error(new Error('offline'));
        await flush();
        expect(restore).not.toHaveBeenCalled();

        networkStationsLate.next(undefined);
        networkStationsLate.complete();
        await fetching;

        expect(restore).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
    });

    it('列車が先に失敗しても、前後の運用の取得が終わってから戻す', async () => {
        const itineraryLinksLate = new Subject<undefined>();
        const failing$ = new Subject<undefined>();
        itineraryLinks$ = itineraryLinksLate;
        tripBlocks$ = failing$;
        restore.mockResolvedValue(null);

        const fetching = component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);
        await flush();
        failing$.error(new Error('offline'));
        await flush();
        expect(restore).not.toHaveBeenCalled();

        itineraryLinksLate.next(undefined);
        itineraryLinksLate.complete();
        await fetching;

        expect(restore).toHaveBeenCalledTimes(1);
    });

    it('戻す処理が壊れていても、読み込み中は解き、取得の失敗を投げる', async () => {
        const failing$ = new Subject<undefined>();
        tripBlocks$ = failing$;
        restore.mockRejectedValue(new Error('broken snapshot'));

        const fetching = component.fetchData({ refetchTripBlocks: true });
        await flush();
        failing$.error(new Error('offline'));
        await expect(fetching).rejects.toThrow('offline');

        expect(store.isLoading()).toBe(false);
    });

    it('列車を取り直さない取得は、成功しても失敗しても保存も復元もしない', async () => {
        await component.fetchData({ refetchTripBlocks: true });
        save.mockClear();

        await component.fetchData({ refetchTripBlocks: false });
        expect(save).not.toHaveBeenCalled();

        // 列車を取り直さない取得の失敗（初回扱いの駅の取得が失敗する形）
        const another = TestBed.createComponent(TrainDiagramComponent);
        const failing$ = new Subject<undefined>();
        networkStations$ = failing$;
        const fetching = another.componentInstance.fetchData({
            refetchTripBlocks: false,
        });
        await flush();
        failing$.error(new Error('offline'));
        await expect(fetching).rejects.toThrow('offline');
        another.destroy();

        expect(save).not.toHaveBeenCalled();
        expect(restore).not.toHaveBeenCalled();
    });

    it('古い取得が失敗しても、保存した中身は戻さない', async () => {
        const first$ = new Subject<undefined>();
        tripBlocks$ = first$;
        const first = component
            .fetchData({ refetchTripBlocks: true })
            .catch(() => undefined);
        await flush();

        // 取り直しが始まり終わってから、先の取得の失敗が届く
        tripBlocks$ = of(undefined);
        await component.fetchData({ refetchTripBlocks: true });
        first$.error(new Error('offline-first'));
        await first;

        expect(restore).not.toHaveBeenCalled();
    });

    describe('目撃（列車を選んだときに取る運用の目撃）', () => {
        const crossSection = {
            expectedSighting: { sightingTime: 'saved' },
        } as never;
        const sightingConditions = () => ({
            calendarId: 'cal-today',
            routeIds: 'route-1,route-2',
            date: railwayDateKey(),
        });

        beforeEach(() => {
            store.setCalendarId('cal-today');
            store.setTripBlocksByDirection({
                0: [
                    {
                        trips: [
                            {
                                tripId: 't1',
                                tripOperationLists: [
                                    { operation: { operationNumber: '51' } },
                                ],
                            },
                        ],
                    },
                ],
            } as never);
        });

        it('目撃が取れたら、日付つきで別の key に保存する', async () => {
            sighting$ = new Observable<undefined>((subscriber) => {
                store.setOperationSightingTimeCrossSection('51', crossSection);
                subscriber.next(undefined);
                subscriber.complete();
            });

            await component.onTripSelected('t1');

            expect(save).toHaveBeenCalledWith({
                key: 'TrainDiagramSightings',
                conditions: sightingConditions(),
                data: { '51': crossSection },
            });
            expect(restore).not.toHaveBeenCalled();
        });

        it('目撃が取れなかったら、保存した目撃を戻して失敗は今までどおり投げる', async () => {
            sighting$ = throwError(() => new Error('offline'));
            restore.mockImplementation(
                (params: {
                    apply: (data: unknown, savedAt: number) => void;
                }) => {
                    params.apply({ '51': crossSection }, 0);
                    return Promise.resolve(null);
                },
            );

            await expect(component.onTripSelected('t1')).rejects.toThrow(
                'offline',
            );

            expect(save).not.toHaveBeenCalled();
            expect(restore).toHaveBeenCalledWith({
                key: 'TrainDiagramSightings',
                conditions: sightingConditions(),
                apply: expect.any(Function),
            });
            expect(component.operationSightingTimeCrossSections()).toEqual({
                '51': crossSection,
            });
        });

        it('保存が戻らなかったとき（日付が違うなど）は、目撃を足さずに失敗を投げる', async () => {
            sighting$ = throwError(() => new Error('offline'));
            restore.mockResolvedValue(null);

            await expect(component.onTripSelected('t1')).rejects.toThrow(
                'offline',
            );

            expect(component.operationSightingTimeCrossSections()).toEqual({});
        });

        it('戻す処理が壊れていても、元の失敗を投げ直す', async () => {
            sighting$ = throwError(() => new Error('offline'));
            restore.mockRejectedValue(new Error('restore broken'));

            await expect(component.onTripSelected('t1')).rejects.toThrow(
                'offline',
            );
        });

        it('戻した目撃は、すでに取れていた目撃を上書きしない', async () => {
            store.setOperationSightingTimeCrossSection('52', {
                expectedSighting: { sightingTime: 'fresh' },
            } as never);
            sighting$ = throwError(() => new Error('offline'));
            restore.mockImplementation(
                (params: {
                    apply: (data: unknown, savedAt: number) => void;
                }) => {
                    params.apply(
                        {
                            '51': crossSection,
                            '52': { expectedSighting: { sightingTime: 'old' } },
                        },
                        0,
                    );
                    return Promise.resolve(null);
                },
            );

            await expect(component.onTripSelected('t1')).rejects.toThrow(
                'offline',
            );

            const sightings = component.operationSightingTimeCrossSections();
            expect(sightings['51']).toEqual(crossSection);
            expect(sightings['52']).toEqual({
                expectedSighting: { sightingTime: 'fresh' },
            });
        });
    });
});

describe('TrainDiagramComponent の投稿後の取り直し', () => {
    const open = jest.fn();
    const fetchTripBlocks = jest.fn(() => of(undefined));
    const fetchSighting = jest.fn<Observable<undefined>, [string]>(() =>
        of(undefined),
    );
    const flush = async () => {
        for (let i = 0; i < 20; i++) await Promise.resolve();
    };

    const setup = async (calendarId: string) => {
        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                {
                    provide: Router,
                    useValue: { navigate: jest.fn(), events: EMPTY },
                },
                { provide: Location, useValue: { replaceState: jest.fn() } },
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(
                            convertToParamMap({
                                calendar_id: calendarId,
                                route_ids: ROUTE_1,
                                time: '0700',
                            }),
                        ),
                        snapshot: { params: {} },
                    },
                },
                ...provideTrainDiagramServiceStub({
                    fetchTripClasses: () => of(undefined),
                    fetchTripBlocks,
                    fetchItineraryLinks: () => of(undefined),
                    fetchOperationIds: () => of(undefined),
                    fetchCalendar: () => of(true),
                    fetchNetworkStations: () => of(undefined),
                    fetchOperationSightingTimeCrossSection: fetchSighting,
                }),
                {
                    provide: RouteStationListState,
                    useValue: {
                        routeStations: signal([
                            { routeId: ROUTE_1, routeName: '本線' },
                        ]),
                    },
                },
                { provide: NotificationService, useValue: { open } },
                {
                    provide: OfflineSnapshots,
                    useValue: { save: jest.fn(), restore: jest.fn() },
                },
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars([CAL_TODAY]);
        const fixture = TestBed.createComponent(TrainDiagramComponent);
        await flush();
        // すでに見ている運用の充当編成
        TestBed.inject(TrainDiagramStore).setOperationSightingTimeCrossSection(
            '1',
            {} as never,
        );
        TestBed.inject(TrainDiagramStore).setOperationSightingTimeCrossSection(
            '2',
            {} as never,
        );
        jest.clearAllMocks();
        return fixture;
    };

    afterEach(() => {
        jest.clearAllMocks();
        fetchSighting.mockImplementation(() => of(undefined));
        TestBed.inject(TrainDiagramStore).resetLoading();
    });

    it('投稿されたら、すでに取っている運用の充当編成だけを取り直し、列車は取り直さない', async () => {
        const fixture = await setup(CAL_TODAY);

        TestBed.inject(OperationPostCardService).emitSubmitEvent();
        await flush();

        expect(fetchSighting).toHaveBeenCalledTimes(2);
        expect(fetchSighting).toHaveBeenCalledWith('1');
        expect(fetchSighting).toHaveBeenCalledWith('2');
        expect(fetchTripBlocks).not.toHaveBeenCalled();
        expect(open).not.toHaveBeenCalled();
        fixture.destroy();
    });

    it('今日のダイヤでなければ何も取らない', async () => {
        const fixture = await setup(CAL_OTHER);

        TestBed.inject(OperationPostCardService).emitSubmitEvent();
        await flush();

        expect(fetchSighting).not.toHaveBeenCalled();
        expect(fetchTripBlocks).not.toHaveBeenCalled();
        fixture.destroy();
    });

    it('取得に失敗したら通知を出し、投げない', async () => {
        const fixture = await setup(CAL_TODAY);
        const consoleError = jest
            .spyOn(console, 'error')
            .mockImplementation(() => {});
        fetchSighting.mockImplementation(() =>
            throwError(() => new Error('offline')),
        );

        TestBed.inject(OperationPostCardService).emitSubmitEvent();
        await flush();

        expect(open).toHaveBeenCalledWith('データを読み込めませんでした', 'OK');
        expect(TestBed.inject(TrainDiagramStore).isLoading()).toBe(false);
        consoleError.mockRestore();
        fixture.destroy();
    });
});
