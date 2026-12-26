import { signal } from '@angular/core';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { TestBed, inject } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { DashboardStore } from '../stores/dashboard.store';
import { DashboardService } from './dashboard.service';

describe('Service: Dashboard', () => {
    const findManyItineraryLinks = jest.fn();
    const findManyByCalendarIds = jest.fn();
    const activeCalendarIds = signal<string[]>(['cal-1', 'sp-1']);

    beforeEach(() => {
        findManyItineraryLinks.mockReset();
        findManyByCalendarIds.mockReset();
        activeCalendarIds.set(['cal-1', 'sp-1']);
        findManyByCalendarIds.mockReturnValue(of([]));
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withXhr()),
                {
                    provide: DeviceStorage,
                    useValue: {
                        getItem: () => Promise.resolve(null),
                        setItem: () => Promise.resolve(),
                        removeItem: () => Promise.resolve(),
                    },
                },
                DashboardService,
                {
                    provide: OperationService,
                    useValue: { findManyItineraryLinks },
                },
                {
                    provide: TripBlockService,
                    useValue: {
                        findManyByCalendarIds,
                    },
                },
                {
                    provide: TodaysCalendarListState,
                    useValue: {
                        activeCalendarIds,
                    },
                },
                {
                    provide: RouteStationListState,
                    useValue: { routeStations: signal([]) },
                },
            ],
        });
        const store = TestBed.inject(DashboardStore);
        store.setTodaysCalendar({
            calendarId: 'cal-1',
        } as never);
        store.setItineraryLinks([]);
    });

    it('should ...', inject([DashboardService], (service: DashboardService) => {
        expect(service).toBeTruthy();
    }));

    it('走行本数の算出に運用のつながりを渡して取る', async () => {
        const links = [{ tripOperationListId: 't' }];
        findManyItineraryLinks.mockReturnValue(of(links));
        const service = TestBed.inject(DashboardService);

        await firstValueFrom(service.fetchRunningTripCount());

        expect(findManyItineraryLinks).toHaveBeenCalledWith({
            date: railwayDateKey(),
        });
        expect(findManyByCalendarIds).toHaveBeenCalledWith(
            expect.objectContaining({ calendarIds: ['cal-1', 'sp-1'] }),
        );
        expect(TestBed.inject(DashboardStore).itineraryLinks()).toEqual(links);
    });

    it('定期のダイヤが無く臨時だけの日でも、組があれば本数を取る', async () => {
        TestBed.inject(DashboardStore).setTodaysCalendar(null);
        findManyItineraryLinks.mockReturnValue(of([]));
        const service = TestBed.inject(DashboardService);

        await firstValueFrom(service.fetchRunningTripCount());

        expect(findManyByCalendarIds).toHaveBeenCalledWith(
            expect.objectContaining({ calendarIds: ['cal-1', 'sp-1'] }),
        );
        expect(findManyItineraryLinks).toHaveBeenCalled();
    });

    it('組が空なら取らずに本数を 0 にする', async () => {
        activeCalendarIds.set([]);
        const service = TestBed.inject(DashboardService);

        await firstValueFrom(service.fetchRunningTripCount());

        expect(findManyByCalendarIds).not.toHaveBeenCalled();
        expect(TestBed.inject(DashboardStore).runningTripCount()).toBe(0);
    });

    it('つながりが取れなくても本数は出す', async () => {
        findManyItineraryLinks.mockReturnValue(throwError(() => new Error()));
        const service = TestBed.inject(DashboardService);

        await expect(
            firstValueFrom(service.fetchRunningTripCount()),
        ).resolves.toBeUndefined();
    });
});

describe('Service: Dashboard（お気に入り）', () => {
    const byFormation = jest.fn();
    const byOperation = jest.fn();
    let service: DashboardService;
    let store: InstanceType<typeof DashboardStore>;

    const formationCs = {
        latestSighting: null,
        expectedSighting: { operation: { operationNumber: '54K' } },
        sightedAsOperation: null,
    };

    beforeEach(() => {
        byFormation.mockReset();
        byOperation.mockReset();
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withXhr()),
                {
                    provide: DeviceStorage,
                    useValue: {
                        getItem: () => Promise.resolve(null),
                        setItem: () => Promise.resolve(),
                        removeItem: () => Promise.resolve(),
                    },
                },
                DashboardService,
                {
                    provide: OperationSightingService,
                    useValue: {
                        findManyTimeCrossSectionsByFormationNumbers:
                            byFormation,
                        findManyTimeCrossSectionsByOperationNumbers:
                            byOperation,
                    },
                },
            ],
        });
        service = TestBed.inject(DashboardService);
        store = TestBed.inject(DashboardStore);
    });

    it('お気に入りの番号だけを渡し、要らない側の API は呼ばない', async () => {
        byFormation.mockReturnValue(of({ '10707': formationCs }));

        await firstValueFrom(
            service.fetchFavorites([{ kind: 'formation', number: '10707' }]),
        );

        expect(byFormation).toHaveBeenCalledWith({
            formationNumbers: ['10707'],
        });
        expect(byOperation).not.toHaveBeenCalled();
        expect(store.favoriteCrossSections()).toEqual({
            items: [{ kind: 'formation', number: '10707' }],
            byFormation: { '10707': formationCs },
            byOperation: {},
        });
        expect(store.favoritesFailed()).toBe(false);
    });

    it('空なら何も呼ばない', async () => {
        byFormation.mockReturnValue(of({ '10707': formationCs }));
        await firstValueFrom(
            service.fetchFavorites([{ kind: 'formation', number: '10707' }]),
        );

        await firstValueFrom(service.fetchFavorites([]), {
            defaultValue: undefined,
        });

        expect(byFormation).toHaveBeenCalledTimes(1);
    });

    it('失敗しても Observable はエラーにせず、前に取れた分を残して favoritesFailed を立てる', async () => {
        byFormation.mockReturnValue(of({ '10707': formationCs }));
        await firstValueFrom(
            service.fetchFavorites([{ kind: 'formation', number: '10707' }]),
        );
        byFormation.mockReturnValue(throwError(() => new Error('x')));
        byOperation.mockReturnValue(of({}));

        await expect(
            firstValueFrom(
                service.fetchFavorites([
                    { kind: 'formation', number: '10707' },
                    { kind: 'operation', number: '16K' },
                ]),
                { defaultValue: undefined },
            ),
        ).resolves.toBeUndefined();

        expect(store.favoritesFailed()).toBe(true);
        expect(store.favoriteCrossSections()?.items).toEqual([
            { kind: 'formation', number: '10707' },
        ]);
    });

    it('subscribe するまで API を呼ばない', () => {
        byFormation.mockReturnValue(of({ '10707': formationCs }));
        service.fetchFavorites([{ kind: 'formation', number: '10707' }]);
        expect(byFormation).not.toHaveBeenCalled();
    });
});
