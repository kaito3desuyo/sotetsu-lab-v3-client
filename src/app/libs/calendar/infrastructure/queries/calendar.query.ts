import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { QueryCache } from 'src/app/core/query-cache/query-cache';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { requireBody } from 'src/app/core/utils/require-body';
import { environment } from 'src/environments/environment';
import { OperationDtoBuilder } from 'src/app/libs/operation/infrastructure/builders/operation.dto.builder';
import { OperationModel } from 'src/app/libs/operation/infrastructure/models/operation.model';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { ActiveCalendarDto } from '../../usecase/dtos/active-calendar.dto';
import { CalendarDetailsDto } from '../../usecase/dtos/calendar-details.dto';
import {
    CreateSpecialCalendarDto,
    SpecialCalendarDetailsDto,
    UpdateSpecialCalendarDto,
} from '../../usecase/dtos/special-calendar-details.dto';
import { HolidayDto, PutCalendarDateDto } from '../../usecase/dtos/holiday.dto';
import { RegularTimetableDto } from '../../usecase/dtos/regular-timetable.dto';
import {
    CreateRevisionDto,
    RevisionResultDto,
} from '../../usecase/dtos/revision.dto';
import { RegularTimetableDtoBuilder } from '../builders/regular-timetable.dto.builder';
import { HolidayModel } from '../models/holiday.model';
import { RegularTimetableModel } from '../models/regular-timetable.model';
import { RevisionResultModel } from '../models/revision-result.model';
import { CalendarDtoBuilder } from '../builders/calendar.dto.builder';
import { SpecialCalendarDtoBuilder } from '../builders/special-calendar.dto.builder';
import { ActiveCalendarModel } from '../models/active-calendar.model';
import { CalendarModel } from '../models/calendar.model';
import { SpecialCalendarModel } from '../models/special-calendar.model';

