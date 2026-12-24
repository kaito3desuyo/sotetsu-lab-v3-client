import { HttpContext } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { OperationQuery } from '../infrastructure/queries/operation.query';
import { NextSegmentCandidateDto } from './dtos/next-segment-candidate.dto';
import { OperationCurrentPositionDto } from './dtos/operation-current-position.dto';
import { OperationDetailsDto } from './dtos/operation-details.dto';
import { OperationItineraryLinkDto } from './dtos/operation-itinerary-link.dto';
import { OperationTripsDto } from './dtos/operation-trips.dto';

@Injectable({ providedIn: 'root' })
export class OperationService {
    readonly #operationQuery = inject(OperationQuery);

    findManyByCalendarId(params: {
        calendarId: string | undefined;
        asSpecial?: string;
        forceReload?: boolean;
    }): Observable<OperationDetailsDto[]> {
        return this.#operationQuery.findManyByCalendarId(params);
    }

    /** そのダイヤの運用（キャッシュなし）。書き込みの前に今の一覧を読むのに使う */
    findManyByCalendarIdFresh(
        calendarId: string,
    ): Observable<OperationDetailsDto[]> {
        return this.#operationQuery.findManyByCalendarIdFresh(calendarId);
    }

    findManyActive(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<OperationDetailsDto[]> {
        return this.#operationQuery.findManyActive(params);
    }

    findManyBySpecificPeriod(params: {
        from: string;
        to: string;
        forceReload?: boolean;
    }): Observable<OperationDetailsDto[]> {
        return this.#operationQuery.findManyBySpecificPeriod(params);
    }

    findOneWithCurrentPosition(params: {
        operationId: string;
        searchTime?: string;
        forceReload?: boolean;
    }): Observable<OperationCurrentPositionDto | null> {
        return this.#operationQuery.findOneWithCurrentPosition(params);
    }

    findManyWithCurrentPosition(params: {
        operationIds: string[];
        forceReload?: boolean;
    }): Observable<OperationCurrentPositionDto[]> {
        return this.#operationQuery.findManyWithCurrentPosition(params);
    }

    findManyWithTrips(params: {
        calendarId: string;
        asSpecial?: string;
        forceReload?: boolean;
        context?: HttpContext;
    }): Observable<OperationTripsDto[]> {
        return this.#operationQuery.findManyWithTrips(params);
    }

    findOneWithTrips(
        params: {
            operationId: string;
            forceReload?: boolean;
        } & (
            | { asSpecial?: string; date?: never }
            /** その日の臨時の決まりで列車を選ばせる（'YYYY-MM-DD'・運行日） */
            | { date?: string; asSpecial?: never }
        ),
    ): Observable<OperationTripsDto | null> {
        return this.#operationQuery.findOneWithTrips(params);
    }

    findManyNextSegmentCandidates(params: {
        calendarId: string;
        stationId: string;
        afterSeconds: number;
        asSpecial?: string;
        forceReload?: boolean;
    }): Observable<NextSegmentCandidateDto[]> {
        return this.#operationQuery.findManyNextSegmentCandidates(params);
    }

    findManyItineraryLinks(
        params: (
            { calendarId: string; asSpecial?: string } | { date: string }
        ) & {
            forceReload?: boolean;
        },
    ): Observable<OperationItineraryLinkDto[]> {
        return this.#operationQuery.findManyItineraryLinks(params);
    }
}
