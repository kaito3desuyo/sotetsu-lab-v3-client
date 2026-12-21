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
            /** 取れた一覧を入れる。年を渡したら、ここで年を確定する（取得に成功してから見出しを変える） */
            setLoaded(
                holidays: HolidayDto[],
                regulars: RegularTimetableDto[],
                year?: number,
            ): void {
                patchState(store, {
                    ...(year !== undefined ? { year } : {}),
                    holidays,
                    regulars,
                    loaded: true,
                    loadError: false,
                });
            },
            /** ページを開いたとき。前に開いたときの一覧を一瞬でも出さないよう、一覧を下げる */
            resetView(): void {
                patchState(store, {
                    holidays: [],
                    loaded: false,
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
