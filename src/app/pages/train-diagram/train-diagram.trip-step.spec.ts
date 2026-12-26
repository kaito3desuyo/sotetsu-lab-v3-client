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

    afterEach(() => {
        jest.restoreAllMocks();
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
    });

    it('「前の列車」で 1 つ前に戻り、端では何もしない', () => {
        void component.onTripSelected('U1');
        component.onStepTrip(-1);
        expect(store.selectedTripId()).toBe('D1');

        component.onStepTrip(-1);
        expect(store.selectedTripId()).toBe('D1');
    });
});
