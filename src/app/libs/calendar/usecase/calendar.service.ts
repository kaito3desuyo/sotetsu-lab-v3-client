import { Injectable, inject } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { CalendarQuery } from '../infrastructure/queries/calendar.query';
import { ActiveCalendarDto } from './dtos/active-calendar.dto';
import { CalendarDetailsDto } from './dtos/calendar-details.dto';
import { HolidayDto, PutCalendarDateDto } from './dtos/holiday.dto';
import { RegularTimetableDto } from './dtos/regular-timetable.dto';
import { CreateRevisionDto, RevisionResultDto } from './dtos/revision.dto';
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

    findManyRegular(): Observable<RegularTimetableDto[]> {
        return this.#calendarQuery.findManyRegular();
    }

    createRevision(body: CreateRevisionDto): Observable<RevisionResultDto> {
        return this.#calendarQuery
            .createRevision(body)
            .pipe(tap(() => this.#invalidate()));
    }

    moveRevision(startDate: string, to: string): Observable<RevisionResultDto> {
        return this.#calendarQuery
            .moveRevision(startDate, to)
            .pipe(tap(() => this.#invalidate()));
    }

    cancelRevision(startDate: string): Observable<void> {
        return this.#calendarQuery
            .cancelRevision(startDate)
            .pipe(tap(() => this.#invalidate()));
    }

    findHolidays(params: {
        from: string;
        to: string;
    }): Observable<HolidayDto[]> {
        return this.#calendarQuery.findHolidays(params);
    }

    /**
     * そのダイヤの日付を一覧どおりに置き換える（memo を省くか null にすると空になる）。
     * expectedDates（読んだときの一覧）を渡すと、読んだあとに変えられていれば api が 409 を返す
     */
    putDates(
        calendarId: string,
        dates: PutCalendarDateDto[],
        expectedDates?: PutCalendarDateDto[],
    ): Observable<void> {
        return this.#calendarQuery
            .putDates(calendarId, dates, expectedDates)
            .pipe(tap(() => this.#invalidate()));
    }

    /**
     * そのダイヤの運用を一覧どおりに置き換える。読んだときの番号を渡せば、
     * 今の番号と違うとき api が 409 で断る
     */
    putOperations(
        calendarId: string,
        operationNumbers: string[],
        expectedOperationNumbers?: string[],
    ): Observable<void> {
        return this.#calendarQuery
            .putOperations(
                calendarId,
                operationNumbers,
                expectedOperationNumbers,
            )
            .pipe(tap(() => this.#invalidate()));
    }

    /** 対象外の印は公開ページのデータに響かないので、時刻表系のキャッシュは捨てない */
    updateDismissedTrips(
        calendarId: string,
        body: { add: string[]; remove: string[] },
    ): Observable<void> {
        return this.#calendarQuery.updateDismissedTrips(calendarId, body);
    }

    /** 臨時ダイヤ・改正・日付・運用の書き込みは、時刻表系の取得（列車・運用・有効なダイヤ）に響く */
    #invalidate(): void {
        this.#queryInvalidator.invalidate('timetable');
    }
}
