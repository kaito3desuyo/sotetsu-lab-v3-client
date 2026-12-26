import { inject, Injectable } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
import { jstMidnightOf } from 'src/app/core/utils/railway-day';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { FormationService } from 'src/app/libs/formation/usecase/formation.service';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TRIP_BLOCK_TIMELINE_FIELDS } from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { TripBlockDetailsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import {
    OperationViewKind,
    TimetableOperationStore,
} from '../stores/timetable-operation.store';

/** その運用の、無効でない今日の目撃（引き継ぎを除く）があるか */
function hasOwnSighting(
    sightings: OperationSightingDetailsDto[],
    operationId: string,
): boolean {
    return sightings.some(
        (s) =>
            s.operationId === operationId &&
            !s.invalidation &&
            !s.sightedAsOperation &&
            !s.carriedFromSightingId,
    );
}

@Injectable()
export class TimetableOperationService {
    readonly #calendarService = inject(CalendarService);
    readonly #formationService = inject(FormationService);
    readonly #operationService = inject(OperationService);
    readonly #operationSightingService = inject(OperationSightingService);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #store = inject(TimetableOperationStore);

    /**
     * 運用の 1 日分（日付の形）か、そのダイヤでの並び（ダイヤの形）を取ってストアへ入れる。
     * ダイヤや運用が無くてもエラーにせず、noCalendar / notFound で表す。取得の失敗は loadError
     */
    fetch(params: {
        operationNumber: string;
        date: string | null;
        calendarId: string | null;
        /** ダイヤの形で選んだ臨時ダイヤ。日付の形では使わない */
        specialId?: string | null;
        viewKind: OperationViewKind;
        forceReload?: boolean;
    }): Observable<void> {
        const { operationNumber, date, calendarId, viewKind, forceReload } =
            params;
        const seq = this.#store.nextFetchSeq();
        const specialId =
            viewKind !== 'calendar' && date ? null : (params.specialId ?? null);
        const latest = (): boolean => this.#store.isLatestFetch(seq);
        this.#store.start({
            operationNumber,
            date: viewKind === 'calendar' ? null : date,
            specialId,
            viewKind,
        });
        this.#store.enableLoading();
        let failed = false;
        const fail = <T>(fallback: T): Observable<T> => {
            failed = true;
            return of(fallback);
        };
        const byDate = viewKind !== 'calendar' && !!date;

        // 日付で開いたら、その日に有効なダイヤの組を読む。ダイヤの名前とリンク先は定期の先頭のまま
        const active$: Observable<ActiveCalendarDto[]> = byDate
            ? this.#calendarService
                  .findManyActive({ date: date!, forceReload })
                  .pipe(catchError(() => fail<ActiveCalendarDto[]>([])))
            : of<ActiveCalendarDto[]>([]);
        const calendar$: Observable<CalendarDetailsDto | null> = byDate
            ? of(null)
            : calendarId
              ? this.#calendarService.findOne({ calendarId, forceReload })
              : of(null);

        return forkJoin({
            active: active$,
            calendar: calendar$.pipe(catchError(() => fail(null))),
            sightings: byDate
                ? this.#operationSightingService
                      .findManyBySpecificPeriod({
                          from: date!,
                          to: date!,
                          includeCarriedOver: true,
                          forceReload,
                      })
                      .pipe(
                          catchError(() =>
                              fail<OperationSightingDetailsDto[]>([]),
                          ),
                      )
                : of<OperationSightingDetailsDto[]>([]),
            formations: byDate
                ? this.#formationService
                      .findManyBySpecificDate({ date: date!, forceReload })
                      .pipe(catchError(() => fail([])))
                : of([]),
        }).pipe(
            switchMap((r) => {
                if (!latest()) return of(undefined);
                const calendar = byDate
                    ? (r.active.find((c) => c.kind === 'regular') ?? null)
                    : r.calendar;
                const calendarIds = byDate
                    ? r.active.map((c) => c.calendarId)
                    : [];
                this.#store.setCalendar(calendar);
                this.#store.setSpecialCalendarIds(
                    byDate
                        ? r.active
                              .filter((c) => c.kind === 'special')
                              .map((c) => c.calendarId)
                        : specialId
                          ? [specialId]
                          : [],
                );
                this.#store.setSightings(r.sightings);
                this.#store.setFormationNumbers(r.formations);
                if (!calendar) return of(undefined);
                const cid = calendar.calendarId;
                return (
                    byDate
                        ? this.#operationService.findManyActive({
                              date: date!,
                              forceReload,
                          })
                        : this.#operationService.findManyByCalendarId({
                              calendarId: cid,
                              ...(specialId ? { asSpecial: specialId } : {}),
                              forceReload,
                          })
                ).pipe(
                    catchError(() => fail([])),
                    switchMap((operations) => {
                        if (!latest()) return of(undefined);
                        this.#store.setOperations(operations);
                        const op = this.#store.operation();
                        if (!op) return of(undefined);
                        const needsInference =
                            viewKind === 'today' &&
                            !hasOwnSighting(r.sightings, op.operationId);
                        return forkJoin({
                            trips: this.#operationService
                                // 日付の形は、その日の臨時の決まりで列車を選ばせる（臨時の日の列車が定期と重ならない）
                                .findOneWithTrips({
                                    operationId: op.operationId,
                                    ...(byDate
                                        ? { date: date! }
                                        : specialId
                                          ? { asSpecial: specialId }
                                          : {}),
                                    forceReload,
                                })
                                .pipe(catchError(() => fail(null))),
                            links: this.#operationService
                                .findManyItineraryLinks(
                                    byDate
                                        ? { date: date!, forceReload }
                                        : {
                                              calendarId: cid,
                                              ...(specialId
                                                  ? { asSpecial: specialId }
                                                  : {}),
                                              forceReload,
                                          },
                                )
                                .pipe(catchError(() => fail([]))),
                            // 臨時を選んだときは、親と臨時の列車の時刻を両方取る
                            times: this.#fetchTimesByTripId(
                                byDate
                                    ? calendarIds
                                    : specialId
                                      ? [cid, specialId]
                                      : [cid],
                                byDate || !!specialId,
                                forceReload,
                            ).pipe(
                                catchError(() =>
                                    fail(new Map<string, TimeDetailsDto[]>()),
                                ),
                            ),
                            inferred: needsInference
                                ? this.#inferFormationNumber(
                                      operationNumber,
                                      forceReload,
                                  )
                                : of(null),
                        }).pipe(
                            tap(({ trips, links, times, inferred }) => {
                                if (!latest()) return;
                                this.#store.setTrips(
                                    trips ? attachTimes(trips, times) : null,
                                );
                                this.#store.setLinks(links);
                                // 取った時刻（鉄道日の 0 時からの秒）も渡す。途中入出庫のどの区切りに当てるかに使う
                                this.#store.setInferredFormationNumber(
                                    inferred,
                                    inferred !== null && date
                                        ? (Date.now() -
                                              jstMidnightOf(date).getTime()) /
                                              1000
                                        : null,
                                );
                            }),
                        );
                    }),
                );
            }),
            tap(() => {
                if (!latest()) return;
                this.#store.setLoadError(failed);
                this.#store.setLoaded(true);
            }),
            map(() => undefined),
            finalize(() => this.#store.disableLoading()),
        );
    }

    /** socket 用。今日だけ、目撃だけを取り直す（ダイヤの列車は取り直さない） */
    refetchSightings(): Observable<void> {
        const date = this.#store.date();
        if (this.#store.viewKind() !== 'today' || !date) return of(undefined);
        const seq = this.#store.currentFetchSeq();
        return this.#operationSightingService
            .findManyBySpecificPeriod({
                from: date,
                to: date,
                includeCarriedOver: true,
                forceReload: true,
            })
            .pipe(
                tap((sightings) => {
                    if (this.#store.isLatestFetch(seq)) {
                        this.#store.setSightings(sightings);
                    }
                }),
                map(() => undefined),
                // 取り直しの失敗は表示中の中身を残す
                catchError(() => of(undefined)),
            );
    }

    /** いまの位置（今日だけ） */
    fetchCurrentPosition(): Observable<void> {
        const op = this.#store.operation();
        if (this.#store.viewKind() !== 'today' || !op) {
            this.#store.setCurrentPosition(null);
            return of(undefined);
        }
        const seq = this.#store.currentFetchSeq();
        return this.#operationService
            .findOneWithCurrentPosition({
                operationId: op.operationId,
                forceReload: true,
            })
            .pipe(
                catchError(() => of(null)),
                tap((position) => {
                    if (this.#store.isLatestFetch(seq)) {
                        this.#store.setCurrentPosition(position ?? null);
                    }
                }),
                map(() => undefined),
            );
    }

    /** time-cross-section が今その運用に入っていると見る編成の番号。推し量りなので失敗しても出さないだけ */
    #inferFormationNumber(
        operationNumber: string,
        forceReload: boolean | undefined,
    ): Observable<string | null> {
        return this.#operationSightingService
            .findOneTimeCrossSectionByOperationNumber({
                operationNumber,
                forceReload,
            })
            .pipe(
                map(
                    (cs) =>
                        cs?.expectedSighting?.formation?.formationNumber ??
                        null,
                ),
                catchError(() => of(null)),
            );
    }

    /**
     * そのダイヤ（日付で開いたときはその日の組）の全列車の時刻を、列車 id ごとに stopSequence 順で。
     * ダイヤで開いたときは今までどおり calendarId で取る（臨時を選んだときは親と臨時を calendarIds で取る）
     */
    #fetchTimesByTripId(
        calendarIds: string[],
        byDate: boolean,
        forceReload: boolean | undefined,
    ): Observable<Map<string, TimeDetailsDto[]>> {
        const toMap = (
            blocks: TripBlockDetailsDto[],
        ): Map<string, TimeDetailsDto[]> => {
            const result = new Map<string, TimeDetailsDto[]>();
            for (const block of blocks) {
                for (const trip of block.trips ?? []) {
                    result.set(
                        trip.tripId,
                        [...(trip.times ?? [])].sort(
                            (a, b) =>
                                (a.stopSequence ?? 0) - (b.stopSequence ?? 0),
                        ),
                    );
                }
            }
            return result;
        };
        if (byDate) {
            return this.#tripBlockService
                .findManyByCalendarIds({
                    calendarIds,
                    fields: TRIP_BLOCK_TIMELINE_FIELDS,
                    forceReload,
                })
                .pipe(map(toMap));
        }
        return this.#tripBlockService
            .findManyByCalendarId({
                calendarId: calendarIds[0],
                fields: TRIP_BLOCK_TIMELINE_FIELDS,
                forceReload,
            })
            .pipe(
                map((byDirection) => toMap(Object.values(byDirection).flat())),
            );
    }
}

/** 運用の各列車に、trip-block から取った時刻を付ける（運用の列車の api は時刻を返さない） */
function attachTimes(
    dto: OperationTripsDto,
    timesByTripId: ReadonlyMap<string, TimeDetailsDto[]>,
): OperationTripsDto {
    return {
        ...dto,
        trips: dto.trips.map((tol) => {
            const tripId = tol.tripId ?? tol.trip?.tripId;
            const times = tripId ? timesByTripId.get(tripId) : undefined;
            if (!times || !tripId) return tol;
            return { ...tol, trip: { ...tol.trip, tripId, times } };
        }),
    };
}
