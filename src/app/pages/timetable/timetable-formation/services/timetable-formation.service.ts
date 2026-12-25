import { inject, Injectable } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { FormationService } from 'src/app/libs/formation/usecase/formation.service';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TRIP_BLOCK_TIMELINE_FIELDS } from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import {
    FormationDateKind,
    TimetableFormationStore,
} from '../stores/timetable-formation.store';
import { jstMidnightOf } from 'src/app/core/utils/railway-day';
import { missingOperationIds } from '../utils/formation-day.util';
import { selectFormationOnDate } from '../utils/select-formation.util';

type CrossSectionResult = {
    operationId: string | null;
    operationNumber: string | null;
    carriedOver: boolean;
};
const NO_CROSS_SECTION: CrossSectionResult = {
    operationId: null,
    operationNumber: null,
    carriedOver: false,
};

/** 休車の運用番号。列車を持たない */
const RESTING_OPERATION_NUMBER = '100';

/** 'yyyy-MM-dd' の翌日 */
function nextDate(date: string): string {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
}

/** 編成の、無効にされていない目撃があるか */
function hasOwnValidSighting(
    sightings: OperationSightingDetailsDto[],
    formationId: string,
): boolean {
    return sightings.some(
        (s) => s.formationId === formationId && !s.invalidation,
    );
}

@Injectable()
export class TimetableFormationService {
    readonly #calendarService = inject(CalendarService);
    readonly #formationService = inject(FormationService);
    readonly #operationService = inject(OperationService);
    readonly #operationSightingService = inject(OperationSightingService);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #store = inject(TimetableFormationStore);

