import { HttpClient, HttpContext, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable, forkJoin, of } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { QueryCache } from 'src/app/core/query-cache/query-cache';
import { requireBody } from 'src/app/core/utils/require-body';
import { environment } from 'src/environments/environment';
import {
    TripBlockDetailsDto,
    TripBlockWithTripsDto,
} from '../../usecase/dtos/trip-block-details.dto';
import { TripBlockFields } from '../../usecase/trip-block-fields';
import { TripBlockDtoBuilder } from '../builders/trip-block.dto.builder';
import { RevisionComparisonDto } from '../../usecase/dtos/revision-comparison.dto';
import { TripSummaryDto } from '../../usecase/dtos/trip-summary.dto';
import { RevisionComparisonModel } from '../models/revision-comparison.model';
import { TripBlockModel } from '../models/trip-block.model';
import { TripSummaryModel } from '../models/trip-summary.model';

@Injectable({ providedIn: 'root' })
export class TripBlockQuery {
    readonly #http = inject(HttpClient);

    readonly #v3ApiUrl = environment.apiUrl + '/v3/trip-blocks';
    readonly #cache = new QueryCache();
    readonly #invalidator = inject(QueryInvalidator);

    constructor() {
        // 列車情報が書かれたら全部捨てる（どのダイヤ・どの列車が変わったかは追わない）
        this.#invalidator.invalidated$
            .pipe(
                filter((tag) => tag === 'timetable'),
                takeUntilDestroyed(),
            )
            .subscribe(() => this.#cache.clear());
    }

    findManyByFilter(params: {
        calendarId: string;
        tripDirection: number;
        fields?: TripBlockFields;
        /** 臨時ダイヤの列車も束ねる（運休日つきの列車は、指定しなくても束ねる） */
        includeSpecials?: boolean;
        forceReload?: boolean;
        /** HTTP 要求に渡す文脈。キャッシュの鍵には入れない（応答の中身は変わらない） */
        context?: HttpContext;
    }): Observable<TripBlockWithTripsDto[]> {
        const {
            calendarId,
            tripDirection,
            fields,
            includeSpecials,
            forceReload,
            context,
        } = params;

        return this.#cache
            .get({
                name: 'findManyByFilter',
                params: { calendarId, tripDirection, fields, includeSpecials },
                fetch: () => {
                    const httpParams = new HttpParams({
                        fromObject: {
                            calendarId,
                            tripDirection: String(tripDirection),
                            ...(includeSpecials
                                ? { includeSpecials: 'true' }
                                : {}),
                            ...Object.fromEntries(
                                Object.entries(fields ?? {}).map(
                                    ([resource, names]) => [
                                        `fields[${resource}]`,
                                        names.join(','),
                                    ],
                                ),
                            ),
                        },
                    });
                    return this.#http.get<TripBlockModel[]>(this.#v3ApiUrl, {
                        params: httpParams,
                        observe: 'response',
                        cache: this.#invalidator.requestCache('timetable'),
                        context,
                    });
                },
                forceReload,
            })
            .pipe(
                map((res) =>
                    requireBody(res).map(
                        (o) =>
                            TripBlockDtoBuilder.buildFromModel(
                                o,
                            ) as TripBlockWithTripsDto,
                    ),
                ),
            );
    }

    /**
     * 指定 calendarId の上下（tripDirection=0/1）バルクデータをまとめて取得する。
     * N1(ダイヤグラム)/N2(列車位置情報)/N3(ダッシュボード) が同じキーで呼べば
     * ページ遷移をまたいでも再取得しない（findManyByFilter のキャッシュに加え、
     * forkJoin した結果自体もキャッシュする）。
     */
    findManyByCalendarId(params: {
        calendarId: string;
        fields?: TripBlockFields;
        includeSpecials?: boolean;
        forceReload?: boolean;
    }): Observable<Record<number, TripBlockWithTripsDto[]>> {
        const { calendarId, fields, includeSpecials, forceReload } = params;

        return this.#cache.get({
            name: 'findManyByCalendarId',
            params: { calendarId, fields, includeSpecials },
            fetch: () =>
                forkJoin({
                    0: this.findManyByFilter({
                        calendarId,
                        tripDirection: 0,
                        fields,
                        includeSpecials,
                        forceReload,
                    }),
                    1: this.findManyByFilter({
                        calendarId,
                        tripDirection: 1,
                        fields,
                        includeSpecials,
                        forceReload,
                    }),
                }),
            forceReload,
        });
    }

    /**
     * 指定した複数ダイヤ（calendarId の組）の列車を、上下（tripDirection=0/1）まとめて取得する。
     * 渡したダイヤだけを返す（子のダイヤは含めない）。空なら HTTP を呼ばず [] を返す。
     * 鍵は id を昇順に並べるので、順番が違っても同じキャッシュに当たる。
     */
    findManyByCalendarIds(params: {
        calendarIds: string[];
        fields?: TripBlockFields;
        forceReload?: boolean;
    }): Observable<TripBlockDetailsDto[]> {
        const { fields, forceReload } = params;
        const calendarIds = [...new Set(params.calendarIds)].sort();
        if (calendarIds.length === 0) {
            return of([]);
        }

        return this.#cache
            .get({
                name: 'findManyByCalendarIds',
                params: { calendarIds, fields },
                fetch: () =>
                    forkJoin([
                        this.#fetchByCalendarIds(calendarIds, 0, fields),
                        this.#fetchByCalendarIds(calendarIds, 1, fields),
                    ]),
                forceReload,
            })
            .pipe(map(([down, up]) => [...down, ...up]));
    }

    #fetchByCalendarIds(
        calendarIds: string[],
        tripDirection: number,
        fields?: TripBlockFields,
    ): Observable<TripBlockDetailsDto[]> {
        const httpParams = new HttpParams({
            fromObject: {
                calendarIds: calendarIds.join(','),
                tripDirection: String(tripDirection),
                ...Object.fromEntries(
                    Object.entries(fields ?? {}).map(([resource, names]) => [
                        `fields[${resource}]`,
                        names.join(','),
                    ]),
                ),
            },
        });
        return this.#http
            .get<TripBlockModel[]>(this.#v3ApiUrl, {
                params: httpParams,
                observe: 'response',
                cache: this.#invalidator.requestCache('timetable'),
            })
            .pipe(
                map((res) =>
                    requireBody(res).map((o) =>
                        TripBlockDtoBuilder.buildFromModel(o),
                    ),
                ),
            );
    }

    findOneById(params: {
        id: string;
        forceReload?: boolean;
    }): Observable<TripBlockWithTripsDto | null> {
        const { id, forceReload } = params;

        return this.#cache
            .get({
                name: 'findOneById',
                params: { id },
                fetch: () =>
                    this.#http.get<TripBlockModel>(`${this.#v3ApiUrl}/${id}`, {
                        observe: 'response',
                        cache: this.#invalidator.requestCache('timetable'),
                    }),
                forceReload,
            })
            .pipe(
                map(
                    (res) =>
                        res.body &&
                        (TripBlockDtoBuilder.buildFromModel(
                            res.body,
                        ) as TripBlockWithTripsDto),
                ),
            );
    }

    /**
     * 運行ブロック 1 件を、書き込みの直前に読み直す。コピー元の中身を確かめる用なので、
     * ブラウザ・Service Worker・画面内のどのキャッシュも使わない
     */
    findOneByIdFresh(
        tripBlockId: string,
    ): Observable<TripBlockWithTripsDto | null> {
        return this.#http
            .get<TripBlockModel>(`${this.#v3ApiUrl}/${tripBlockId}`, {
                observe: 'response',
                // 'reload' なら NgswBypassInterceptor が ngsw-bypass を付け、Service Worker も通らない
                cache: 'reload',
            })
            .pipe(
                map(
                    (res) =>
                        res.body &&
                        (TripBlockDtoBuilder.buildFromModel(
                            res.body,
                        ) as TripBlockWithTripsDto),
                ),
            );
    }

    /**
     * 前のダイヤの列車と、新しいダイヤの列車の突き合わせ。API は no-store を返し、
     * 入力した直後の一覧が古いと残りが分からなくなるので、画面内のキャッシュにも通さない
     * （管理の画面用の findManyRegular・findHolidays と同じ）
     */
    findRevisionComparison(params: {
        calendarId: string;
        tripDirection: number;
    }): Observable<RevisionComparisonDto> {
        const { calendarId, tripDirection } = params;
        return this.#http
            .get<RevisionComparisonModel>(
                `${this.#v3ApiUrl}/revision-comparison`,
                {
                    params: new HttpParams({
                        fromObject: {
                            calendarId,
                            tripDirection: String(tripDirection),
                        },
                    }),
                    observe: 'response',
                    cache: 'no-store',
                },
            )
            .pipe(map((res) => requireBody(res)));
    }

    /** 指定ダイヤ・方向の列車の、始発と終着だけの一覧。tripDirection を省くと上り・下りの両方が返る */
    findTripSummaries(params: {
        calendarId: string;
        tripDirection?: number;
        /** 指定すると、その駅の停車日・時刻（stationDays・stationTime）が付く */
        stationId?: string;
        forceReload?: boolean;
    }): Observable<TripSummaryDto[]> {
        const { calendarId, tripDirection, stationId, forceReload } = params;

        return this.#cache
            .get({
                name: 'findTripSummaries',
                params: { calendarId, tripDirection, stationId },
                fetch: () =>
                    this.#http.get<TripSummaryModel[]>(
                        `${this.#v3ApiUrl}/trip-summaries`,
                        {
                            params: new HttpParams({
                                fromObject: {
                                    calendarId,
                                    ...(tripDirection !== undefined
                                        ? {
                                              tripDirection:
                                                  String(tripDirection),
                                          }
                                        : {}),
                                    ...(stationId ? { stationId } : {}),
                                },
                            }),
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(map((res) => requireBody(res)));
    }

    /** 指定した運行ブロックの列車の、始発と終着だけの一覧 */
    findTripSummariesByTripBlockId(
        tripBlockId: string,
        opts?: { forceReload?: boolean },
    ): Observable<TripSummaryDto[]> {
        return this.#cache
            .get({
                name: 'findTripSummariesByTripBlockId',
                params: { tripBlockId },
                fetch: () =>
                    this.#http.get<TripSummaryModel[]>(
                        `${this.#v3ApiUrl}/${tripBlockId}/trip-summaries`,
                        {
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload: opts?.forceReload,
            })
            .pipe(map((res) => requireBody(res)));
    }
}
