import { Injectable, inject } from '@angular/core';
import { Observable, concat, defer, forkJoin, of, throwError } from 'rxjs';
import {
    catchError,
    finalize,
    map,
    switchMap,
    tap,
    toArray,
} from 'rxjs/operators';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import {
    CreateSpecialCalendarDto,
    SpecialCalendarDetailsDto,
    UpdateSpecialCalendarDto,
} from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { AdminSpecialTimetableStore } from '../stores/admin-special-timetable.store';
import { OperatingDatesParent } from '../utils/expand-operating-dates.util';

export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 置き換える列車の一覧に使う項目 */
const REPLACED_TRIP_FIELDS = {
    trip: ['tripNumber', 'tripDirection', 'tripBlockId', 'tripClassId'],
    time: [
        'stationId',
        'stopSequence',
        'arrivalDays',
        'arrivalTime',
        'departureDays',
        'departureTime',
    ],
};

/** 臨時ダイヤの管理画面の取得と書き込み。 */
@Injectable()
export class AdminSpecialTimetableService {
    readonly #store = inject(AdminSpecialTimetableStore);
    readonly #notification = inject(NotificationService);
    readonly #calendarService = inject(CalendarService);
    readonly #calendarDateService = inject(CalendarDateService);
    readonly #operationService = inject(OperationService);
    readonly #tripBlockService = inject(TripBlockService);

    /** 臨時の一覧と、親にできる定期ダイヤを取る */
    fetch(forceReload = false): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        return forkJoin({
            specials: this.#calendarService.findManySpecial({ forceReload }),
            parents: this.#calendarService.findMany({ forceReload }),
        }).pipe(
            map(({ specials, parents }): FetchResult => {
                if (!this.#store.isLatestFetch(seq)) return 'stale';
                this.#store.setLoaded(specials, parents);
                return 'loaded';
            }),
            catchError((error: unknown) => {
                console.error(error);
                if (!this.#store.isLatestFetch(seq))
                    return of('stale' as const);
                this.#store.setLoadError();
                return of('failed' as const);
            }),
            finalize(() => this.#store.disableLoading()),
        );
    }

    #refreshSpecials(): Observable<void> {
        return this.#calendarService
            .findManySpecial({ forceReload: true })
            .pipe(
                tap((specials) => this.#store.setSpecials(specials)),
                map(() => undefined),
                catchError((error: unknown) => {
                    console.error(error);
                    this.#notification.open(
                        '一覧の更新に失敗しました。再読み込みしてください',
                        'OK',
                    );
                    return of(undefined);
                }),
            );
    }

    #write<T>(request: Observable<T>): Observable<T> {
        this.#store.setSaving(true);
        return request.pipe(
            switchMap((result) =>
                this.#refreshSpecials().pipe(map(() => result)),
            ),
            finalize(() => this.#store.setSaving(false)),
        );
    }

    create(
        body: CreateSpecialCalendarDto,
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#write(this.#calendarService.createSpecial(body));
    }

    /**
     * 編集の保存。運転日は日付の口で足し外しし、PATCH には運転日を入れない。
     * 順は 外す → PATCH → 足す。ただし全部の日を外すときは、
     * API が「運転日が 0 になる外し方」を 422 にするので 足す → PATCH → 外す にする。
     * 成功しても失敗しても、最後に一覧を読み直す（失敗は読み直しのあとに流す）。
     */
    update(
        calendarId: string,
        params: {
            body: UpdateSpecialCalendarDto | null;
            added: string[];
            removed: string[];
        },
    ): Observable<void> {
        const { body, added, removed } = params;
        const current =
            this.#store.specials().find((s) => s.calendarId === calendarId)
                ?.operatingDates ?? [];
        const removesAll =
            removed.length > 0 && current.every((d) => removed.includes(d));
        const remove$ = (): Observable<unknown> =>
            this.#calendarService.removeDates(calendarId, removed);
        const patch$ = (): Observable<unknown> =>
            this.#calendarService.updateSpecial(calendarId, body!);
        const add$ = (): Observable<unknown> =>
            this.#calendarService.addDates(
                calendarId,
                added.map((date) => ({ date })),
            );
        const steps: Observable<unknown>[] = [];
        const push = (
            enabled: boolean,
            step: () => Observable<unknown>,
        ): void => {
            if (enabled) steps.push(defer(step));
        };
        if (removesAll) {
            push(added.length > 0, add$);
            push(body !== null, patch$);
            push(removed.length > 0, remove$);
        } else {
            push(removed.length > 0, remove$);
            push(body !== null, patch$);
            push(added.length > 0, add$);
        }
        this.#store.setSaving(true);
        return concat(...steps).pipe(
            toArray(),
            map((): void => undefined),
            switchMap(() => this.#refreshSpecials()),
            catchError((error: unknown) =>
                this.#refreshSpecials().pipe(
                    switchMap(() => throwError(() => error)),
                ),
            ),
            finalize(() => this.#store.setSaving(false)),
        );
    }

    delete(calendarId: string): Observable<void> {
        return this.#write(this.#calendarService.deleteSpecial(calendarId));
    }

    setReplacedTrips(
        calendarId: string,
        tripIds: string[],
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#write(
            this.#calendarService.setReplacedTrips(calendarId, tripIds),
        );
    }

