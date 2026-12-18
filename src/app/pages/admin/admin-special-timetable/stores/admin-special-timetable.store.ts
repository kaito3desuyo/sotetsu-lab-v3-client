import { computed } from '@angular/core';
import {
    patchState,
    signalStore,
    withComputed,
    withMethods,
    withState,
} from '@ngrx/signals';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';

type StoreProps = {
    specials: SpecialCalendarDetailsDto[];
    /** 親にできる定期ダイヤ */
    parents: CalendarDetailsDto[];
    loaded: boolean;
    loadError: boolean;
    saving: boolean;
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    specials: [],
    parents: [],
    loaded: false,
    loadError: false,
    saving: false,
    loadingQueue: [],
};

export const AdminSpecialTimetableStore = signalStore(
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
            setLoaded(
                specials: SpecialCalendarDetailsDto[],
                parents: CalendarDetailsDto[],
            ): void {
                patchState(store, {
                    specials,
                    parents,
                    loaded: true,
                    loadError: false,
                });
            },
            setSpecials(specials: SpecialCalendarDetailsDto[]): void {
                patchState(store, { specials });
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
    withAppDevtools('AdminSpecialTimetableStore'),
);
