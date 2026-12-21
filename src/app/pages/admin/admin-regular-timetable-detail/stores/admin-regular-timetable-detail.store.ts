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
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';

type StoreProps = {
    calendar: RegularTimetableDto | null;
    previous: RegularTimetableDto | null;
    operations: OperationDetailsDto[];
    previousNumbers: string[];
    selectedIds: string[];
    notFound: boolean;
    loaded: boolean;
    loadError: boolean;
    saving: boolean;
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    calendar: null,
    previous: null,
    operations: [],
    previousNumbers: [],
    selectedIds: [],
    notFound: false,
    loaded: false,
    loadError: false,
    saving: false,
    loadingQueue: [],
};

export const AdminRegularTimetableDetailStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ loadingQueue, loadError, saving }) => {
        const isLoading = computed(() => loadingQueue().length > 0);
        return {
            isLoading,
            /** 取得中・取得の失敗・保存中は書き込めない（見えている一覧が今のものとは限らない） */
            writeLocked: computed(() => isLoading() || loadError() || saving()),
        };
    }),
    withMethods((store) => {
        let fetchSeq = 0;
        return {
            nextFetchSeq: (): number => ++fetchSeq,
            isLatestFetch: (seq: number): boolean => seq === fetchSeq,
            setLoaded(data: {
                calendar: RegularTimetableDto;
                previous: RegularTimetableDto | null;
                operations: OperationDetailsDto[];
                previousNumbers: string[];
            }): void {
                patchState(store, {
                    ...data,
                    selectedIds: [],
                    notFound: false,
                    loaded: true,
                    loadError: false,
                });
            },
            /** 書き込みのあとの読み直し。運用だけを入れ替え、選択を空にする */
            setOperations(operations: OperationDetailsDto[]): void {
                patchState(store, { operations, selectedIds: [] });
            },
            /** 別の定期ダイヤに移ったら、前のダイヤを出さないように中身を空にする */
            resetForCalendar(calendarId: string): void {
                if (store.calendar()?.calendarId === calendarId) return;
                patchState(store, {
                    ...initialState,
                    loadingQueue: store.loadingQueue(),
                    saving: store.saving(),
                });
            },
            /**
             * 書き込みのあとの読み直しに失敗した。見えている運用は古いので、一覧と選択を下げて
             * 取得の失敗の表示（再読み込み）にする
             */
            setStale(): void {
                patchState(store, {
                    operations: [],
                    selectedIds: [],
                    loaded: false,
                    loadError: true,
                });
            },
            setNotFound(): void {
                patchState(store, {
                    ...initialState,
                    loadingQueue: store.loadingQueue(),
                    notFound: true,
                    loaded: true,
                });
            },
            setLoadError(): void {
                patchState(store, { loadError: true });
            },
            setSaving(saving: boolean): void {
                patchState(store, { saving });
            },
            setSelected(ids: string[]): void {
                patchState(store, { selectedIds: ids });
            },
            toggle(id: string): void {
                patchState(store, (s) => ({
                    selectedIds: s.selectedIds.includes(id)
                        ? s.selectedIds.filter((x) => x !== id)
                        : [...s.selectedIds, id],
                }));
            },
            selectAll(on: boolean): void {
                patchState(store, (s) => ({
                    selectedIds: on
                        ? s.operations.map((o) => o.operationId)
                        : [],
                }));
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
    withAppDevtools('AdminRegularTimetableDetailStore'),
);
