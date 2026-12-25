import { computed } from '@angular/core';
import {
    patchState,
    signalStore,
    withComputed,
    withMethods,
    withState,
} from '@ngrx/signals';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';

type StoreProps = {
    rows: RegularTimetableDto[];
    loaded: boolean;
    loadError: boolean;
    saving: boolean;
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    rows: [],
    loaded: false,
    loadError: false,
    saving: false,
    loadingQueue: [],
};

export const AdminRegularTimetableStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ loadingQueue }) => ({
        isLoading: computed(() => loadingQueue().length > 0),
    })),
    withMethods((store) => {
        let fetchSeq = 0;
        return {
            nextFetchSeq: (): number => ++fetchSeq,
            isLatestFetch: (seq: number): boolean => seq === fetchSeq,
            setLoaded(rows: RegularTimetableDto[]): void {
                patchState(store, { rows, loaded: true, loadError: false });
            },
            setRows(rows: RegularTimetableDto[]): void {
                patchState(store, { rows });
            },
            setLoadError(): void {
                patchState(store, { loadError: true });
            },
            setSaving(saving: boolean): void {
                patchState(store, { saving });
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
    withAppDevtools('AdminRegularTimetableStore'),
);
