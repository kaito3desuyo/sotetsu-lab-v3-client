import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { AdminTripsStore } from '../stores/admin-trips.store';

/** loaded は取れて反映した、stale は取っている間に新しい取得が始まり捨てた、failed は取れなかった */
export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 管理の列車のページの取得と削除 */
@Injectable()
export class AdminTripsService {
    readonly #store = inject(AdminTripsStore);
    readonly #tripBlockService = inject(TripBlockService);

    /** 選んだダイヤと向きの列車を取り、ストアに置く。古い応答は捨てる */
    fetch(
        calendarId: string,
        tripDirection: number,
        forceReload = false,
    ): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        return this.#tripBlockService
            .findTripSummaries({ calendarId, tripDirection, forceReload })
            .pipe(
                map((trips: TripSummaryDto[]): FetchResult => {
                    if (!this.#store.isLatestFetch(seq)) return 'stale';
                    this.#store.setTrips(trips);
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
