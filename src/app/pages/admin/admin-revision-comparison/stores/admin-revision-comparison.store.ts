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
import { RevisionComparisonDto } from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripBlockWithTripsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import {
    buildRevisionRows,
    countRevisionRows,
    DEFAULT_REVISION_FILTER,
    filterRevisionRows,
    RevisionFilter,
} from '../utils/revision-rows.util';

/** 開いた行の全駅の時刻。previous は前のグループ（added の行は null）、current は相手の列車のグループ */
export interface RevisionDetail {
    key: string;
    previous: TripBlockWithTripsDto | null;
    current: TripBlockWithTripsDto[];
}

type StoreProps = {
    /** 平日・土休日だけ。始まりの日の新しい順 */
    calendars: RegularTimetableDto[];
    calendarId: string | null;
    tripDirection: number;
    comparison: RevisionComparisonDto | null;
    filter: RevisionFilter;
    /** 新しいダイヤの運用。番号順 */
    operations: OperationDetailsDto[];
    /** 前のダイヤの運用の id → 番号 */
    previousOperationNumbers: Record<string, string>;
    openKey: string | null;
    detail: RevisionDetail | null;
    detailError: boolean;
    saving: boolean;
    /** 書き込みのあとの取り直しに失敗し、見えている照合が古い */
    stale: boolean;
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    calendars: [],
    calendarId: null,
    tripDirection: 0,
    comparison: null,
    filter: DEFAULT_REVISION_FILTER,
    operations: [],
    previousOperationNumbers: {},
    openKey: null,
    detail: null,
    detailError: false,
    saving: false,
    stale: false,
    loadingQueue: [],
};

/** 前のダイヤとの照合ページ。ダイヤと向きは URL、状態・列車番号・時間帯はここに持つ。設定も圏外用の控えも保存しない */
export const AdminRevisionComparisonStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ comparison, filter, loadingQueue, saving, stale }) => {
        const rows = computed(() => {
            const dto = comparison();
            return dto === null ? [] : buildRevisionRows(dto);
        });
        return {
            rows,
            visibleRows: computed(() => filterRevisionRows(rows(), filter())),
            counts: computed(() => countRevisionRows(rows())),
            isLoading: computed(() => loadingQueue().length > 0),
            /** 書き込み中か、見えている照合が古いときは書き込めない */
            writeLocked: computed(() => saving() || stale()),
        };
    }),
    withMethods((store) => {
        // 時間で変わる値は computed でなくクロージャに持つ
        let fetchSeq = 0;
        let comparisonSeq = 0;
        let openSeq = 0;
        let epoch = 0;
        let openedIds: { key: string; ids: string[] } | null = null;
        return {
            nextFetchSeq: (): number => ++fetchSeq,
            isLatestFetch: (seq: number): boolean => seq === fetchSeq,
            /** 照合を置いてよいのは、最後に始めた取得だけ（取得も取り直しも） */
            nextComparisonSeq: (): number => ++comparisonSeq,
            isLatestComparison: (seq: number): boolean => seq === comparisonSeq,
            nextOpenSeq: (): number => ++openSeq,
            isLatestOpen: (seq: number): boolean => seq === openSeq,
            /** ダイヤか向きが変わるたびに増える。書き込みの応答が今の条件のものかを見る */
            conditionEpoch: (): number => epoch,
            /** 開いた行の時刻を、どの相手のグループ（id）で取りに行ったか */
            openedIds: (): { key: string; ids: string[] } | null => openedIds,
            setCondition(condition: {
                calendarId: string | null;
                tripDirection: number;
            }): void {
                if (
                    condition.calendarId === store.calendarId() &&
                    condition.tripDirection === store.tripDirection()
                ) {
                    return;
                }
                epoch++;
                fetchSeq++;
                comparisonSeq++;
                openSeq++;
                openedIds = null;
                patchState(store, {
                    ...condition,
                    comparison: null,
                    openKey: null,
                    detail: null,
                    detailError: false,
                    stale: false,
                });
            },
            setFilter(filter: RevisionFilter): void {
                patchState(store, { filter });
            },
            setCalendars(calendars: RegularTimetableDto[]): void {
                patchState(store, { calendars });
            },
            setOperations(data: {
                operations: OperationDetailsDto[];
                previousOperationNumbers: Record<string, string>;
            }): void {
                patchState(store, data);
            },
            setComparison(comparison: RevisionComparisonDto): void {
                patchState(store, { comparison });
            },
            setStale(stale: boolean): void {
                patchState(store, { stale });
            },
            setSaving(saving: boolean): void {
                patchState(store, { saving });
            },
            /** 行を開く。時刻が届くまで detail は空 */
            startOpen(key: string, ids: string[]): void {
                openedIds = { key, ids };
                patchState(store, {
                    openKey: key,
                    detail: null,
                    detailError: false,
                });
            },
            setDetail(detail: RevisionDetail, detailError: boolean): void {
                patchState(store, { detail, detailError });
            },
            setDetailError(): void {
                patchState(store, { detail: null, detailError: true });
            },
            closeOpen(): void {
                openSeq++;
                openedIds = null;
                patchState(store, {
                    openKey: null,
                    detail: null,
                    detailError: false,
                });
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
    withAppDevtools('AdminRevisionComparisonStore'),
);
