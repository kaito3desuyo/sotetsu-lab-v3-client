import { Location } from '@angular/common';
import { NO_ERRORS_SCHEMA, PLATFORM_ID, Provider, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, EMPTY, of } from 'rxjs';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { TrainDiagramStore } from './stores/train-diagram.store';
import {
    FIXTURE_ITINERARY_LINKS,
    FIXTURE_ROUTE_ID,
    FIXTURE_ROUTES,
    FIXTURE_STATIONS,
    FIXTURE_TRIP_BLOCKS_BY_DIRECTION,
    FIXTURE_TRIP_CLASSES,
    makeTrip,
} from './testing/diagram-fixture';
import { provideTrainDiagramServiceStub } from './testing/train-diagram-service-stub';
import { TrainDiagramComponent } from './train-diagram.component';

const CAL_1 = '11111111-1111-4111-8111-111111111111';
const CAL_2 = '22222222-2222-4222-8222-222222222222';
const ROUTE_1 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
/** 図に描いている下りの列車（URL で読める UUID の id） */
const TRIP = '44444444-4444-4444-8444-444444444444';
/** 図にも取得結果にも無い列車 */
const UNKNOWN_TRIP = '55555555-5555-4555-8555-555555555555';

const TRIP_DETAILS = makeTrip({
    tripId: TRIP,
    tripNumber: '901K',
    tripDirection: 1,
    tripClass: FIXTURE_TRIP_CLASSES[0],
    operationId: 'op-uuid',
    operationNumber: '90A',
    stops: [
        ['s1', '10:00:00', 1],
        ['s2', '10:06:00', 1],
        ['s3', '10:12:00', 1],
    ],
});

