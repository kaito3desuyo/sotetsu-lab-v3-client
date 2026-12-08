import { computed } from '@angular/core';
import {
    patchState,
    signalStore,
    withComputed,
    withMethods,
    withState,
} from '@ngrx/signals';
import { groupBy } from 'es-toolkit';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { toRailwayDateKey } from 'src/app/core/utils/railway-day';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';

type StoreProps = {
    /** 一覧を出しているダイヤ */
    calendarId: string | null;
    /** 'YYYY-MM' */
    month: string | null;
    /** 今見ている運用の id */
    operationId: string | null;
    /** ダイヤの運用の一覧 */
    operations: OperationDetailsDto[];
    /** operations がどのダイヤのものか。null なら未取得 */
    operationsFor: string | null;
    operationsError: boolean;
    /** operationId・month の月の目撃（api が運用で絞ったもの） */
    sightings: OperationSightingDetailsDto[];
    /** sightings がどの運用・月のものか */
    sightingsFor: { operationId: string; month: string } | null;
    /** 月の取得が一度終わったか */
    loaded: boolean;
    loadError: boolean;
    /** 月のダイヤの日（全ダイヤ分。祝日名とダイヤの日の両方に使う） */
    calendarDates: CalendarDateDetailsDto[];
    /** calendarDates がどの月のものか */
    calendarDatesMonth: string | null;
    /** ダイヤの日の取得が終わった月（失敗も含む）。calendarDatesMonth は成功した月だけ */
    calendarDatesSettledMonth: string | null;
    /** 要約。月を替えても取り直さない */
    summary: OperationSightingTimeCrossSectionDto | null;
    /** summary がどの運用（id）のものか。null なら未取得 */
    summaryFor: string | null;
    summaryError: boolean;
    /** 行路 */
    trips: OperationTripsDto | null;
    /** trips がどの運用（id）のものか。null なら未取得 */
    tripsFor: string | null;
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    calendarId: null,
    month: null,
    operationId: null,
    operations: [],
    operationsFor: null,
    operationsError: false,
    sightings: [],
    sightingsFor: null,
    loaded: false,
    loadError: false,
    calendarDates: [],
    calendarDatesMonth: null,
    calendarDatesSettledMonth: null,
    summary: null,
    summaryFor: null,
    summaryError: false,
    trips: null,
    tripsFor: null,
    loadingQueue: [],
};

export const RecordsOperationStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ sightings, loadingQueue }) => ({
        isLoading: computed(() => loadingQueue().length > 0),
        /** 日（鉄道日 'YYYY-MM-DD'）ごとの目撃。無効化されたものは除き、api が返した順を保つ */
        sightingsByDate: computed(
            (): Record<string, OperationSightingDetailsDto[]> =>
                groupBy(
                    sightings().filter((s) => !s.invalidation),
                    (s) => toRailwayDateKey(s.sightingTime),
                ),
        ),
    })),
    withMethods((store) => {
        // 取得の世代番号。時間で変わる値なので computed でなくクロージャに持つ
        let fetchSeq = 0;
        let datesSeq = 0;
        return {
            nextFetchSeq(): number {
                return ++fetchSeq;
            },
            isLatestFetch(seq: number): boolean {
                return seq === fetchSeq;
            },
            nextDatesSeq(): number {
                return ++datesSeq;
            },
            isLatestDatesFetch(seq: number): boolean {
                return seq === datesSeq;
            },
            setCalendarId(calendarId: string | null): void {
                patchState(store, { calendarId });
            },
            setOperations(
                calendarId: string,
                operations: OperationDetailsDto[],
            ): void {
                patchState(store, {
                    operations,
                    operationsFor: calendarId,
                    operationsError: false,
                });
            },
            setOperationsError(calendarId: string): void {
                patchState(store, {
                    operations: [],
                    operationsFor: calendarId,
                    operationsError: true,
                });
            },
            /** 月が変わるので、前の月の結果を捨てて条件を置く */
            startMonth(params: { operationId: string; month: string }): void {
                patchState(store, {
                    ...params,
                    sightings: [],
                    sightingsFor: null,
                    loaded: false,
                    loadError: false,
                });
            },
            setSightings(
                sightings: OperationSightingDetailsDto[],
                sightingsFor?: { operationId: string; month: string },
            ): void {
                patchState(store, {
                    sightings,
                    ...(sightingsFor ? { sightingsFor } : {}),
                });
            },
            setLoaded(loaded: boolean): void {
                patchState(store, { loaded });
            },
            setLoadError(loadError: boolean): void {
                patchState(store, { loadError });
            },
            setCalendarDates(
                month: string,
                calendarDates: CalendarDateDetailsDto[],
            ): void {
                patchState(store, {
                    calendarDates,
                    calendarDatesMonth: month,
                    calendarDatesSettledMonth: month,
                });
            },
            /** 取れなかった月。ダイヤの日は置かず、取得が終わったことだけ覚える */
            setCalendarDatesFailed(month: string): void {
                patchState(store, {
                    calendarDates: [],
                    calendarDatesMonth: null,
                    calendarDatesSettledMonth: month,
                });
            },
            startSummary(): void {
                patchState(store, {
                    summary: null,
                    summaryFor: null,
                    summaryError: false,
                });
            },
            setSummary(
                operationId: string,
                summary: OperationSightingTimeCrossSectionDto | null,
            ): void {
                patchState(store, {
                    summary,
                    summaryFor: operationId,
                    summaryError: false,
                });
            },
            setSummaryError(operationId: string): void {
                patchState(store, {
                    summary: null,
                    summaryFor: operationId,
                    summaryError: true,
                });
            },
            setTrips(
                operationId: string,
                trips: OperationTripsDto | null,
            ): void {
                patchState(store, { trips, tripsFor: operationId });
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
    withAppDevtools('RecordsOperationStore'),
);
