import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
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

    /** ダイヤの運用の一覧を取る。取れなければ空にして operationsError を立てる */
    fetchOperations(params: {
        calendarId: string;
        forceReload?: boolean;
    }): Observable<void> {
        const { calendarId, forceReload } = params;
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

    /** 月の目撃を取る。取っている間に新しい取得が始まったら、古い結果は捨てる */
    fetchMonth(params: {
        operationId: string;
        month: string;
        forceReload?: boolean;
    }): Observable<void> {
        const { operationId, month, forceReload } = params;
        const seq = this.#store.nextFetchSeq();
        this.#store.startMonth({ operationId, month });
        this.#store.enableLoading();
        return this.#operationSightingService
            .findManyBySpecificPeriod({
                ...monthPeriod(month),
                includeCarriedOver: true,
                operationId,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((sightings) => {
                    if (!this.#store.isLatestFetch(seq)) return;
                    this.#store.setSightings(sightings, { operationId, month });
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

    /** 要約を運用の番号で取る。運用が変わったときだけ呼ぶ */
    fetchSummary(params: {
        operationId: string;
        operationNumber: string;
        forceReload?: boolean;
    }): Observable<void> {
        const { operationId, operationNumber, forceReload } = params;
        this.#store.startSummary();
        const isCurrent = (): boolean =>
            this.#store.operationId() === operationId;
        return this.#operationSightingService
            .findOneTimeCrossSectionByOperationNumber({
                operationNumber,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((summary) => {
                    if (isCurrent())
                        this.#store.setSummary(operationId, summary);
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (isCurrent()) this.#store.setSummaryError(operationId);
                    return of(undefined);
                }),
            );
    }

    /** 行路を取る。運用が変わったときだけ呼ぶ。取れなければ null（行路のカードを出さない） */
    fetchTrips(params: {
        operationId: string;
        forceReload?: boolean;
    }): Observable<void> {
        const { operationId, forceReload } = params;
        const isCurrent = (): boolean =>
            this.#store.operationId() === operationId;
        return this.#operationService
            .findOneWithTrips({
                operationId,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .pipe(
                map((trips) => {
                    if (isCurrent()) this.#store.setTrips(operationId, trips);
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (isCurrent()) this.#store.setTrips(operationId, null);
                    return of(undefined);
                }),
            );
    }
}
