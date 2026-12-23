import { computed } from '@angular/core';
import {
    patchState,
    signalStore,
    withComputed,
    withMethods,
    withState,
} from '@ngrx/signals';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import {
    EMPTY_ADMIN_TRIPS_FILTER,
    filterAdminTrips,
} from '../utils/admin-trips-filter.util';

type StoreProps = {
    calendarId: string | null;
    tripDirection: number;
    tripNumberQuery: string;
    trips: TripSummaryDto[];
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    calendarId: null,
    tripDirection: 0,
    tripNumberQuery: '',
    trips: [],
    loadingQueue: [],
};

/** 管理の列車のページ。条件は URL に持つので、設定も圏外用の控えも保存しない */
export const AdminTripsStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ trips, tripNumberQuery, loadingQueue }) => ({
        filteredTrips: computed(() =>
            filterAdminTrips(
                trips(),
                { ...EMPTY_ADMIN_TRIPS_FILTER, tripNumber: tripNumberQuery() },
                new Map(),
            ),
        ),
        isLoading: computed(() => loadingQueue().length > 0),
    })),
    withMethods((store) => {
        let fetchSeq = 0;
        return {
            nextFetchSeq: (): number => ++fetchSeq,
            isLatestFetch: (seq: number): boolean => seq === fetchSeq,
            setCondition(condition: {
                calendarId: string | null;
                tripDirection: number;
                tripNumberQuery: string;
            }): void {
                patchState(store, condition);
            },
            setTrips(trips: TripSummaryDto[]): void {
                patchState(store, { trips });
            },
            enableLoading(): void {
                patchState(store, (s) => ({
                    loadingQueue: s.loadingQueue.concat(true),
                }));
            },
            disableLoading(): void {
                patchState(store, (s) => ({
                    loadingQueue: s.loadingQueue.slice(1),
                }));
            },
        };
    }),
    withAppDevtools('AdminTripsStore'),
);
