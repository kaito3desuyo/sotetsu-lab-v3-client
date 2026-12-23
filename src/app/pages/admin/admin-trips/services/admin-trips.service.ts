import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { AdminTripsStore } from '../stores/admin-trips.store';

/** loaded は取れて反映した、stale は取っている間に新しい取得が始まり捨てた、failed は取れなかった */
export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 管理の列車のページの取得と削除 */
@Injectable()
export class AdminTripsService {
    readonly #store = inject(AdminTripsStore);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #operationService = inject(OperationService);

    /**
     * 選んだダイヤと向きの列車を取り、ストアに置く。古い応答は捨てる。
     * 停車駅を選んでいれば stationId 付きの一覧（trips）に加えて、
     * つなぐ候補のために絞っていない一覧（unfilteredTrips）も別に取る
     */
    fetch(
        calendarId: string,
        tripDirection: number,
        stopStationId: string | null,
        forceReload = false,
    ): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        const unfiltered$ = this.#tripBlockService.findTripSummaries({
            calendarId,
            tripDirection,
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
                          tripDirection,
                          stationId: stopStationId,
                          forceReload,
                      }),
                      unfilteredTrips: unfiltered$,
                  });
        return source$.pipe(
            map(({ trips, unfilteredTrips }): FetchResult => {
                if (!this.#store.isLatestFetch(seq)) return 'stale';
                this.#store.setTrips(trips);
                this.#store.setUnfilteredTrips(unfilteredTrips);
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
