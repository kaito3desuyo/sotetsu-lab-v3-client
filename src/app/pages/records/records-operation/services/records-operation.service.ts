import { Injectable, inject } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { monthPeriod } from '../../shared/records-month.util';
import { RecordsOperationStore } from '../stores/records-operation.store';

/** 運用の記録の取得。運用の一覧（ダイヤごと）・月の目撃とダイヤの日（月ごと）・要約と行路（運用ごと）は別々に取る。 */
@Injectable()
export class RecordsOperationService {
    readonly #store = inject(RecordsOperationStore);
    readonly #operationSightingService = inject(OperationSightingService);
    readonly #operationService = inject(OperationService);
    readonly #calendarDateService = inject(CalendarDateService);
    readonly #calendarService = inject(CalendarService);

    /** ダイヤの運用の一覧を取る。持っているダイヤは取り直さない。取れなければ operationsErrorCalendars に足す */
    fetchOperations(calendarId: string, forceReload = false): Observable<void> {
        if (!forceReload && this.#store.operationsByCalendar()[calendarId]) {
            return of(undefined);
        }
        this.#store.clearOperationsError(calendarId);
        return this.#operationService
            .findManyByCalendarId({
                calendarId,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((operations) => {
                    this.#store.setOperations(calendarId, operations);
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    this.#store.setOperationsError(calendarId);
                    return of(undefined);
                }),
            );
    }

    /** 臨時がありうる日の運用をその日に有効なダイヤの組で取る。持っている日は取り直さない。取れなければ specialErrorDates に足す */
    fetchSpecialOperations(
        date: string,
        forceReload = false,
    ): Observable<void> {
        if (!forceReload && this.#store.specialOperationsByDate()[date]) {
            return of(undefined);
        }
        const reload = forceReload ? { forceReload: true } : {};
        // /operations/active は calendar を結ばないので、その日の有効なダイヤから calendarId で結ぶ。
        // ダイヤが取れない・組に無いときは、結ばないまま（運用だけ）にする
        return forkJoin([
            this.#operationService.findManyActive({ date, ...reload }),
            this.#calendarService.findManyActive({ date, ...reload }).pipe(
                catchError((error: unknown) => {
                    console.error(error);
                    return of<ActiveCalendarDto[]>([]);
                }),
            ),
        ]).pipe(
            map(([operations, calendars]) => {
                this.#store.setSpecialOperations(
                    date,
                    operations.map((operation) => {
                        const calendar = calendars.find(
                            (c) => c.calendarId === operation.calendarId,
                        );
                        return operation.calendar || !calendar
                            ? operation
                            : { ...operation, calendar };
                    }),
                );
            }),
            catchError((error: unknown) => {
                console.error(error);
                this.#store.setSpecialError(date);
                return of(undefined);
            }),
        );
    }

    /** 月の目撃を取る。取っている間に新しい取得が始まったら、古い結果は捨てる */
    fetchMonth(params: {
        operationNumber: string;
        month: string;
        forceReload?: boolean;
    }): Observable<void> {
        const { operationNumber, month, forceReload } = params;
        const seq = this.#store.nextFetchSeq();
        this.#store.startMonth({ operationNumber, month });
        this.#store.enableLoading();
        return this.#operationSightingService
            .findManyBySpecificPeriod({
                ...monthPeriod(month),
                includeCarriedOver: true,
                operationNumber,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((sightings) => {
                    if (!this.#store.isLatestFetch(seq)) return;
                    this.#store.setSightings(sightings, {
                        operationNumber,
                        month,
                    });
                    this.#store.setLoaded(true);
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (this.#store.isLatestFetch(seq)) {
                        this.#store.setLoadError(true);
                        this.#store.setLoaded(true);
                    }
                    return of(undefined);
                }),
                finalize(() => this.#store.disableLoading()),
            );
    }

    /** 月のダイヤの日を全ダイヤ分取る。取れなければダイヤの日を置かず、取れなかったことだけ覚える */
    fetchCalendarDates(params: {
        month: string;
        forceReload?: boolean;
    }): Observable<void> {
        const { month, forceReload } = params;
        const seq = this.#store.nextDatesSeq();
        return this.#calendarDateService
            .findMany({
                ...monthPeriod(month),
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((calendarDates) => {
                    if (this.#store.isLatestDatesFetch(seq)) {
                        this.#store.setCalendarDates(month, calendarDates);
                    }
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (this.#store.isLatestDatesFetch(seq)) {
                        this.#store.setCalendarDatesFailed(month);
                    }
                    return of(undefined);
                }),
            );
    }

    /** 要約を運用番号で取る。番号が変わったときだけ呼ぶ */
    fetchSummary(
        operationNumber: string,
        forceReload = false,
    ): Observable<void> {
        this.#store.startSummary();
        const isCurrent = (): boolean =>
            this.#store.operationNumber() === operationNumber;
        return this.#operationSightingService
            .findOneTimeCrossSectionByOperationNumber({
                operationNumber,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((summary) => {
                    if (isCurrent())
                        this.#store.setSummary(operationNumber, summary);
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (isCurrent())
                        this.#store.setSummaryError(operationNumber);
                    return of(undefined);
                }),
            );
    }

    /** 行路を取る。持っている運用は取り直さない。取れなければ tripsErrorOperations に足す */
    fetchTrips(operationId: string, forceReload = false): Observable<void> {
        if (!forceReload && this.#store.tripsByOperation()[operationId]) {
            return of(undefined);
        }
        this.#store.clearTripsError(operationId);
        return this.#operationService
            .findOneWithTrips({
                operationId,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((trips) => {
                    if (trips) this.#store.setTrips(operationId, trips);
                    else this.#store.setTripsError(operationId);
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    this.#store.setTripsError(operationId);
                    return of(undefined);
                }),
            );
    }
}
