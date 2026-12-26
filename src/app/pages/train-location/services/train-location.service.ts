import { inject, Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { RouteService } from 'src/app/libs/route/usecase/route.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { TRIP_BLOCK_TIMELINE_FIELDS } from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { TripBlockDetailsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import {
    filterTripBlocksForSpecialDay,
    SpecialDayFilter,
    specialDayFilterFromList,
} from 'src/app/shared/special-day/special-day-trips.util';
import { TripBlockFields } from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { TrainLocationStore } from '../stores/train-location.store';
import { attachTripClasses } from 'src/app/shared/attach-trip-classes.util';

/**
 * 臨時ダイヤ S を選んだときに取る項目。列車の calendarId（S の列車を見分ける）を足す。
 * S でないときは TRIP_BLOCK_TIMELINE_FIELDS のまま
 */
const SPECIAL_DAY_TRIP_BLOCK_FIELDS: TripBlockFields = {
    ...TRIP_BLOCK_TIMELINE_FIELDS,
    trip: [...TRIP_BLOCK_TIMELINE_FIELDS['trip'], 'calendarId'],
};

@Injectable()
export class TrainLocationService {
    readonly #store = inject(TrainLocationStore);
    readonly #routeService = inject(RouteService);
    readonly #tripClassService = inject(TripClassService);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #calendarService = inject(CalendarService);
    readonly #operationSightingService = inject(OperationSightingService);
    readonly #operationService = inject(OperationService);
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly #specialCalendarListState = inject(SpecialCalendarListState);

    /**
     * 時刻指定で臨時 S を選んでいるときの、S の日に走る列車の絞り込み。
     * 現在時刻・定期のときと、臨時の一覧が取れていないとき・S が一覧に無いときは null（今までの取り方のまま）
     */
    #specialDayFilter(): SpecialDayFilter | null {
        const calendarId = this.#store.calendarId();
        const specialId = this.#store.specialId();
        if (this.#store.mode() !== 'specified' || !calendarId || !specialId) {
            return null;
        }
        if (!this.#specialCalendarListState.loaded()) return null;
        return specialDayFilterFromList(
            this.#specialCalendarListState.specials(),
            calendarId,
            specialId,
        );
    }

