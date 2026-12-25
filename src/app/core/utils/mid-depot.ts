import { TripOperationListDetailsDto } from '../../libs/trip/usecase/dtos/trip-operation-list-details.dto';

/**
 * 隣り合う 2 列車の間が、途中の入出庫による区切りか。
 * 前の列車が入庫で、次の列車が出庫のとき区切る。
 */
export function isMidDepotBoundary(
    prev: TripOperationListDetailsDto,
    next: TripOperationListDetailsDto,
): boolean {
    return !!prev.trip?.depotIn && !!next.trip?.depotOut;
}

/**
 * 区切りの始まりの添字（発車の時刻順に並べた列車が対象）。
 * 空でなければ必ず 0 を含み、昇順。
 */
export function segmentStarts(
    sortedTrips: TripOperationListDetailsDto[],
): number[] {
    const starts: number[] = [];
    sortedTrips.forEach((trip, i) => {
        if (i === 0 || isMidDepotBoundary(sortedTrips[i - 1], trip)) {
            starts.push(i);
        }
    });
    return starts;
}

/**
 * index を含む区切りの最初と最後の添字（両端を含む）。
 * index が範囲外（負・length 以上・空の並び）のときは { start: -1, end: -1 }。
 */
export function segmentRangeOf(
    sortedTrips: TripOperationListDetailsDto[],
    index: number,
): { start: number; end: number } {
    if (index < 0 || index >= sortedTrips.length) {
        return { start: -1, end: -1 };
    }
    let start = index;
    while (
        start > 0 &&
        !isMidDepotBoundary(sortedTrips[start - 1], sortedTrips[start])
    ) {
        start--;
    }
    let end = index;
    while (
        end < sortedTrips.length - 1 &&
        !isMidDepotBoundary(sortedTrips[end], sortedTrips[end + 1])
    ) {
        end++;
    }
    return { start, end };
}
