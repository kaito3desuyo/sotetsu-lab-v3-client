import { inject, Injectable } from '@angular/core';
import { defer, forkJoin, Observable, of } from 'rxjs';
import { catchError, map, tap } from 'rxjs/operators';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { FavoriteItem } from 'src/app/global-states/favorites.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { TodaysOperationListState } from 'src/app/global-states/todays-operation-list.state';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationItineraryLinkDto } from 'src/app/libs/operation/usecase/dtos/operation-itinerary-link.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TRIP_BLOCK_TIMELINE_FIELDS } from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { estimatePositions } from 'src/app/shared/train-position.util';
import { buildNetworkStationAxis } from '../utils/build-network-station-axis.util';
import { pickDayName } from '../utils/pick-day-name.util';
import { DashboardStore } from '../stores/dashboard.store';

@Injectable()
export class DashboardService {
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly #todaysOperationListState = inject(TodaysOperationListState);
    readonly #calendarListState = inject(CalendarListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #operationSightingService = inject(OperationSightingService);
    readonly #operationService = inject(OperationService);
    readonly #tripClassService = inject(TripClassService);
    readonly #calendarDateService = inject(CalendarDateService);
    readonly #store = inject(DashboardStore);

    /** 今日有効なダイヤ（todaysCalendarList 由来）を取得する。 */
    fetchTodaysCalendar(): Observable<void> {
        const calendarId = this.#todaysCalendarListState.todaysCalendarId();

        if (!calendarId) {
            this.#store.setTodaysCalendar(null);
            return of(undefined);
        }

        return defer(() => {
            this.#store.setTodaysCalendar(
                this.#calendarListState.entityMap()[calendarId] ?? null,
            );
            return of(undefined);
        });
    }

    /**
     * 今日（鉄道日）が何の日か（祝日名・年末年始・特別ダイヤ）を取得する（calendar_dates.memo）。
     * 取れなくても画面の他の要素には影響しないので、失敗時は非表示にして継続する。
     */
    fetchTodaysDayName(): Observable<void> {
        const date = railwayDateKey();

        return this.#calendarDateService
            .findMany({ from: date, to: date })
            .pipe(
                tap((calendarDates) => {
                    this.#store.setTodaysDayName(pickDayName(calendarDates));
                }),
                catchError(() => {
                    this.#store.setTodaysDayName(null);
                    return of(undefined);
                }),
                map(() => undefined),
            );
    }

    /**
     * 「計画走行本数」を N2 の位置算出 util（estimatePositions）を流用して算出する。
     * 路線を絞り込まず、対象サービス範囲の全路線を統合した駅軸で今この瞬間の在線数を数える。
     */
    fetchRunningTripCount(): Observable<void> {
        if (this.#todaysCalendarListState.activeCalendarIds().length === 0) {
            this.#store.setRunningTripCount(0);
            return of(undefined);
        }

        return forkJoin({
            tripBlocks: this.#tripBlockService.findManyByCalendarIds({
                // 定期に加え、臨時・運休の組も含むその日に有効なダイヤ全部
                calendarIds: this.#todaysCalendarListState.activeCalendarIds(),
                // 走行中の本数を数えるだけなので時刻と駅だけ取る（全項目だと約 12MB）。
                // 列車位置情報と同じ組にして、取得結果のキャッシュを共有する
                fields: TRIP_BLOCK_TIMELINE_FIELDS,
            }),
            routes: defer(() =>
                of(this.#routeStationListState.routeStations()),
            ),
            // 運番変更（折り返しではない）の端を数えないため。取れなくても本数は出す
            links: this.#operationService
                .findManyItineraryLinks({ date: railwayDateKey() })
                .pipe(catchError(() => of([] as OperationItineraryLinkDto[]))),
        }).pipe(
            tap(({ tripBlocks, routes, links }) => {
                this.#store.setItineraryLinks(links);
                const stationAxis = buildNetworkStationAxis(routes);
                const positions = estimatePositions(
                    tripBlocks,
                    stationAxis,
                    new Date(),
                    links,
                    new Set(
                        this.#todaysOperationListState
                            .todaysOperations()
                            .map((o) => o.operationId),
                    ),
                );
                this.#store.setRunningTripCount(positions.length);
            }),
            map(() => undefined),
        );
    }

    /** 本日（鉄道日）の目撃投稿数・最新3件を取得する。 */
    fetchTodaysSightings(): Observable<void> {
        const date = railwayDateKey();

        return this.#operationSightingService
            .findManyBySpecificPeriod({ from: date, to: date })
            .pipe(
                tap((sightings) => {
                    const sorted = [...sightings].sort(
                        (a, b) =>
                            new Date(b.sightingTime ?? 0).getTime() -
                            new Date(a.sightingTime ?? 0).getTime(),
                    );
                    this.#store.setSightingCountToday(sightings.length);
                    this.#store.setLatestSightings(sorted.slice(0, 3));
                }),
                map(() => undefined),
            );
    }

    /**
     * 最新の目撃3件それぞれについて、目撃時刻時点の運用の位置（現在位置API）を取得する。
     * 取得できない（404 等）場合は非表示にするため、失敗しても全体は継続する。
     */
    fetchLatestSightingPositions(): Observable<void> {
        const sightings = this.#store.latestSightings();

        if (sightings.length === 0) {
            return of(undefined);
        }

        return forkJoin(
            sightings.map((sighting) =>
                sighting.operationId
                    ? this.#operationService
                          .findOneWithCurrentPosition({
                              operationId: sighting.operationId,
                              searchTime: sighting.sightingTime,
                          })
                          .pipe(
                              tap((position) => {
                                  if (!position) {
                                      return;
                                  }
                                  this.#store.setLatestSightingPosition(
                                      sighting.operationSightingId,
                                      position,
                                  );
                              }),
                              catchError(() => of(undefined)),
                          )
                    : of(undefined),
            ),
        ).pipe(map(() => undefined));
    }

    /** 目撃時の位置に出す種別チップのため、種別一覧を取得する。 */
    fetchTripClasses(): Observable<void> {
        return this.#tripClassService.findMany({}).pipe(
            tap((tripClasses) => {
                this.#store.setTripClasses(tripClasses);
            }),
            map(() => undefined),
        );
    }

    /**
     * お気に入りの今日の割り当てを取る。番号はお気に入りの分だけを時刻断面の API に渡す。
     * 失敗しても Observable はエラーにしない（トップのほかの取得と圏外用の保存に響かせない）
     */
    fetchFavorites(items: readonly FavoriteItem[]): Observable<void> {
        if (items.length === 0) return of(undefined);
        // subscribe するまで API を呼ばない（取り直しで捨てた分を投げない）
        return defer(() => {
            const formationNumbers = items
                .filter((i) => i.kind === 'formation')
                .map((i) => i.number);
            const operationNumbers = items
                .filter((i) => i.kind === 'operation')
                .map((i) => i.number);
            return forkJoin([
                formationNumbers.length > 0
                    ? this.#operationSightingService.findManyTimeCrossSectionsByFormationNumbers(
                          { formationNumbers },
                      )
                    : of({}),
                operationNumbers.length > 0
                    ? this.#operationSightingService.findManyTimeCrossSectionsByOperationNumbers(
                          { operationNumbers },
                      )
                    : of({}),
            ]);
        }).pipe(
            tap(([byFormation, byOperation]) => {
                this.#store.setFavoriteCrossSections(
                    items,
                    byFormation,
                    byOperation,
                );
            }),
            map(() => undefined),
            catchError(() => {
                this.#store.setFavoritesFailed();
                return of(undefined);
            }),
        );
    }
}
