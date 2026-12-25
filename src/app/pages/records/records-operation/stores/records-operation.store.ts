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
    /** 'YYYY-MM' */
    month: string | null;
    /** 今見ている運用番号 */
    operationNumber: string | null;
    /** ダイヤの id ごとの運用の一覧。取れたダイヤだけ入る */
    operationsByCalendar: Record<string, OperationDetailsDto[]>;
    /** 臨時がありうる日（'YYYY-MM-DD'）ごとの、その日の運用。取れた日だけ入る */
    specialOperationsByDate: Record<string, OperationDetailsDto[]>;
    /** その日の運用が取れなかった日 */
    specialErrorDates: string[];
    /** 運用の一覧が取れなかったダイヤの id。読み方は、データがあればそれを出す（error より優先）。forceReload の取り直しが失敗すると古いデータと error が両方残る */
    operationsErrorCalendars: string[];
    /** operationNumber・month の月の目撃（api が運用番号で絞ったもの） */
    sightings: OperationSightingDetailsDto[];
    /** sightings がどの運用・月のものか */
    sightingsFor: { operationNumber: string; month: string } | null;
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
    /** summary がどの運用番号のものか。null なら未取得 */
    summaryFor: string | null;
    summaryError: boolean;
    /** 運用の id ごとの行路。取れた運用だけ入る。読み方は、データがあればそれを出す（tripsErrorOperations より優先） */
    tripsByOperation: Record<string, OperationTripsDto>;
    /** 行路が取れなかった（失敗・null）運用の id */
    tripsErrorOperations: string[];
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    month: null,
    operationNumber: null,
    operationsByCalendar: {},
    operationsErrorCalendars: [],
    specialOperationsByDate: {},
    specialErrorDates: [],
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
    tripsByOperation: {},
    tripsErrorOperations: [],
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
            setOperations(
                calendarId: string,
                operations: OperationDetailsDto[],
            ): void {
                patchState(store, (s) => ({
                    operationsByCalendar: {
                        ...s.operationsByCalendar,
                        [calendarId]: operations,
                    },
                    operationsErrorCalendars: s.operationsErrorCalendars.filter(
                        (id) => id !== calendarId,
                    ),
                }));
            },
            setSpecialOperations(
                date: string,
                operations: OperationDetailsDto[],
            ): void {
                patchState(store, (s) => ({
                    specialOperationsByDate: {
                        ...s.specialOperationsByDate,
                        [date]: operations,
                    },
                    specialErrorDates: s.specialErrorDates.filter(
                        (d) => d !== date,
                    ),
                }));
            },
            setSpecialError(date: string): void {
                patchState(store, (s) => ({
                    specialErrorDates: s.specialErrorDates.includes(date)
                        ? s.specialErrorDates
                        : [...s.specialErrorDates, date],
                }));
            },
            setOperationsError(calendarId: string): void {
                patchState(store, (s) => ({
                    operationsErrorCalendars:
                        s.operationsErrorCalendars.includes(calendarId)
                            ? s.operationsErrorCalendars
                            : [...s.operationsErrorCalendars, calendarId],
                }));
            },
            /** 取り直しを始めるので、失敗の一覧から外す */
            clearOperationsError(calendarId: string): void {
                patchState(store, (s) => ({
                    operationsErrorCalendars: s.operationsErrorCalendars.filter(
                        (id) => id !== calendarId,
                    ),
                }));
            },
            /** 取り直しを始めるので、失敗の一覧から外す */
            clearTripsError(operationId: string): void {
                patchState(store, (s) => ({
                    tripsErrorOperations: s.tripsErrorOperations.filter(
                        (id) => id !== operationId,
                    ),
                }));
            },
            /** 月が変わるので、前の月の結果を捨てて条件を置く */
            startMonth(params: {
                operationNumber: string;
                month: string;
            }): void {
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
                sightingsFor?: { operationNumber: string; month: string },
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
                operationNumber: string,
                summary: OperationSightingTimeCrossSectionDto | null,
            ): void {
                patchState(store, {
                    summary,
                    summaryFor: operationNumber,
                    summaryError: false,
                });
            },
            setSummaryError(operationNumber: string): void {
                patchState(store, {
                    summary: null,
                    summaryFor: operationNumber,
                    summaryError: true,
                });
            },
            setTrips(operationId: string, trips: OperationTripsDto): void {
                patchState(store, (s) => ({
                    tripsByOperation: {
                        ...s.tripsByOperation,
                        [operationId]: trips,
                    },
                    tripsErrorOperations: s.tripsErrorOperations.filter(
                        (id) => id !== operationId,
                    ),
                }));
            },
            setTripsError(operationId: string): void {
                patchState(store, (s) => ({
                    tripsErrorOperations: s.tripsErrorOperations.includes(
                        operationId,
                    )
                        ? s.tripsErrorOperations
                        : [...s.tripsErrorOperations, operationId],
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
    withAppDevtools('RecordsOperationStore'),
);
