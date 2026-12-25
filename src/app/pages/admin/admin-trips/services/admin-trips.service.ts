import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { AdminTripsStore } from '../stores/admin-trips.store';

/** loaded は取れて反映した、stale は取っている間に新しい取得が始まり捨てた、failed は取れなかった */
export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 始発の時刻（翌日の 0 時過ぎは日を足す）の秒。始発の時刻が無い列車は null */
function firstSeconds(trip: TripSummaryDto): number | null {
    if (trip.firstDays === null || trip.firstTime === null) return null;
    const [h, m, sec] = trip.firstTime.split(':').map(Number);
    return (trip.firstDays - 1) * 86400 + h * 3600 + m * 60 + (sec ?? 0);
}

/** 上りと下りを混ぜて、始発の時刻の順に並べる。始発の時刻が無い列車は後ろへ（同じ時刻は元の順のまま） */
function sortByFirstTime(trips: TripSummaryDto[]): TripSummaryDto[] {
    return trips
        .map((trip, index) => ({ trip, index, at: firstSeconds(trip) }))
        .sort((a, b) => {
            if (a.at === null || b.at === null) {
                return a.at === b.at
                    ? a.index - b.index
                    : a.at === null
                      ? 1
                      : -1;
            }
            return a.at - b.at || a.index - b.index;
        })
        .map((x) => x.trip);
}

/** 管理の列車のページの取得と削除 */
@Injectable()
export class AdminTripsService {
    readonly #store = inject(AdminTripsStore);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #operationService = inject(OperationService);

    /**
     * 選んだダイヤと向きの列車を取り、ストアに置く。古い応答は捨てる。
     * 停車駅を選んでいれば stationId 付きの一覧（trips）に加えて、
     * 追加の候補のために絞っていない一覧（unfilteredTrips）も別に取る
     */
    fetch(
        calendarId: string,
        /** null は上り・下りの両方（tripDirection を渡さずに 1 回で取る） */
        tripDirection: number | null,
        stopStationId: string | null,
        forceReload = false,
    ): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        const direction = tripDirection === null ? {} : { tripDirection };
        const unfiltered$ = this.#tripBlockService.findTripSummaries({
            calendarId,
            ...direction,
            forceReload,
        });
        const source$: Observable<{
            trips: TripSummaryDto[];
            unfilteredTrips: TripSummaryDto[];
        }> =
            stopStationId === null
                ? unfiltered$.pipe(
                      map((trips) => ({ trips, unfilteredTrips: trips })),
                  )
                : forkJoin({
                      trips: this.#tripBlockService.findTripSummaries({
                          calendarId,
                          ...direction,
                          stationId: stopStationId,
                          forceReload,
                      }),
                      unfilteredTrips: unfiltered$,
                  });
        return source$.pipe(
            map(({ trips, unfilteredTrips }): FetchResult => {
                if (!this.#store.isLatestFetch(seq)) return 'stale';
                this.#store.setTrips(
                    tripDirection === null ? sortByFirstTime(trips) : trips,
                );
                this.#store.setUnfilteredTrips(
                    tripDirection === null
                        ? sortByFirstTime(unfilteredTrips)
                        : unfilteredTrips,
                );
                return 'loaded';
            }),
            catchError((error: unknown) => {
                console.error(error);
                return of<FetchResult>(
                    this.#store.isLatestFetch(seq) ? 'failed' : 'stale',
                );
            }),
            finalize(() => this.#store.disableLoading()),
        );
    }

    /** ダイヤごとの運用を取り、運用の id → 運用番号にまとめてストアに置く。古い応答は捨てる */
    fetchOperationNumbers(calendarIds: string[]): Observable<FetchResult> {
        const seq = this.#store.nextOperationSeq();
        return forkJoin(
            calendarIds.map((calendarId) =>
                this.#operationService.findManyByCalendarId({ calendarId }),
            ),
        ).pipe(
            map((lists): FetchResult => {
                if (!this.#store.isLatestOperation(seq)) return 'stale';
                this.#store.setOperationNumbers(
                    Object.fromEntries(
                        lists.flatMap((list) =>
                            list.map(
                                (o) =>
                                    [o.operationId, o.operationNumber] as const,
                            ),
                        ),
                    ),
                );
                return 'loaded';
            }),
            catchError((error: unknown) => {
                console.error(error);
                return of<FetchResult>(
                    this.#store.isLatestOperation(seq) ? 'failed' : 'stale',
                );
            }),
        );
    }

    /** 列車 1 本を消す。グループの他の列車は残す（別のグループには移さない） */
    deleteTrip(trip: TripSummaryDto): Observable<unknown> {
        return this.#tripBlockService.deleteTripFromTripBlock(
            trip.tripBlockId,
            {
                tripId: trip.tripId,
                holdAsAnotherTripBlock: false,
            },
        );
    }
}
