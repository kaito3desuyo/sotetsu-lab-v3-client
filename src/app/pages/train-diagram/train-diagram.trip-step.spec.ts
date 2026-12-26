import { NO_ERRORS_SCHEMA } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { setRouteStations } from 'src/app/global-states/testing/set-route-stations';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { TrainDiagramService } from './services/train-diagram.service';
import { TrainDiagramStore } from './stores/train-diagram.store';
import { TrainDiagramComponent } from './train-diagram.component';
import {
    FIXTURE_ITINERARY_LINKS,
    FIXTURE_ROUTE_ID,
    FIXTURE_ROUTES,
    FIXTURE_SELECTED_TRIP_ID,
    FIXTURE_STATIONS,
    FIXTURE_TRIP_BLOCKS_BY_DIRECTION,
    FIXTURE_TRIP_CLASSES,
    makeTrip,
} from './testing/diagram-fixture';

describe('TrainDiagramComponent 前後の列車へ移る', () => {
    let component: TrainDiagramComponent;
    let store: InstanceType<typeof TrainDiagramStore>;

    beforeEach(async () => {
        // 線の座標は「今の営業日」を起点にするため、時計を固定する（2026-11-10 12:00 JST）
        jest.useFakeTimers({ now: new Date('2026-11-10T03:00:00Z') });
        await TestBed.configureTestingModule({
            imports: [TrainDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: TrainDiagramService,
                    useValue: {
                        fetchTripClasses: () => of(undefined),
                        fetchTripBlocks: () => of(undefined),
                        fetchItineraryLinks: () => of(undefined),
                        fetchOperationIds: () => of(undefined),
                        fetchCalendar: () => of(true),
                        fetchNetworkStations: () => of(undefined),
                        fetchOperationSightingTimeCrossSection: () =>
                            of(undefined),
                    },
                },
            ],
        })
            .overrideComponent(TrainDiagramComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();
        setTodaysCalendars([]);
        setRouteStations(FIXTURE_ROUTES);

        store = TestBed.inject(TrainDiagramStore);
        component = TestBed.createComponent(
            TrainDiagramComponent,
        ).componentInstance;

        store.setNetworkStations(FIXTURE_STATIONS);
        store.setSelectedRouteIds([FIXTURE_ROUTE_ID]);
        store.setTripClasses(FIXTURE_TRIP_CLASSES);
        store.setTripBlocksByDirection(FIXTURE_TRIP_BLOCKS_BY_DIRECTION);
        store.setItineraryLinks(FIXTURE_ITINERARY_LINKS);
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('「次の列車」で同じ運用の次の列車を選び、中央へ跳ぶ要求を出す', () => {
        store.setSelectedTripId('D1');
        component.onStepTrip(1);

        expect(store.selectedTripId()).toBe('U1');
        const jump = component.jumpRequest();
        const line = component.diagramLines().find((l) => l.tripId === 'U1');
        expect(jump?.align).toBe('center');
        expect(jump?.minute).toBe(line?.minMinute);
        expect(jump?.y).toBe(line?.segments[0][0].y);
        expect(typeof jump?.y).toBe('number');
    });

    it('「前の列車」で 1 つ前に戻り、端では何もしない', () => {
        void component.onTripSelected('U1');
        component.onStepTrip(-1);
        expect(store.selectedTripId()).toBe('D1');

        component.onStepTrip(-1);
        expect(store.selectedTripId()).toBe('D1');
    });

    describe('neighborAvailability（カードの前後ボタンの出し分け）', () => {
        const availability = (tripId: string | null) => {
            store.setSelectedTripId(tripId);
            return component['neighborAvailability']();
        };

        // 運用 10A を D1（08:00）・D1m（08:12）・U1（08:30）の 3 本にし、運用の無い N1 も足す
        beforeEach(() => {
            const D1m = makeTrip({
                tripId: 'D1m',
                tripNumber: '803K',
                tripDirection: 1,
                tripClass: FIXTURE_TRIP_CLASSES[0],
                operationId: 'op-10A',
                operationNumber: '10A',
                stops: [
                    ['s1', '08:12:00', 1],
                    ['s2', '08:18:00', 1],
                    ['s3', '08:24:00', 1],
                ],
            });
            const N1 = {
                ...makeTrip({
                    tripId: 'N1',
                    tripNumber: '899K',
                    tripDirection: 1,
                    tripClass: FIXTURE_TRIP_CLASSES[0],
                    operationId: 'op-none',
                    operationNumber: 'none',
                    stops: [
                        ['s1', '09:00:00', 1],
                        ['s2', '09:10:00', 1],
                        ['s3', '09:20:00', 1],
                    ],
                }),
                tripOperationLists: [],
            };
            const base = FIXTURE_TRIP_BLOCKS_BY_DIRECTION;
            store.setTripBlocksByDirection({
                ...base,
                1: [
                    ...base[1],
                    ...[D1m, N1].map((trip) => ({
                        tripBlockId: trip.tripBlockId,
                        trips: [trip],
                    })),
                ],
            });
        });

        it('最初の列車は前が無く、次がある', () => {
            expect(availability('D1')).toEqual({ prev: false, next: true });
        });

        it('真ん中の列車は前も次もある', () => {
            expect(availability('D1m')).toEqual({ prev: true, next: true });
        });

        it('最後の列車は前があり、次が無い', () => {
            expect(availability('U1')).toEqual({ prev: true, next: false });
        });

        it('運用の無い列車は null', () => {
            expect(availability('N1')).toEqual({ prev: null, next: null });
        });

        it('選んだ列車が今の絞り込みで描かれていなければ null', () => {
            store.setDirectionFilter('up');
            expect(availability('D1')).toEqual({ prev: null, next: null });
        });
    });
});