    /** 時刻指定で選んだ臨時 S（運用とつながりを S の姿で取る）。現在時刻・定期なら null */
    #selectedSpecialId(): string | null {
        return this.#store.mode() === 'specified'
            ? this.#store.specialId()
            : null;
    }

    /** 現在時刻モードは有効なダイヤの組、時刻指定モードは calendar_id が無ければ取るものが無い */
    #hasNothingToFetch(): boolean {
        return this.#store.mode() === 'now'
            ? this.#todaysCalendarListState.activeCalendarIds().length === 0
            : !this.#store.calendarId();
    }

    fetchTripClasses(): Observable<void> {
        return this.#tripClassService.findMany({}).pipe(
            tap((data) => {
                this.#store.setTripClasses(data);
            }),
            map(() => undefined),
        );
    }

    /**
     * ダイヤがあるかを確かめる（URL の calendar_id が実在するか）。api は無い ID に 404 でなく
     * 200 と空の本文（null）を返すので、無いと分かったら false を返す。失敗（5xx・通信の失敗）はエラーのまま流す。
     */
    fetchCalendar(): Observable<boolean> {
        const calendarId = this.#store.calendarId();

        if (!calendarId) {
            return of(true);
        }

        return this.#calendarService
            .findOne({ calendarId })
            .pipe(
                map((calendar) => calendar !== null && calendar !== undefined),
            );
    }

    /**
     * 指定 calendarId の全列車データ（上下バルク）を取得する。
     * `TripBlockService.findManyByCalendarId` は infrastructure 層で calendarId をキーに
     * キャッシュされるため、train-diagram（N1）と同一 calendarId であればページ間遷移でも
     * 再取得しない（35-architecture-new-pages.md §1.2）。
     */
    fetchTripBlocks(): Observable<void> {
        const calendarId = this.#store.calendarId();
        const isNow = this.#store.mode() === 'now';
        const calendarIds = isNow
            ? this.#todaysCalendarListState.activeCalendarIds()
            : [];

        if (this.#hasNothingToFetch()) {
            this.#store.setTripBlocksByDirection({});
            return of(undefined);
        }

        // 現在時刻モードはその日に有効なダイヤの組、時刻指定モードは URL の calendar_id で取る
        // 臨時 S を選んだときだけ、臨時込みで取って S の日の列車に絞る（列車の calendarId で見分ける）
        const filter = this.#specialDayFilter();
        const tripBlocks$: Observable<Record<number, TripBlockDetailsDto[]>> =
            isNow
                ? this.#tripBlockService
                      .findManyByCalendarIds({
                          calendarIds,
                          fields: TRIP_BLOCK_TIMELINE_FIELDS,
                      })
                      .pipe(map((blocks) => ({ 0: blocks })))
                : this.#tripBlockService.findManyByCalendarId(
                      filter
                          ? {
                                calendarId: calendarId as string,
                                fields: SPECIAL_DAY_TRIP_BLOCK_FIELDS,
                                includeSpecials: true,
                            }
                          : {
                                calendarId: calendarId as string,
                                fields: TRIP_BLOCK_TIMELINE_FIELDS,
                            },
                  );

        return tripBlocks$.pipe(
            tap((data) => {
                const filtered: Record<number, TripBlockDetailsDto[]> = {};
                for (const [direction, blocks] of Object.entries(data)) {
                    filtered[Number(direction)] = filter
                        ? filterTripBlocksForSpecialDay(
                              blocks.map((block) => ({
                                  ...block,
                                  trips: block.trips ?? [],
                              })),
                              filter,
                          )
                        : blocks;
                }
                this.#store.setTripBlocksByDirection(
                    attachTripClasses(filtered, this.#store.tripClasses()),
                );
            }),
            map(() => undefined),
        );
    }

    /**
     * 運番変更を見分けるつながり（運用表・行路図・列車ダイヤグラムと同じ口）を取る。
     * 折返しの判定にだけ使うので、取れなくても空として扱い（従来の判定のまま）、ページは止めない。
     * 取れなかったことは failed で返す（呼び出し側が、劣化した中身を圏外用に保存しないため）。
     */
    fetchItineraryLinks(): Observable<{ failed: boolean }> {
        const calendarId = this.#store.calendarId();
        const isNow = this.#store.mode() === 'now';
        const specialId = this.#selectedSpecialId();

        if (this.#hasNothingToFetch()) {
            this.#store.setItineraryLinks([]);
            return of({ failed: false });
        }

        return this.#operationService
            .findManyItineraryLinks(
                isNow
                    ? { date: railwayDateKey() }
                    : {
                          calendarId: calendarId as string,
                          ...(specialId ? { asSpecial: specialId } : {}),
                      },
            )
            .pipe(
                tap((links) => {
                    this.#store.setItineraryLinks(links);
                }),
                map(() => ({ failed: false })),
                catchError(() => {
                    this.#store.setItineraryLinks([]);
                    return of({ failed: true });
                }),
            );
    }

    /**
     * 列車の運用の行を選ぶ範囲（見ているダイヤの運用の id）を取る。
     * 現在時刻モードはその日に有効な運用、時刻指定モードは URL のダイヤの運用。
     * 取れなくても空として扱い（先頭の行を使う）、ページは止めない。
     */
    fetchOperationIds(): Observable<void> {
        const calendarId = this.#store.calendarId();
        const isNow = this.#store.mode() === 'now';
        const specialId = this.#selectedSpecialId();

        if (this.#hasNothingToFetch()) {
            this.#store.setOperationIds([]);
            return of(undefined);
        }

        return (
            isNow
                ? this.#operationService.findManyActive({
                      date: railwayDateKey(),
                  })
                : this.#operationService.findManyByCalendarId({
                      calendarId: calendarId as string,
                      ...(specialId ? { asSpecial: specialId } : {}),
                  })
        ).pipe(
            tap((operations) => {
                this.#store.setOperationIds(
                    operations.map((o) => o.operationId),
                );
            }),
            map(() => undefined),
            catchError(() => {
                this.#store.setOperationIds([]);
                return of(undefined);
            }),
        );
    }

    /** 選択路線の駅軸（stationSequence 昇順）を取得する。 */
    fetchStationAxis(): Observable<void> {
        const routeId = this.#store.selectedRouteId();

        if (!routeId) {
            this.#store.setStationAxisStations([]);
            return of(undefined);
        }

        return this.#routeService.findOneWithStations({ routeId }).pipe(
            tap((data) => {
                const ordered = [...(data?.stations ?? [])].sort(
                    (a, b) =>
                        (a.stationSequence ?? 0) - (b.stationSequence ?? 0),
                );
                this.#store.setStationAxisStations(ordered);
            }),
            map(() => undefined),
        );
    }

    /**
     * まだキャッシュされていない operationNumber のみを対象に、目撃クロスセクション
     * （充当編成番号の根拠）を取得する。今日有効なダイヤ表示時のみ呼び出し側が呼ぶ。
     * 新しく取れたら true、取るものが無かったら false を返す（呼び出し側が圏外用に保存するか決める）。
     */
    fetchMissingOperationSightingTimeCrossSections(
        operationNumbers: readonly string[],
    ): Observable<boolean> {
        const cached = this.#store.operationSightingTimeCrossSections();
        const missing = Array.from(new Set(operationNumbers)).filter(
            (operationNumber) => !cached[operationNumber],
        );

        if (!missing.length) {
            return of(false);
        }

        return this.fetchOperationSightingTimeCrossSections(missing).pipe(
            map(() => true),
        );
    }

    /**
     * 取っている分も含めて、指定した運用の目撃クロスセクションを取り直してストアに入れる。
     * 投稿のあと（'sighting' のキャッシュは捨てられている）に使う。
     */
    fetchOperationSightingTimeCrossSections(
        operationNumbers: readonly string[],
    ): Observable<void> {
        // 運用ごとに 1 本ずつ取っていたのを、まとめて返す口 1 本にする（api ADR-0003）
        return this.#operationSightingService
            .findManyTimeCrossSectionsByOperationNumbers({
                operationNumbers: Array.from(new Set(operationNumbers)),
            })
            .pipe(
                tap((data) => {
                    for (const [
                        operationNumber,
                        crossSection,
                    ] of Object.entries(data)) {
                        this.#store.setOperationSightingTimeCrossSection(
                            operationNumber,
                            crossSection,
                        );
                    }
                }),
                map(() => undefined),
            );
    }
}
