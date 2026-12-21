import { computed } from '@angular/core';
import {
    patchState,
    signalStore,
    withComputed,
    withMethods,
    withState,
} from '@ngrx/signals';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { HolidayDto } from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';

type StoreProps = {
    year: number;
    holidays: HolidayDto[];
    regulars: RegularTimetableDto[];
    loaded: boolean;
    loadError: boolean;
    saving: boolean;
    loadingQueue: boolean[];
};

function initialState(): StoreProps {
    return {
        year: Number(railwayDateKey().slice(0, 4)),
        holidays: [],
        regulars: [],
        loaded: false,
        loadError: false,
        saving: false,
        loadingQueue: [],
    };
}

export const AdminHolidaysStore = signalStore(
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
            setYear(year: number): void {
                patchState(store, { year });
            },
            setLoaded(
                holidays: HolidayDto[],
                regulars: RegularTimetableDto[],
            ): void {
                patchState(store, {
                    holidays,
                    regulars,
                    loaded: true,
                    loadError: false,
                });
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
    withAppDevtools('AdminHolidaysStore'),
);
