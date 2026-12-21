import { HttpClient, HttpParams } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { QueryCache } from 'src/app/core/query-cache/query-cache';
import { requireBody } from 'src/app/core/utils/require-body';
import { environment } from 'src/environments/environment';
import { CalendarDateDetailsDto } from '../../usecase/dtos/calendar-date-details.dto';
import { CalendarDateDtoBuilder } from '../builders/calendar-date.dto.builder';
import { CalendarDateModel } from '../models/calendar-date.model';

@Injectable({ providedIn: 'root' })
export class CalendarDateQuery {
    readonly #http = inject(HttpClient);
    readonly #v3ApiUrl = environment.apiUrl + '/v3/calendar-dates';
    readonly #cache = new QueryCache();

    /** 期間（from〜to、YYYY-MM-DD・両端含む）の運行日例外を取得する。 */
    findMany(params: {
        from: string;
        to: string;
        calendarId?: string;
        forceReload?: boolean;
    }): Observable<CalendarDateDetailsDto[]> {
        const { from, to, calendarId, forceReload } = params;

        return this.#cache
            .get({
                name: 'findMany',
                params: { from, to, calendarId },
                fetch: () => {
                    const httpParams = new HttpParams({
                        fromObject: {
                            from,
                            to,
                            ...(calendarId ? { calendarId } : {}),
                        },
                    });
                    return this.#http.get<CalendarDateModel[]>(this.#v3ApiUrl, {
                        params: httpParams,
                        observe: 'response',
                    });
                },
                forceReload,
            })
            .pipe(
                map((res) =>
                    requireBody(res).map((o) =>
                        CalendarDateDtoBuilder.buildFromModel(o),
                    ),
                ),
            );
    }

    /**
     * そのダイヤの日付を、期間を区切らず全部取得する。PUT の前に今の一覧を読むための取得なので、
     * ブラウザ・Service Worker・画面内のどのキャッシュも使わない。
     */
    findAllByCalendarId(
        calendarId: string,
    ): Observable<CalendarDateDetailsDto[]> {
        return this.#http
            .get<CalendarDateModel[]>(this.#v3ApiUrl, {
                params: new HttpParams({ fromObject: { calendarId } }),
                observe: 'response',
                // 'reload' なら NgswBypassInterceptor が ngsw-bypass を付け、Service Worker も通らない
                cache: 'reload',
            })
            .pipe(
                map((res) =>
                    requireBody(res).map((o) =>
                        CalendarDateDtoBuilder.buildFromModel(o),
                    ),
                ),
            );
    }
}
