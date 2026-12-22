import { TestBed } from '@angular/core/testing';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { AdminTripsStore } from './admin-trips.store';

function trip(tripNumber: string): TripSummaryDto {
    return { tripId: tripNumber, tripNumber } as TripSummaryDto;
}

describe('AdminTripsStore', () => {
    let store: InstanceType<typeof AdminTripsStore>;

    beforeEach(() => {
        store = TestBed.inject(AdminTripsStore);
    });

    it('filteredTrips は列車番号の絞り込みを反映する', () => {
        store.setTrips([trip('B2216K'), trip('A101')]);
        store.setCondition({
            calendarId: 'c1',
            tripDirection: 1,
            tripNumberQuery: 'b22',
        });

        expect(store.calendarId()).toBe('c1');
        expect(store.tripDirection()).toBe(1);
        expect(store.filteredTrips().map((t) => t.tripNumber)).toEqual([
            'B2216K',
        ]);
    });

    it('isLoading は enable/disable の数で決まる', () => {
        store.enableLoading();
        store.enableLoading();
        store.disableLoading();
        expect(store.isLoading()).toBe(true);
        store.disableLoading();
        expect(store.isLoading()).toBe(false);
    });

    it('isLatestFetch は最後の番号だけ true', () => {
        const a = store.nextFetchSeq();
        const b = store.nextFetchSeq();
        expect(store.isLatestFetch(a)).toBe(false);
        expect(store.isLatestFetch(b)).toBe(true);
    });
});
