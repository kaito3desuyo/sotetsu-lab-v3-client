import { TestBed } from '@angular/core/testing';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { EMPTY_ADMIN_TRIPS_FILTER } from '../utils/admin-trips-filter.util';
import { AdminTripsStore } from './admin-trips.store';

function trip(tripNumber: string): TripSummaryDto {
    return {
        tripId: tripNumber,
        tripNumber,
        operationIds: [],
    } as unknown as TripSummaryDto;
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
            filter: { ...EMPTY_ADMIN_TRIPS_FILTER, tripNumber: 'b22' },
        });

        expect(store.calendarId()).toBe('c1');
        expect(store.tripDirection()).toBe(1);
        expect(store.filteredTrips().map((t) => t.tripNumber)).toEqual([
            'B2216K',
        ]);
    });

    it('filteredTrips は運用番号の対応を使って運用番号でも絞る', () => {
        store.setTrips([
            { ...trip('A'), operationIds: ['o1', 'o2'] },
            { ...trip('B'), operationIds: ['o3'] },
        ]);
        store.setOperationNumbers({ o1: '51K', o2: '52K', o3: '60K' });
        store.setCondition({
            calendarId: 'c1',
            tripDirection: 0,
            filter: { ...EMPTY_ADMIN_TRIPS_FILTER, operationNumber: '52k' },
        });
        expect(store.filteredTrips().map((t) => t.tripNumber)).toEqual(['A']);
    });

    it('停車駅で絞った一覧と絞っていない一覧を別に持つ', () => {
        store.setTrips([trip('A')]);
        store.setUnfilteredTrips([trip('A'), trip('B')]);
        expect(store.trips()).toHaveLength(1);
        expect(store.unfilteredTrips()).toHaveLength(2);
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

    it('isLatestOperation は最後の番号だけ true', () => {
        const a = store.nextOperationSeq();
        const b = store.nextOperationSeq();
        expect(store.isLatestOperation(a)).toBe(false);
        expect(store.isLatestOperation(b)).toBe(true);
    });
});
