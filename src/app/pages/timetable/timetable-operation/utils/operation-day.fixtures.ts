import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { TripOperationListWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';

/** 'HH:mm' -> TimeDetailsDto 用（days は 1 始まり。24 時超えは days 2） */
function t(hm: string) {
    const [h, m] = hm.split(':').map(Number);
    const time = `${String(h % 24).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
    const days = h >= 24 ? 2 : 1;
    return {
        timeId: `t-${hm}`,
        departureDays: days,
        departureTime: time,
        arrivalDays: days,
        arrivalTime: time,
    };
}

/** 運用の列車 1 本（spec 用） */
export function tolOf(
    operationId: string,
    id: string,
    start: string,
    end: string,
    trip: { depotIn?: boolean; depotOut?: boolean } = {},
): TripOperationListWithTimesDto {
    return {
        tripOperationListId: id,
        tripId: `trip-${id}`,
        operationId,
        startStationId: `s-${id}-start`,
        endStationId: `s-${id}-end`,
        startTime: t(start),
        endTime: t(end),
        trip: { tripId: `trip-${id}`, ...trip },
    } as TripOperationListWithTimesDto;
}

/** 59運の形: a の入庫のあと、b の出庫から別の区切り */
export function trips59(operationId: string): OperationTripsDto {
    return {
        operation: {
            operationId,
            operationNumber: '59',
        } as OperationDetailsDto,
        trips: [
            tolOf(operationId, 'a', '09:00', '11:31', {
                depotOut: true,
                depotIn: true,
            }),
            tolOf(operationId, 'b', '16:15', '16:18', { depotOut: true }),
            tolOf(operationId, 'c', '16:23', '17:03'),
            tolOf(operationId, 'd', '17:17', '17:52', { depotIn: true }),
        ],
    };
}