    /**
     * 編成の 1 日分（目撃・最初の運用・運番変更・運用の列車）を取ってストアへ入れる。
     * 編成やダイヤが無くてもエラーにせず、notFound / noCalendar で表す。
     * date は営業日 'yyyy-MM-dd'。今日・明日は呼び出し側が dateKind で決める。
     */
    fetchDay(params: {
        formationNumber: string;
        date: string;
        dateKind: FormationDateKind;
        forceReload?: boolean;
    }): Observable<void> {
        const { formationNumber, date, dateKind, forceReload } = params;
        const seq = this.#store.nextFetchSeq();
        this.#store.startDay({ formationNumber, date, dateKind });
        this.#store.enableLoading();
        const latest = (): boolean => this.#store.isLatestFetch(seq);
        // 取得の失敗は「ダイヤ無し」「編成無し」でなく loadError で表す
        let failed = false;
        const fail = <T>(fallback: T): Observable<T> => {
            failed = true;
            return of(fallback);
        };

        return forkJoin({
            // その日に有効なダイヤの組。ダイヤの名前とリンク先は定期の先頭のまま
            active: this.#calendarService
                .findManyActive({ date, forceReload })
                .pipe(catchError(() => fail<ActiveCalendarDto[]>([]))),
            formations: this.#formationService
                .findManyBySpecificDate({ date, forceReload })
                .pipe(catchError(() => fail([]))),
            // 明日の目撃は無い。api は date から翌日 4 時までを返す（過去の画面と同じ渡し方）
            sightings:
                dateKind === 'tomorrow'
                    ? of<OperationSightingDetailsDto[]>([])
                    : this.#operationSightingService
                          .findManyBySpecificPeriod({
                              from: date,
                              to: date,
                              includeCarriedOver: true,
                              forceReload,
                          })
                          .pipe(catchError(() => fail([]))),
            // 今日の画面だけ、明日が選べるかを調べる。休車の 100 は順送りで決まらないので明日は無い
            tomorrow:
                dateKind === 'today'
                    ? this.#crossSection(
                          formationNumber,
                          `${nextDate(date)}T12:00:00+09:00`,
                          forceReload,
                      ).pipe(
                          map((cs) =>
                              cs.operationNumber === RESTING_OPERATION_NUMBER
                                  ? NO_CROSS_SECTION
                                  : cs,
                          ),
                          // 明日を選べるかの下調べなので、失敗しても明日を出さないだけにする
                          catchError(() => of(NO_CROSS_SECTION)),
                      )
                    : of(NO_CROSS_SECTION),
        }).pipe(
            switchMap((r) => {
                if (!latest()) return of(undefined);
                const calendar =
                    r.active.find((c) => c.kind === 'regular') ?? null;
                const calendarIds = r.active.map((c) => c.calendarId);
                const formation = selectFormationOnDate(
                    r.formations,
                    formationNumber,
                    date,
                );
                this.#store.setLoadError(failed);
                this.#store.setCalendar(calendar);
                this.#store.setSpecialCalendarIds(
                    r.active
                        .filter((c) => c.kind === 'special')
                        .map((c) => c.calendarId),
                );
                this.#store.setFormation(formation);
                this.#store.setFormationNumbers(r.formations);
                this.#store.setSightings(r.sightings);
                this.#store.setTomorrowOperationId(r.tomorrow.operationId);
                this.#store.setTomorrowOperationNumber(
                    r.tomorrow.operationNumber,
                );
                if (!formation || !calendar) {
                    this.#store.setLoaded(true);
                    return of(undefined);
                }
                const hasOwnSighting = hasOwnValidSighting(
                    r.sightings,
                    formation.formationId,
                );
                // 最初の運用が取れなければ全部「不明」になるので、失敗は loadError にする
                const first$: Observable<CrossSectionResult> =
                    dateKind === 'tomorrow'
                        ? this.#crossSection(
                              formationNumber,
                              `${date}T12:00:00+09:00`,
                              forceReload,
                          ).pipe(catchError(() => fail(NO_CROSS_SECTION)))
                        : dateKind !== 'today' || hasOwnSighting
                          ? of(NO_CROSS_SECTION)
                          : this.#crossSection(
                                formationNumber,
                                undefined,
                                forceReload,
                            ).pipe(catchError(() => fail(NO_CROSS_SECTION)));
                return forkJoin({
                    first: first$,
                    times: this.#fetchTimesByTripId(
                        calendarIds,
                        forceReload,
                    ).pipe(catchError(() => fail(new Map()))),
                    links: this.#operationService
                        .findManyItineraryLinks({ date, forceReload })
                        .pipe(catchError(() => fail([]))),
                }).pipe(
                    switchMap(({ first, links, times }) => {
                        if (!latest()) return of(undefined);
                        // 最初の運用を引いた検索の時刻（鉄道日の 0 時からの秒）。途中入出庫のどの区切りを出すかに使う
                        this.#store.setFirstOperationId(
                            first.operationId,
                            !first.operationId
                                ? null
                                : dateKind === 'tomorrow'
                                  ? 12 * 3600
                                  : dateKind === 'today'
                                    ? (Date.now() -
                                          jstMidnightOf(date).getTime()) /
                                      1000
                                    : null,
                        );
                        this.#store.setFirstBasis(
                            hasOwnSighting
                                ? 'sighting'
                                : first.carriedOver
                                  ? 'carried-over'
                                  : first.operationId
                                    ? 'circulated'
                                    : 'unknown',
                        );
                        this.#store.setLinks(links);
                        return this.#fetchMissingTrips(
                            latest,
                            new Set<string>(),
                            times,
                            forceReload,
                            () => {
                                failed = true;
                            },
                        );
                    }),
                    tap(() => {
                        if (!latest()) return;
                        this.#store.setLoadError(failed);
                        this.#store.setLoaded(true);
                    }),
                );
            }),
            map(() => undefined),
            finalize(() => this.#store.disableLoading()),
        );
    }

    /** socket 用。今日だけ、目撃だけを取り直す（足りない運用の列車は取り足す） */
    refetchSightings(): Observable<void> {
        const date = this.#store.date();
        const formation = this.#store.formation();
        if (this.#store.dateKind() !== 'today' || !date || !formation) {
            return of(undefined);
        }
        const seq = this.#store.currentFetchSeq();
        const latest = (): boolean => this.#store.isLatestFetch(seq);

        return forkJoin({
            sightings: this.#operationSightingService.findManyBySpecificPeriod({
                from: date,
                to: date,
                includeCarriedOver: true,
                forceReload: true,
            }),
            // 時刻はダイヤの書き換えでしか変わらないので、fetchDay で取ったキャッシュを使う
            times: this.#calendarService.findManyActive({ date }).pipe(
                switchMap((active) =>
                    this.#fetchTimesByTripId(
                        active.map((c) => c.calendarId),
                        undefined,
                    ),
                ),
                catchError(() => of(new Map<string, TimeDetailsDto[]>())),
            ),
        }).pipe(
            switchMap(({ sightings, times }) => {
                if (!latest()) return of(undefined);
                this.#store.setSightings(sightings);
                // 最初の自分の目撃が届いたら、最初の運用の決め手は目撃になる
                if (hasOwnValidSighting(sightings, formation.formationId)) {
                    this.#store.setFirstBasis('sighting');
                }
                return this.#fetchMissingTrips(
                    latest,
                    new Set(Object.keys(this.#store.tripsByOperationId())),
                    times,
                    true,
                );
            }),
            map(() => undefined),
            // 取り直しの失敗は表示中の中身を残す
            catchError(() => of(undefined)),
        );
    }

    /** いまの位置（今日だけ）。どの運用か（走っている列車の運用）は呼び出し側が決めて渡す */
    fetchCurrentPosition(operationId: string): Observable<void> {
        if (this.#store.dateKind() !== 'today') {
            this.#store.setCurrentPosition(null);
            return of(undefined);
        }
        const seq = this.#store.currentFetchSeq();
        return this.#operationService
            .findOneWithCurrentPosition({ operationId, forceReload: true })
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

    /** その日のダイヤの組の全列車の時刻を、列車 id ごとに stopSequence 順で */
    #fetchTimesByTripId(
        calendarIds: string[],
        forceReload: boolean | undefined,
    ): Observable<Map<string, TimeDetailsDto[]>> {
        return this.#tripBlockService
            .findManyByCalendarIds({
                calendarIds,
                fields: TRIP_BLOCK_TIMELINE_FIELDS,
                forceReload,
            })
            .pipe(
                map((blocks) => {
                    const result = new Map<string, TimeDetailsDto[]>();
                    for (const block of blocks) {
                        for (const trip of block.trips ?? []) {
                            result.set(
                                trip.tripId,
                                [...(trip.times ?? [])].sort(
                                    (a, b) =>
                                        (a.stopSequence ?? 0) -
                                        (b.stopSequence ?? 0),
                                ),
                            );
                        }
                    }
                    return result;
                }),
            );
    }

    /** 運用の各列車に、trip-block から取った時刻を付ける（運用の列車の api は時刻を返さない） */
    #attachTimes(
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

    /** time-cross-section の予想の運用 id と、引き継ぎの目撃かどうか。無いときは運用なし。失敗の扱いは呼ぶ側が決める */
    #crossSection(
        formationNumber: string,
        searchTime: string | undefined,
        forceReload: boolean | undefined,
    ): Observable<CrossSectionResult> {
        return this.#operationSightingService
            .findOneTimeCrossSectionByFormationNumber({
                formationNumber,
                searchTime,
                forceReload,
            })
            .pipe(
                map((cs) => ({
                    operationId:
                        cs?.expectedSighting?.operation?.operationId ?? null,
                    operationNumber:
                        cs?.expectedSighting?.operation?.operationNumber ??
                        null,
                    carriedOver: !!cs?.sightedAsOperation,
                })),
            );
    }

    /**
     * たどるのに要る運用の列車を、足りなくなくなるまで取る。
     * 一度頼んだ id は二度頼まない（api が返さない運用で止まらなくなるのを防ぐ）。
     */
    #fetchMissingTrips(
        latest: () => boolean,
        requested: Set<string>,
        timesByTripId: ReadonlyMap<string, TimeDetailsDto[]>,
        forceReload: boolean | undefined,
        onError?: () => void,
    ): Observable<void> {
        const input = this.#store.dayInput();
        if (!input || !latest()) return of(undefined);
        const ids = missingOperationIds(input).filter(
            (id) => !requested.has(id),
        );
        if (ids.length === 0) return of(undefined);
        ids.forEach((id) => requested.add(id));

        return forkJoin(
            ids.map((operationId) =>
                this.#operationService
                    // その日の臨時の決まりで列車を選ばせる（臨時の日の列車が定期と重ならない）
                    .findOneWithTrips({
                        operationId,
                        date: input.baseDate,
                        forceReload,
                    })
                    .pipe(
                        map((dto) => ({ operationId, dto })),
                        catchError(() => {
                            onError?.();
                            return of({ operationId, dto: null });
                        }),
                    ),
            ),
        ).pipe(
            switchMap((results) => {
                if (!latest()) return of(undefined);
                const got: Record<string, OperationTripsDto> = {};
                for (const { operationId, dto } of results) {
                    if (dto)
                        got[operationId] = this.#attachTimes(
                            dto,
                            timesByTripId,
                        );
                }
                this.#store.addTrips(got);
                return this.#fetchMissingTrips(
                    latest,
                    requested,
                    timesByTripId,
                    forceReload,
                    onError,
                );
            }),
        );
    }
}
