import {
    HttpClient,
    HttpContext,
    HttpParams,
    HttpResponse,
} from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isUndefined, omitBy } from 'es-toolkit';
import { Observable, of, throwError } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { FetchError } from 'src/app/core/classes/custom-error';
import { QueryCache } from 'src/app/core/query-cache/query-cache';
import { requireBody } from 'src/app/core/utils/require-body';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { TripOperationListDtoBuilder } from 'src/app/libs/trip/infrastructure/builders/trip-operation-list.dto.builder';
import { toFieldsParams } from 'src/app/core/utils/to-fields-params';
import { TripOperationListWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';
import { environment } from 'src/environments/environment';
import {
    OPERATION_TABLE_FIELDS,
    OPERATION_TABLE_INCLUDE,
} from '../../usecase/operation-trips-fields';
import { OperationCurrentPositionDto } from '../../usecase/dtos/operation-current-position.dto';
import { OperationDetailsDto } from '../../usecase/dtos/operation-details.dto';
import { NextSegmentCandidateDto } from '../../usecase/dtos/next-segment-candidate.dto';
import { OperationItineraryLinkDto } from '../../usecase/dtos/operation-itinerary-link.dto';
import { OperationTripsDto } from '../../usecase/dtos/operation-trips.dto';
import { OperationDtoBuilder } from '../builders/operation.dto.builder';
import { OperationCurrentPositionDtoBuilder } from '../builders/operation-current-position.dto.builder';
import { OperationCurrentPositionModel } from '../models/operation-current-position.model';
import { OperationTripsModel } from '../models/operation-trips.model';
import { OperationModel } from '../models/operation.model';

/**
 * api が date 付きの取得で、運用のダイヤがその日に走らないときに返す 422 の reason。
 * reason を返さない古い api（v4.22.1 まで）のために message でも見分ける
 */
const OPERATION_NOT_ON_DATE_REASON = 'operation_not_on_date';
const OPERATION_NOT_ON_DATE_MESSAGE = '運用がその日の運用ではありません';

const isOperationNotOnDate = (body: unknown): boolean => {
    const { reason, message } = (body ?? {}) as {
        reason?: unknown;
        message?: unknown;
    };
    return (
        reason === OPERATION_NOT_ON_DATE_REASON ||
        message === OPERATION_NOT_ON_DATE_MESSAGE
    );
};

/** 列車情報が書かれたら捨てる取得（時刻表系。cache: 'reload' の対象） */
const TIMETABLE_METHODS = [
    'findManyByCalendarId',
    'findManyActive',
    'findManyWithTrips',
    'findOneWithTrips',
    'findManyBySpecificPeriod',
    'findManyNextSegmentCandidates',
    'findManyItineraryLinks',
] as const;

/** 目撃が書かれたら捨てる取得（cache は目撃の窓で決める） */
const SIGHTING_METHODS = [
    'findOneWithCurrentPosition',
    'findManyWithCurrentPosition',
] as const;

/** asSpecial が undefined のときは HTTP のクエリに入れない */
const asSpecialParams = (
    asSpecial: string | undefined,
): Record<string, string> => (asSpecial === undefined ? {} : { asSpecial });

@Injectable({ providedIn: 'root' })
export class OperationQuery {
    readonly #http = inject(HttpClient);

    readonly #v3ApiUrl = environment.apiUrl + '/v3/operations';
    readonly #cache = new QueryCache();
    readonly #invalidator = inject(QueryInvalidator);

    constructor() {
        this.#invalidator.invalidated$
            .pipe(takeUntilDestroyed())
            .subscribe((tag) => {
                if (tag === 'timetable') {
                    this.#cache.clear(TIMETABLE_METHODS);
                } else if (tag === 'sighting') {
                    this.#cache.clear(SIGHTING_METHODS);
                }
            });
    }

    findManyByCalendarId(params: {
        calendarId: string | undefined;
        /** 臨時ダイヤ S の日として取る（運用なしのときは親ダイヤの運用を S の列車で読む） */
        asSpecial?: string;
        forceReload?: boolean;
    }): Observable<OperationDetailsDto[]> {
        const { calendarId, asSpecial, forceReload } = params;

        // calendarId 未指定では /v3/operations/calendar/null を叩かず空配列を返す。
        if (!calendarId) {
            return of([]);
        }

        return this.#cache
            .get({
                name: 'findManyByCalendarId',
                params: omitBy({ calendarId, asSpecial }, isUndefined),
                fetch: () =>
                    this.#http.get<OperationModel[]>(
                        `${this.#v3ApiUrl}/calendar/${calendarId}`,
                        {
                            params: asSpecialParams(asSpecial),
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    OperationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    /**
     * そのダイヤの運用を、書き込みの直前に読み直す。API の置き換え（PUT）の元にする一覧なので、
     * ブラウザ・Service Worker・画面内のどのキャッシュも使わない
     */
    findManyByCalendarIdFresh(
        calendarId: string,
    ): Observable<OperationDetailsDto[]> {
        return this.#http
            .get<OperationModel[]>(`${this.#v3ApiUrl}/calendar/${calendarId}`, {
                observe: 'response',
                // 'reload' なら NgswBypassInterceptor が ngsw-bypass を付け、Service Worker も通らない
                cache: 'reload',
            })
            .pipe(
                map((res) =>
                    OperationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    /** その日に有効なダイヤ（臨時ダイヤを含む）の運用 */
    findManyActive(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<OperationDetailsDto[]> {
        const { date, forceReload } = params;

        return this.#cache
            .get({
                name: 'findManyActive',
                params: { date },
                fetch: () =>
                    this.#http.get<OperationModel[]>(
                        `${this.#v3ApiUrl}/active`,
                        {
                            params: { date },
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    OperationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    findManyBySpecificPeriod(params: {
        from: string;
        to: string;
        forceReload?: boolean;
    }): Observable<OperationDetailsDto[]> {
        const { from, to, forceReload } = params;

        return this.#cache
            .get({
                name: 'findManyBySpecificPeriod',
                params: { from, to },
                fetch: () =>
                    this.#http.get<OperationModel[]>(
                        `${this.#v3ApiUrl}/from/${from}/to/${to}`,
                        {
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    OperationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    findOneWithCurrentPosition(params: {
        operationId: string;
        searchTime?: string;
        forceReload?: boolean;
    }): Observable<OperationCurrentPositionDto | null> {
        const { operationId, searchTime, forceReload } = params;

        return this.#cache
            .get({
                name: 'findOneWithCurrentPosition',
                params: { operationId, searchTime },
                fetch: () => {
                    const httpParams = new HttpParams({
                        fromObject: omitBy(
                            { searchTime },
                            (v) => v === undefined,
                        ),
                    });
                    return this.#http.get<OperationCurrentPositionModel>(
                        `${this.#v3ApiUrl}/${operationId}/current-position`,
                        {
                            params: httpParams,
                            observe: 'response',
                            cache: this.#invalidator.requestCache('sighting'),
                        },
                    );
                },
                forceReload,
            })
            .pipe(
                map(
                    (res) =>
                        res.body &&
                        OperationCurrentPositionDtoBuilder.buildFromModel(
                            res.body,
                        ),
                ),
            );
    }

    /** 複数の運用の現在位置を 1 回で取る（運用ごとの findOneWithCurrentPosition を束ねたもの）。 */
    findManyWithCurrentPosition(params: {
        operationIds: string[];
        forceReload?: boolean;
    }): Observable<OperationCurrentPositionDto[]> {
        const { operationIds, forceReload } = params;

        return this.#cache
            .get({
                name: 'findManyWithCurrentPosition',
                params: { operationIds },
                fetch: () =>
                    this.#http.get<OperationCurrentPositionModel[]>(
                        `${this.#v3ApiUrl}/current-positions`,
                        {
                            params: { operationIds: operationIds.join(',') },
                            observe: 'response',
                            cache: this.#invalidator.requestCache('sighting'),
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    (res.body ?? []).map((model) =>
                        OperationCurrentPositionDtoBuilder.buildFromModel(
                            model,
                        ),
                    ),
                ),
            );
    }

    /**
     * ダイヤ内の全運用を列車つきで 1 回で取る（運用ごとの findOneWithTrips を束ねたもの）。
     * 運用表が読む項目だけを返させる（種別・ダイヤは結合しない。種別は別に取った一覧から引く）。
     */
    findManyWithTrips(params: {
        calendarId: string;
        asSpecial?: string;
        forceReload?: boolean;
        /** HTTP 要求に渡す文脈。キャッシュの鍵には入れない（応答の中身は変わらない） */
        context?: HttpContext;
    }): Observable<OperationTripsDto[]> {
        const { calendarId, asSpecial, forceReload, context } = params;

        return this.#cache
            .get({
                name: 'findManyWithTrips',
                params: omitBy({ calendarId, asSpecial }, isUndefined),
                fetch: () =>
                    this.#http.get<OperationTripsModel[]>(
                        `${this.#v3ApiUrl}/calendar/${calendarId}/trips`,
                        {
                            params: new HttpParams({
                                fromObject: {
                                    ...asSpecialParams(asSpecial),
                                    include: OPERATION_TABLE_INCLUDE,
                                    ...toFieldsParams(OPERATION_TABLE_FIELDS),
                                },
                            }),
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                            context,
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    requireBody(res).map((operationTrips) => ({
                        operation: OperationDtoBuilder.buildFromModel(
                            operationTrips.operation,
                        ),
                        // include で trip・startTime・endTime を付けて取るので必ず入っている
                        trips: operationTrips.trips.map(
                            (o) =>
                                TripOperationListDtoBuilder.buildFromModel(
                                    o,
                                ) as TripOperationListWithTimesDto,
                        ),
                    })),
                ),
            );
    }

    /**
     * api は無い ID に 404 でなく 200 と空の本文を返すので、そのときは null。
     * date を付けたとき、運用のダイヤがその日に走らないと api は 422（reason が operation_not_on_date）を返す。
     * それだけを「その日の列車が無い」として null にする
     * （date の形の誤りや asSpecial との併用などほかの 422 や、date の無い取得の失敗はエラーのまま）
     */
    findOneWithTrips(
        params: {
            operationId: string;
            forceReload?: boolean;
        } & (
            | { asSpecial?: string; date?: never }
            | { date?: string; asSpecial?: never }
        ),
    ): Observable<OperationTripsDto | null> {
        const { operationId, asSpecial, date, forceReload } = params;

        return this.#cache
            .get({
                name: 'findOneWithTrips',
                params: omitBy({ operationId, asSpecial, date }, isUndefined),
                fetch: () =>
                    this.#http
                        .get<OperationTripsModel>(
                            `${this.#v3ApiUrl}/${operationId}/trips`,
                            {
                                params: {
                                    ...asSpecialParams(asSpecial),
                                    ...(date === undefined ? {} : { date }),
                                },
                                observe: 'response',
                                cache: this.#invalidator.requestCache(
                                    'timetable',
                                ),
                            },
                        )
                        .pipe(
                            catchError((error: unknown) =>
                                date !== undefined &&
                                error instanceof FetchError &&
                                error.statusCode === 422 &&
                                isOperationNotOnDate(error.body)
                                    ? of(
                                          new HttpResponse<OperationTripsModel>(
                                              {
                                                  body: null,
                                              },
                                          ),
                                      )
                                    : throwError(() => error),
                            ),
                        ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    res.body
                        ? {
                              operation: OperationDtoBuilder.buildFromModel(
                                  res.body.operation,
                              ),
                              // 取得の仕方は一覧と同じで、trip・startTime・endTime が必ず入っている
                              trips: res.body.trips.map(
                                  (o) =>
                                      TripOperationListDtoBuilder.buildFromModel(
                                          o,
                                      ) as TripOperationListWithTimesDto,
                              ),
                          }
                        : null,
                ),
            );
    }

    /** 車両が運番を離れるとき、駅・時刻のあとに入れる運用区間の候補（最大 20 件） */
    findManyNextSegmentCandidates(params: {
        calendarId: string;
        stationId: string;
        afterSeconds: number;
        /** 臨時ダイヤ S の日として探す。無ければ定期の日の候補だけ */
        asSpecial?: string;
        forceReload?: boolean;
    }): Observable<NextSegmentCandidateDto[]> {
        const { calendarId, stationId, afterSeconds, asSpecial, forceReload } =
            params;

        return this.#cache
            .get({
                name: 'findManyNextSegmentCandidates',
                params: {
                    calendarId,
                    stationId,
                    afterSeconds,
                    ...asSpecialParams(asSpecial),
                },
                fetch: () =>
                    this.#http.get<NextSegmentCandidateDto[]>(
                        `${this.#v3ApiUrl}/next-operation-candidates`,
                        {
                            params: {
                                calendarId,
                                stationId,
                                afterSeconds: String(afterSeconds),
                                ...asSpecialParams(asSpecial),
                            },
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(map((res) => res.body ?? []));
    }

    /** ダイヤ内の運用ごとの、車両の前後の運用（運番が変わるつながりだけ）。calendarId か date のどちらか一方で取る */
    findManyItineraryLinks(
        params: (
            { calendarId: string; asSpecial?: string } | { date: string }
        ) & {
            forceReload?: boolean;
        },
    ): Observable<OperationItineraryLinkDto[]> {
        const { forceReload } = params;
        const key: Record<string, string> =
            'calendarId' in params
                ? (omitBy(
                      {
                          calendarId: params.calendarId,
                          asSpecial: params.asSpecial,
                      },
                      isUndefined,
                  ) as Record<string, string>)
                : { date: params.date };

        return this.#cache
            .get({
                name: 'findManyItineraryLinks',
                params: key,
                fetch: () =>
                    this.#http.get<OperationItineraryLinkDto[]>(
                        `${this.#v3ApiUrl}/itinerary-links`,
                        {
                            params: key,
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(map((res) => res.body ?? []));
    }
}
