import { HttpContext } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable, tap } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { TripBlockCommand } from '../infrastructure/commands/trip-block.command';
import { TripBlockQuery } from '../infrastructure/queries/trip-block.query';
import { TripBlockFields } from './trip-block-fields';
import { AddTripToTripBlockDto } from './dtos/add-trip-to-trip-block.dto';
import { CreateTripBlockDto } from './dtos/create-trip-block.dto';
import { DeleteTripFromTripBlockDto } from './dtos/delete-trip-from-trip-block.dto';
import { ReplaceTripBlockDto } from './dtos/replace-trip-block.dto';
import {
    TripBlockDetailsDto,
    TripBlockWithTripsDto,
} from './dtos/trip-block-details.dto';
import {
    CopyToRevisionDto,
    RevisionComparisonDto,
} from './dtos/revision-comparison.dto';
import { TripSummaryDto } from './dtos/trip-summary.dto';

@Injectable({ providedIn: 'root' })
export class TripBlockService {
    readonly #tripBlockCommand = inject(TripBlockCommand);
    readonly #tripBlockQuery = inject(TripBlockQuery);

    readonly #queryInvalidator = inject(QueryInvalidator);

    findManyByFilter(params: {
        calendarId: string;
        tripDirection: number;
        fields?: TripBlockFields;
        includeSpecials?: boolean;
        forceReload?: boolean;
        context?: HttpContext;
    }): Observable<TripBlockWithTripsDto[]> {
        return this.#tripBlockQuery.findManyByFilter(params);
    }

    /**
     * 指定 calendarId の上下（tripDirection=0/1）バルクデータをまとめて取得する。
     * N1/N2/N3 が同一メソッドを呼べばキャッシュが効き、ページ間遷移で再取得しない。
     */
    findManyByCalendarId(params: {
        calendarId: string;
        fields?: TripBlockFields;
        includeSpecials?: boolean;
        forceReload?: boolean;
    }): Observable<Record<number, TripBlockWithTripsDto[]>> {
        return this.#tripBlockQuery.findManyByCalendarId(params);
    }

    /**
     * 指定した複数ダイヤの列車を上下まとめて取得する。空配列なら HTTP を呼ばず [] を返す。
     */
    findManyByCalendarIds(params: {
        calendarIds: string[];
        fields?: TripBlockFields;
        forceReload?: boolean;
    }): Observable<TripBlockDetailsDto[]> {
        return this.#tripBlockQuery.findManyByCalendarIds(params);
    }

    findOneById(params: {
        id: string;
        forceReload?: boolean;
    }): Observable<TripBlockWithTripsDto | null> {
        return this.#tripBlockQuery.findOneById(params);
    }

    findOneByIdFresh(
        tripBlockId: string,
    ): Observable<TripBlockWithTripsDto | null> {
        return this.#tripBlockQuery.findOneByIdFresh(tripBlockId);
    }

    findRevisionComparison(params: {
        calendarId: string;
        tripDirection: number;
    }): Observable<RevisionComparisonDto> {
        return this.#tripBlockQuery.findRevisionComparison(params);
    }

    findTripSummaries(params: {
        calendarId: string;
        /** 省くと上り・下りの両方 */
        tripDirection?: number;
        stationId?: string;
        forceReload?: boolean;
    }): Observable<TripSummaryDto[]> {
        return this.#tripBlockQuery.findTripSummaries(params);
    }

    findTripSummariesByTripBlockId(
        tripBlockId: string,
        opts?: { forceReload?: boolean },
    ): Observable<TripSummaryDto[]> {
        return this.#tripBlockQuery.findTripSummariesByTripBlockId(
            tripBlockId,
            opts,
        );
    }

    createMany(
        body: CreateTripBlockDto[],
    ): Observable<TripBlockDetailsDto[] | null> {
        return this.#tripBlockCommand
            .createMany(body)
            .pipe(tap(() => this.#queryInvalidator.invalidate('timetable')));
    }

    replaceOne(
        tripBlockId: string,
        body: ReplaceTripBlockDto,
    ): Observable<TripBlockDetailsDto | null> {
        return this.#tripBlockCommand
            .replaceOne(tripBlockId, body)
            .pipe(tap(() => this.#queryInvalidator.invalidate('timetable')));
    }

    addTripToTripBlock(
        tripBlockId: string,
        body: AddTripToTripBlockDto,
    ): Observable<TripBlockDetailsDto | null> {
        return this.#tripBlockCommand
            .addTripToTripBlock(tripBlockId, body)
            .pipe(tap(() => this.#queryInvalidator.invalidate('timetable')));
    }

    deleteTripFromTripBlock(
        tripBlockId: string,
        body: DeleteTripFromTripBlockDto,
    ): Observable<TripBlockDetailsDto | null> {
        return this.#tripBlockCommand
            .deleteTripFromTripBlock(tripBlockId, body)
            .pipe(tap(() => this.#queryInvalidator.invalidate('timetable')));
    }

    copyToRevision(
        tripBlockId: string,
        body: CopyToRevisionDto,
    ): Observable<void> {
        return this.#tripBlockCommand
            .copyToRevision(tripBlockId, body)
            .pipe(tap(() => this.#queryInvalidator.invalidate('timetable')));
    }
}
