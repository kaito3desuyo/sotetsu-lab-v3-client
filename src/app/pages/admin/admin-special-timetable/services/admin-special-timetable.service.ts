import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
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

    update(
        calendarId: string,
        body: UpdateSpecialCalendarDto,
    ): Observable<SpecialCalendarDetailsDto> {
        return this.#write(
            this.#calendarService.updateSpecial(calendarId, body),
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
