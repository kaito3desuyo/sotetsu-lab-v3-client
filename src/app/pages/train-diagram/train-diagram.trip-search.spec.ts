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

describe('TrainDiagramComponent 列車番号・運用番号の検索', () => {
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

    it('当たる列車番号で、その列車を選び、中央へ跳ぶ要求を出す', () => {
        component.onTripSearch('2301k');

        expect(store.selectedTripId()).toBe('D2');
        const jump = component.jumpRequest();
        expect(jump?.align).toBe('center');
        const line = component.diagramLines().find((l) => l.tripId === 'D2');
        expect(jump?.minute).toBe(line?.minMinute);
        expect(jump?.y).toBe(line?.segments[0][0].y);
        expect(component.searchNotFound()).toBe(false);
    });

    it('運用番号でも当たる', () => {
        component.onTripSearch('20A');
        expect(store.selectedTripId()).toBe('D2');
    });

    it('どれにも当たらなければ searchNotFound が true になり、打ち直すと false に戻る', () => {
        component.onTripSearch('9999');
        expect(component.searchNotFound()).toBe(true);
        expect(store.selectedTripId()).not.toBe('D2');

        component.onTripSearchEdit();
        expect(component.searchNotFound()).toBe(false);
    });

    it('外れたあと、当たる列車番号で探すと searchNotFound が false に戻る', () => {
        component.onTripSearch('9999');
        expect(component.searchNotFound()).toBe(true);

        component.onTripSearch('2301K');
        expect(component.searchNotFound()).toBe(false);
    });

    it('運用の列車が今の絞り込みで描かれていなければ、見つからない扱いにする', () => {
        store.setDirectionFilter('up');
        component.onTripSearch('20A');
        expect(component.searchNotFound()).toBe(true);
    });
});