    findOneSpecial(
        calendarId: string,
    ): Observable<SpecialCalendarDetailsDto | null> {
        return this.#calendarService.findOneSpecial({
            calendarId,
            forceReload: true,
        });
    }

    /** 親の定期ダイヤの列車（上りか下り）。置き換え済みの列車も含む */
    fetchParentTrips(
        calendarId: string,
        tripDirection: number,
    ): Observable<TripWithTimesDto[]> {
        return this.#tripBlockService
            .findManyByFilter({
                calendarId,
                tripDirection,
                fields: REPLACED_TRIP_FIELDS,
            })
            .pipe(
                map((blocks) =>
                    blocks
                        .flatMap((block) => block.trips)
                        .filter((trip) => trip.tripDirection === tripDirection),
                ),
            );
    }

    fetchOperations(calendarId: string): Observable<OperationDetailsDto[]> {
        return this.#operationService.findManyByCalendarId({
            calendarId,
            forceReload: true,
        });
    }

    addOperations(
        calendarId: string,
        operationNumbers: string[],
    ): Observable<OperationDetailsDto[]> {
        return this.#calendarService.addOperations(
            calendarId,
            operationNumbers,
        );
    }

    removeOperation(calendarId: string, operationId: string): Observable<void> {
        return this.#calendarService.removeOperation(calendarId, operationId);
    }

    copyOperationsFromParent(
        calendarId: string,
    ): Observable<OperationDetailsDto[]> {
        return this.#calendarService.copyOperationsFromParent(calendarId);
    }

    /**
     * 一括入力のために、選んだ親ごとの運行日例外（from〜to の範囲）を取って、展開に渡す形にする。
     * 親の期間の外は取らない。
     */
    fetchOperatingDatesParents(params: {
        parents: readonly CalendarDetailsDto[];
        from: string;
        to: string;
    }): Observable<OperatingDatesParent[]> {
        const { parents, from, to } = params;
        if (parents.length === 0) return of([]);
        return forkJoin(
            parents.map((parent) => {
                const start = parent.startDate > from ? parent.startDate : from;
                const end =
                    parent.endDate && parent.endDate < to ? parent.endDate : to;
                const dates$ =
                    start > end
                        ? of([])
                        : this.#calendarDateService.findMany({
                              from: start,
                              to: end,
                              calendarId: parent.calendarId,
                          });
                return dates$.pipe(
                    map((rows): OperatingDatesParent => ({
                        startDate: parent.startDate,
                        endDate: parent.endDate ?? null,
                        isHoliday: !!parent.sunday || !!parent.saturday,
                        weekdays: [
                            parent.sunday,
                            parent.monday,
                            parent.tuesday,
                            parent.wednesday,
                            parent.thursday,
                            parent.friday,
                            parent.saturday,
                        ],
                        addedDates: rows
                            .filter((r) => r.exceptionType === 1 && r.date)
                            .map((r) => r.date as string),
                        removedDates: rows
                            .filter((r) => r.exceptionType === 2 && r.date)
                            .map((r) => r.date as string),
                    })),
                );
            }),
        );
    }
}
