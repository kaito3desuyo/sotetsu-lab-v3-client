import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { QueryCache } from 'src/app/core/query-cache/query-cache';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { requireBody } from 'src/app/core/utils/require-body';
import { environment } from 'src/environments/environment';
import { ActiveCalendarDto } from '../../usecase/dtos/active-calendar.dto';
import { CalendarDetailsDto } from '../../usecase/dtos/calendar-details.dto';
import { CalendarDtoBuilder } from '../builders/calendar.dto.builder';
import { ActiveCalendarModel } from '../models/active-calendar.model';
import { CalendarModel } from '../models/calendar.model';

@Injectable({ providedIn: 'root' })
export class CalendarQuery {
    readonly #http = inject(HttpClient);

    readonly #v3ApiUrl = environment.apiUrl + '/v3/calendars';
    readonly #cache = new QueryCache();
    readonly #invalidator = inject(QueryInvalidator);

    constructor() {
        // 列車情報の書き込みで、臨時の有効期間などが変わりうるので捨てる
        this.#invalidator.invalidated$
            .pipe(takeUntilDestroyed())
            .subscribe((tag) => {
                if (tag === 'timetable') {
                    this.#cache.clear(['findManyActive']);
                }
            });
    }

    findMany(params?: {
        serviceName?: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto[]> {
        const { serviceName, forceReload } = params ?? {};

        return this.#cache
            .get({
                name: 'findMany',
                params: { serviceName },
                fetch: () => {
                    const httpParams = new HttpParams(
                        serviceName ? { fromObject: { serviceName } } : {},
                    );
                    return this.#http.get<CalendarModel[]>(this.#v3ApiUrl, {
                        params: httpParams,
                        observe: 'response',
                    });
                },
                forceReload,
            })
            .pipe(
                map((res) =>
                    CalendarDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    findOne(params: {
        calendarId: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto | null> {
        const { calendarId, forceReload } = params;

        return this.#cache
            .get({
                name: 'findOne',
                params: { calendarId },
                fetch: () =>
                    this.#http.get<CalendarModel>(
                        `${this.#v3ApiUrl}/${calendarId}`,
                        { observe: 'response' },
                    ),
                forceReload,
            })
            .pipe(
                map(
                    (res) =>
                        res.body && CalendarDtoBuilder.buildFromModel(res.body),
                ),
            );
    }

    findOneBySpecificDate(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto | null> {
        const { date, forceReload } = params;

        return this.#cache
            .get({
                name: 'findOneBySpecificDate',
                params: { date },
                fetch: () =>
                    this.#http.get<CalendarModel>(
                        `${this.#v3ApiUrl}/as/of/${date}`,
                        { observe: 'response' },
                    ),
                forceReload,
            })
            .pipe(
                map(
                    (res) =>
                        res.body && CalendarDtoBuilder.buildFromModel(res.body),
                ),
            );
    }

    /** その日に有効なカレンダー（定期・臨時・運休日つき）の一覧 */
    findManyActive(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<ActiveCalendarDto[]> {
        const { date, forceReload } = params;

        return this.#cache
            .get({
                name: 'findManyActive',
                params: { date },
                fetch: () =>
                    this.#http.get<ActiveCalendarModel[]>(
                        `${this.#v3ApiUrl}/active`,
                        {
                            params: new HttpParams({ fromObject: { date } }),
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    CalendarDtoBuilder.buildFromActiveModels(requireBody(res)),
                ),
            );
    }
}
