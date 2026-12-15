import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { CalendarQuery } from '../infrastructure/queries/calendar.query';
import { ActiveCalendarDto } from './dtos/active-calendar.dto';
import { CalendarDetailsDto } from './dtos/calendar-details.dto';
import {
    CreateSpecialCalendarDto,
    SpecialCalendarDetailsDto,
    UpdateSpecialCalendarDto,
} from './dtos/special-calendar-details.dto';

@Injectable({ providedIn: 'root' })
export class CalendarService {
    readonly #calendarQuery = inject(CalendarQuery);
    readonly #queryInvalidator = inject(QueryInvalidator);

    findMany(params?: {
        serviceName?: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto[]> {
        return this.#calendarQuery.findMany(params);
    }

    findOne(params: {
        calendarId: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto | null> {
        return this.#calendarQuery.findOne(params);
    }

    findOneBySpecificDate(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto | null> {
        return this.#calendarQuery.findOneBySpecificDate(params);
    }

    findManyActive(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<ActiveCalendarDto[]> {
        return this.#calendarQuery.findManyActive(params);
    }

    findManySpecial(params?: {
        parentCalendarId?: string;
        forceReload?: boolean;
    }): Observable<SpecialCalendarDetailsDto[]> {
        return this.#calendarQuery.findManySpecial(params);
    }

    findOneSpecial(params: {
        calendarId: string;
        forceReload?: boolean;
    }): Observable<SpecialCalendarDetailsDto | null> {
        return this.#calendarQuery.findOneSpecial(params);
    }

    createSpecial(
        body: CreateSpecialCalendarDto,
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#calendarQuery
            .createSpecial(body)
            .pipe(tap(() => this.#invalidate()));
    }

    updateSpecial(
        calendarId: string,
        body: UpdateSpecialCalendarDto,
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#calendarQuery
            .updateSpecial(calendarId, body)
            .pipe(tap(() => this.#invalidate()));
    }

    deleteSpecial(calendarId: string): Observable<void> {
        return this.#calendarQuery
            .deleteSpecial(calendarId)
            .pipe(tap(() => this.#invalidate()));
    }

    setReplacedTrips(
        calendarId: string,
        tripIds: string[],
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#calendarQuery
            .setReplacedTrips(calendarId, tripIds)
            .pipe(tap(() => this.#invalidate()));
    }

    addOperations(
        calendarId: string,
        operationNumbers: string[],
    ): Observable<OperationDetailsDto[]> {
        return this.#calendarQuery
            .addOperations(calendarId, operationNumbers)
            .pipe(tap(() => this.#invalidate()));
    }

    removeOperation(calendarId: string, operationId: string): Observable<void> {
        return this.#calendarQuery
            .removeOperation(calendarId, operationId)
            .pipe(tap(() => this.#invalidate()));
    }

    copyOperationsFromParent(
        calendarId: string,
    ): Observable<OperationDetailsDto[]> {
        return this.#calendarQuery
            .copyOperationsFromParent(calendarId)
            .pipe(tap(() => this.#invalidate()));
    }

    /** 臨時ダイヤの書き込みは、時刻表系の取得（列車・運用・有効なダイヤ）に響く */
    #invalidate(): void {
        this.#queryInvalidator.invalidate('timetable');
    }
}