describe('TrainDiagramComponent 選んだ列車の URL（trip_id）', () => {
    let fixture: ComponentFixture<TrainDiagramComponent>;
    let component: TrainDiagramComponent;
    let store: InstanceType<typeof TrainDiagramStore>;
    let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    let router: { navigate: jest.Mock };
    let location: { replaceState: jest.Mock };

    const baseParams = {
        calendar_id: CAL_1,
        route_ids: ROUTE_1,
        time: '0700',
    };

    /** 図の取得が済んだ状態にする（取得はスタブなので、列車はここで入れる） */
    async function create(
        params: Record<string, string>,
        extraProviders: Provider[] = [],
    ): Promise<void> {
        paramMap$ = new BehaviorSubject(convertToParamMap(params));
        router = {
            navigate: jest.fn(),
            events: EMPTY,
            url: '/train-diagram',
            currentNavigation: jest.fn(() => null),
            parseUrl: jest.fn(() => ({ root: { children: {} } })),
            createUrlTree: jest.fn(
                (commands: [string, Record<string, string>]) => commands[1],
            ),
            serializeUrl: jest.fn((p: Record<string, string>) => {
                const matrix = Object.entries(p)
                    .map(([key, value]) => `${key}=${value}`)
                    .join(';');
                return `/train-diagram;${matrix}`;
            }),
        } as unknown as typeof router;
        location = { replaceState: jest.fn() };

        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                ...extraProviders,
                { provide: Router, useValue: router },
                { provide: Location, useValue: location },
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: paramMap$, snapshot: { params } },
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
                        // URL の路線（ROUTE_1）は一覧にある扱いにし、図は試験用の路線（駅つき）で描く
                        routeStations: signal([
                            ...FIXTURE_ROUTES,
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
        setTodaysCalendars([]);

        store = TestBed.inject(TrainDiagramStore);
        fixture = TestBed.createComponent(TrainDiagramComponent);
        component = fixture.componentInstance;
        // 起動時の取得（スタブ）を済ませてから、図の中身を入れる
        for (let i = 0; i < 5; i++) {
            await Promise.resolve();
        }

        store.setNetworkStations(FIXTURE_STATIONS);
        store.setSelectedRouteIds([FIXTURE_ROUTE_ID]);
        store.setTripClasses(FIXTURE_TRIP_CLASSES);
        const base = FIXTURE_TRIP_BLOCKS_BY_DIRECTION;
        store.setTripBlocksByDirection({
            ...base,
            1: [
                ...base[1],
                {
                    tripBlockId: TRIP_DETAILS.tripBlockId,
                    trips: [TRIP_DETAILS],
                },
            ],
        });
        store.setItineraryLinks(FIXTURE_ITINERARY_LINKS);
        store.setHasFetchedTrainDiagram(true);
        fixture.detectChanges();
    }

    const lastUrl = (): string | undefined =>
        location.replaceState.mock.calls.at(-1)?.[0];

    beforeEach(() => {
        // 線の座標は「今の営業日」を起点にするため、時計を固定する（2026-11-10 12:00 JST）
        jest.useFakeTimers({ now: new Date('2026-11-10T03:00:00Z') });
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    describe('選ぶと書き、外すと消す', () => {
        beforeEach(() => create(baseParams));

        it('列車を選ぶと replaceState の URL に trip_id が付く（Router は通さない）', () => {
            router.navigate.mockClear();
            location.replaceState.mockClear();

            void component.onTripSelected(TRIP);

            expect(lastUrl()).toContain(`trip_id=${TRIP}`);
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('情報のカードを閉じると trip_id が消える', () => {
            void component.onTripSelected(TRIP);

            component.onInfoPanelClosed();

            expect(lastUrl()).not.toContain('trip_id');
            expect(lastUrl()).toContain('time=0700');
        });

        it('背景を押して選びを外しても消える', () => {
            void component.onTripSelected(TRIP);

            void component.onTripSelected(null);

            expect(lastUrl()).not.toContain('trip_id');
        });

        it('路線・方向を替えて選びが外れたら消える', () => {
            void component.onTripSelected(TRIP);

            component.onDirectionFilterChange('up');

            expect(lastUrl()).not.toContain('trip_id');
        });

        it('ダイヤを替えるときは trip_id を落とす', () => {
            void component.onTripSelected(TRIP);

            component.onCalendarIdChange(CAL_2);

            const [, params] = router.navigate.mock.calls.at(-1)?.[0] ?? [];
            expect(params).toMatchObject({ calendar_id: CAL_2 });
            expect(params).not.toHaveProperty('trip_id');
        });

        it('日付を替えるときも trip_id を落とす', () => {
            void component.onTripSelected(TRIP);

            component.onDateChange('2026-11-11');

            const [, params] = router.navigate.mock.calls.at(-1)?.[0] ?? [];
            expect(params).toMatchObject({ date: '2026-11-11' });
            expect(params).not.toHaveProperty('trip_id');
        });
    });

    describe('trip_id 付きで開く', () => {
        it('取得のあとにその列車を選び、真ん中へ動かす（time があっても trip_id が勝つ）', async () => {
            await create({ ...baseParams, trip_id: TRIP });

            expect(store.selectedTripId()).toBe(TRIP);
            const line = component
                .diagramLines()
                .find((l) => l.tripId === TRIP);
            const jump = component.jumpRequest();
            expect(jump?.align).toBe('center');
            expect(jump?.minute).toBe(line?.minMinute);
            expect(jump?.y).toBe(line?.segments[0][0].y);
            // 選べたので URL の trip_id は消さない
            expect(lastUrl() ?? `trip_id=${TRIP}`).toContain(`trip_id=${TRIP}`);
        });

        it('サーバーでは trip_id の列車を選ばない（目撃をサーバーから取って HTML に焼き込まない）', async () => {
            await create({ ...baseParams, trip_id: TRIP }, [
                { provide: PLATFORM_ID, useValue: 'server' },
            ]);

            expect(store.selectedTripId()).toBeNull();
        });

        it('図に無い id は選ばず、URL から消し、見つからない表示にしない', async () => {
            await create({ ...baseParams, trip_id: UNKNOWN_TRIP });

            expect(store.selectedTripId()).toBeNull();
            expect(component.notFound()).toBe(false);
            expect(lastUrl()).toBeDefined();
            expect(lastUrl()).not.toContain('trip_id');
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('今の絞り込みで描いていない列車は選ばず、URL から消す', async () => {
            // TRIP は下り。上りだけを描いているので図に出ない
            await create({ ...baseParams, direction: 'up', trip_id: TRIP });

            expect(store.selectedTripId()).toBeNull();
            expect(component.notFound()).toBe(false);
            expect(lastUrl()).not.toContain('trip_id');
        });

        it('UUID でない値は選ばず、URL から消し、見つからない表示にしない', async () => {
            await create({ ...baseParams, trip_id: 'undefined' });

            expect(store.selectedTripId()).toBeNull();
            expect(component.notFound()).toBe(false);
            expect(lastUrl()).toBeDefined();
            expect(lastUrl()).not.toContain('trip_id');
        });
    });
});