/** 列車情報・臨時ダイヤが書かれたら捨てる取得 */
const TIMETABLE_METHODS = [
    'findMany',
    'findOne',
    'findOneBySpecificDate',
    'findManyActive',
    'findManySpecial',
    'findOneSpecial',
] as const;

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
                    this.#cache.clear(TIMETABLE_METHODS);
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
                        cache: this.#invalidator.requestCache('timetable'),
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
                        {
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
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
                        {
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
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

    /** 臨時ダイヤの一覧。`parentCalendarId` を渡すと、その定期を親に持つ臨時だけ */
    findManySpecial(params?: {
        parentCalendarId?: string;
        forceReload?: boolean;
    }): Observable<SpecialCalendarDetailsDto[]> {
        const { parentCalendarId, forceReload } = params ?? {};

        return this.#cache
            .get({
                name: 'findManySpecial',
                params: { parentCalendarId },
                fetch: () =>
                    this.#http.get<SpecialCalendarModel[]>(this.#v3ApiUrl, {
                        params: new HttpParams({
                            fromObject: {
                                kind: 'special',
                                ...(parentCalendarId
                                    ? { parentCalendarId }
                                    : {}),
                            },
                        }),
                        observe: 'response',
                        cache: this.#invalidator.requestCache('timetable'),
                    }),
                forceReload,
            })
            .pipe(
                map((res) =>
                    SpecialCalendarDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    /** 臨時ダイヤ 1 件。臨時でないカレンダーでは、臨時の項目が付かない */
    findOneSpecial(params: {
        calendarId: string;
        forceReload?: boolean;
    }): Observable<SpecialCalendarDetailsDto | null> {
        const { calendarId, forceReload } = params;

        return this.#cache
            .get({
                name: 'findOneSpecial',
                params: { calendarId },
                fetch: () =>
                    this.#http.get<SpecialCalendarModel>(
                        `${this.#v3ApiUrl}/${calendarId}`,
                        {
                            observe: 'response',
                            cache: this.#invalidator.requestCache('timetable'),
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    // 臨時でないダイヤには臨時の項目が付かないので、臨時として返さない
                    res.body && res.body.kind === 'special'
                        ? SpecialCalendarDtoBuilder.buildFromModel(res.body)
                        : null,
                ),
            );
    }

    createSpecial(
        body: CreateSpecialCalendarDto,
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#http
            .post<SpecialCalendarModel>(this.#v3ApiUrl, body, {
                observe: 'response',
            })
            .pipe(
                map((res) =>
                    SpecialCalendarDtoBuilder.buildFromModel(requireBody(res)),
                ),
            );
    }

    updateSpecial(
        calendarId: string,
        body: UpdateSpecialCalendarDto,
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#http
            .patch<SpecialCalendarModel>(
                `${this.#v3ApiUrl}/${calendarId}`,
                body,
                { observe: 'response' },
            )
            .pipe(
                map((res) =>
                    SpecialCalendarDtoBuilder.buildFromModel(requireBody(res)),
                ),
            );
    }

    deleteSpecial(calendarId: string): Observable<void> {
        return this.#http.delete<void>(`${this.#v3ApiUrl}/${calendarId}`);
    }

    /** 置き換える列車を、渡した組に差し替える。空配列なら置き換えをすべて外す */
    setReplacedTrips(
        calendarId: string,
        tripIds: string[],
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#http
            .put<SpecialCalendarModel>(
                `${this.#v3ApiUrl}/${calendarId}/replaced-trips`,
                { tripIds },
                { observe: 'response' },
            )
            .pipe(
                map((res) =>
                    SpecialCalendarDtoBuilder.buildFromModel(requireBody(res)),
                ),
            );
    }

    addOperations(
        calendarId: string,
        operationNumbers: string[],
    ): Observable<OperationDetailsDto[]> {
        return this.#http
            .post<OperationModel[]>(
                `${this.#v3ApiUrl}/${calendarId}/operations`,
                { operationNumbers },
                { observe: 'response' },
            )
            .pipe(
                map((res) =>
                    OperationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    removeOperation(calendarId: string, operationId: string): Observable<void> {
        return this.#http.delete<void>(
            `${this.#v3ApiUrl}/${calendarId}/operations/${operationId}`,
        );
    }

    /** replace の臨時で、運用をまだ持たないときだけ使える */
    copyOperationsFromParent(
        calendarId: string,
    ): Observable<OperationDetailsDto[]> {
        return this.#http
            .post<OperationModel[]>(
                `${this.#v3ApiUrl}/${calendarId}/operations/copy-from-parent`,
                {},
                { observe: 'response' },
            )
            .pipe(
                map((res) =>
                    OperationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    /** 定期ダイヤの一覧（運用・列車の数つき）。管理の画面用なのでキャッシュしない */
    findManyRegular(): Observable<RegularTimetableDto[]> {
        return this.#http
            .get<RegularTimetableModel[]>(this.#v3ApiUrl, {
                params: new HttpParams({ fromObject: { kind: 'regular' } }),
                observe: 'response',
                cache: 'no-store',
            })
            .pipe(
                map((res) =>
                    RegularTimetableDtoBuilder.buildFromModels(
                        requireBody(res),
                    ),
                ),
            );
    }

    createRevision(body: CreateRevisionDto): Observable<RevisionResultDto> {
        return this.#http.post<RevisionResultModel>(
            `${this.#v3ApiUrl}/revisions`,
            body,
        );
    }

    moveRevision(startDate: string, to: string): Observable<RevisionResultDto> {
        return this.#http.patch<RevisionResultModel>(
            `${this.#v3ApiUrl}/revisions/${startDate}`,
            { startDate: to },
        );
    }

    cancelRevision(startDate: string): Observable<void> {
        return this.#http.delete<void>(
            `${this.#v3ApiUrl}/revisions/${startDate}`,
        );
    }

    /** 平日・土休日ダイヤの祝日を日ごとに突き合わせた一覧。管理の画面用なのでキャッシュしない */
    findHolidays(params: {
        from: string;
        to: string;
    }): Observable<HolidayDto[]> {
        const { from, to } = params;
        return this.#http
            .get<HolidayModel[]>(`${this.#v3ApiUrl}/holidays`, {
                params: new HttpParams({ fromObject: { from, to } }),
                observe: 'response',
                cache: 'no-store',
            })
            .pipe(map((res) => requireBody(res)));
    }

    putDates(
        calendarId: string,
        dates: PutCalendarDateDto[],
        expectedDates?: PutCalendarDateDto[],
    ): Observable<void> {
        return this.#http.put<void>(`${this.#v3ApiUrl}/${calendarId}/dates`, {
            dates,
            ...(expectedDates ? { expectedDates } : {}),
        });
    }

    putOperations(
        calendarId: string,
        operationNumbers: string[],
        expectedOperationNumbers?: string[],
    ): Observable<void> {
        return this.#http.put<void>(
            `${this.#v3ApiUrl}/${calendarId}/operations`,
            expectedOperationNumbers
                ? { operationNumbers, expectedOperationNumbers }
                : { operationNumbers },
        );
    }

    /** 前のダイヤの列車に、新しいダイヤで要らない印を付ける・外す。取り消しを DELETE にしないのは、本番の CloudFront が本文付きの DELETE を 403 にするため */
    updateDismissedTrips(
        calendarId: string,
        body: { add: string[]; remove: string[] },
    ): Observable<void> {
        return this.#http.patch<void>(
            `${this.#v3ApiUrl}/${calendarId}/dismissed-trips`,
            body,
        );
    }
}
