import { TestBed } from '@angular/core/testing';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { TripOperationListWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';
import { TimetableOperationStore } from './timetable-operation.store';

const OP = 'op59';

function tol(
    id: string,
    start: string,
    end: string,
    trip: { depotIn?: boolean; depotOut?: boolean } = {},
): TripOperationListWithTimesDto {
    const time = (hm: string) => ({
        timeId: `t-${hm}`,
        departureDays: 1,
        departureTime: `${hm}:00`,
        arrivalDays: 1,
        arrivalTime: `${hm}:00`,
    });
    return {
        tripOperationListId: id,
        tripId: `trip-${id}`,
        operationId: OP,
        startStationId: `s-${id}-start`,
        endStationId: `s-${id}-end`,
        startTime: time(start),
        endTime: time(end),
        trip: { tripId: `trip-${id}`, ...trip },
    } as TripOperationListWithTimesDto;
}

// 59運の形: a の入庫のあと、b の出庫から別の区切り
const TRIPS_59: OperationTripsDto = {
    operation: {
        operationId: OP,
        operationNumber: '59',
    } as OperationDetailsDto,
    trips: [
        tol('a', '09:00', '11:31', { depotOut: true, depotIn: true }),
        tol('b', '16:15', '16:18', { depotOut: true }),
        tol('c', '16:23', '17:03'),
        tol('d', '17:17', '17:52', { depotIn: true }),
    ],
};

describe('Store: TimetableOperation', () => {
    let store: InstanceType<typeof TimetableOperationStore>;

    beforeEach(() => {
        store = TestBed.inject(TimetableOperationStore);
        store.start({
            operationNumber: '59',
            date: '2026-11-18',
            viewKind: 'today',
        });
        store.setOperations([TRIPS_59.operation]);
        store.setTrips(TRIPS_59);
    });

    const numbers = () =>
        store
            .rows()
            .filter((r) => r.kind === 'trip')
            .map((r) => r.formationNumber);

    it('inferredAtSeconds を含む区切りにだけ、推定の編成が出る', () => {
        store.setInferredFormationNumber('20105', 17 * 3600);
        expect(numbers()).toEqual([null, '20105', '20105', '20105']);
    });

    it('inferredAtSeconds が無ければ、最初の区切りに出る', () => {
        store.setInferredFormationNumber('20105');
        expect(numbers()).toEqual(['20105', null, null, null]);
    });
});
