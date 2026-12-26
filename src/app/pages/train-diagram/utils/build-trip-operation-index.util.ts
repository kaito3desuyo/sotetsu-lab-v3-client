import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { pickTripOperationList } from 'src/app/shared/pick-trip-operation-list.util';

export type TripOperationRef = { operationId: string; operationNumber: string };

/**
 * tripId → その列車の運用。選んだ列車の情報（buildSelectedTripInfo）と同じ
 * pickTripOperationList で引く。運用の無い列車は入れない。
 */
export function buildTripOperationIndex(
    allTrips: readonly TripDetailsDto[],
    allowedOperationIds?: ReadonlySet<string>,
): ReadonlyMap<string, TripOperationRef> {
    const index = new Map<string, TripOperationRef>();
    for (const trip of allTrips) {
        const list = pickTripOperationList(trip, allowedOperationIds);
        const operationNumber = list?.operation?.operationNumber;
        if (trip.tripId && list && operationNumber) {
            index.set(trip.tripId, {
                operationId: list.operationId,
                operationNumber,
            });
        }
    }
    return index;
}
