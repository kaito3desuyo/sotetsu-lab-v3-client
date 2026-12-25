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
    AdminTripsFilter,
    EMPTY_ADMIN_TRIPS_FILTER,
    filterAdminTrips,
} from '../utils/admin-trips-filter.util';

type StoreProps = {
    calendarId: string | null;
    /** null は上り・下りの両方 */
    tripDirection: number | null;
    filter: AdminTripsFilter;
    /** 停車駅を渡して取った一覧（停車駅がなければ unfilteredTrips と同じ） */
    trips: TripSummaryDto[];
    /** 停車駅で絞っていない一覧。グループの追加の候補はここから探す */
    unfilteredTrips: TripSummaryDto[];
    /** 運用の id → 運用番号 */
    operationNumbers: Record<string, string>;
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    calendarId: null,
    tripDirection: 0,
    filter: EMPTY_ADMIN_TRIPS_FILTER,
    trips: [],
    unfilteredTrips: [],
    operationNumbers: {},
    loadingQueue: [],
};

/** 管理の列車のページ。条件は URL に持つので、設定も圏外用の控えも保存しない */
export const AdminTripsStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ trips, filter, operationNumbers, loadingQueue }) => ({
        filteredTrips: computed(() =>
            filterAdminTrips(
                trips(),
                filter(),
                new Map(Object.entries(operationNumbers())),
            ),
        ),
        isLoading: computed(() => loadingQueue().length > 0),
    })),
    withMethods((store) => {
        let fetchSeq = 0;
        let operationSeq = 0;
        return {
            nextFetchSeq: (): number => ++fetchSeq,
            isLatestFetch: (seq: number): boolean => seq === fetchSeq,
            nextOperationSeq: (): number => ++operationSeq,
            isLatestOperation: (seq: number): boolean => seq === operationSeq,
            setCondition(condition: {
                calendarId: string | null;
                tripDirection: number | null;
                filter: AdminTripsFilter;
            }): void {
                patchState(store, condition);
            },
            setTrips(trips: TripSummaryDto[]): void {
                patchState(store, { trips });
            },
            setUnfilteredTrips(unfilteredTrips: TripSummaryDto[]): void {
                patchState(store, { unfilteredTrips });
            },
            setOperationNumbers(
                operationNumbers: Record<string, string>,
            ): void {
                patchState(store, { operationNumbers });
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
