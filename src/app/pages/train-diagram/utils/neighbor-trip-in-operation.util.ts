import { TripDiagramLine } from './build-trip-diagram-line.util';
import { TripOperationRef } from './build-trip-operation-index.util';

/**
 * 選んだ列車と同じ運用の、前後の列車の tripId。
 * 今描いている線（lines）だけを、出発（minMinute）の昇順に並べて数える。
 * 端・運用なし・選んだ列車が描かれていないときは null。
 */
export function neighborTripInOperation(
    tripId: string,
    step: -1 | 1,
    index: ReadonlyMap<string, TripOperationRef>,
    lines: readonly TripDiagramLine[],
): string | null {
    const operationId = index.get(tripId)?.operationId;
    if (!operationId) {
        return null;
    }
    const sameOperation = lines
        .filter((line) => index.get(line.tripId)?.operationId === operationId)
        .sort((a, b) => a.minMinute - b.minMinute);
    const at = sameOperation.findIndex((line) => line.tripId === tripId);
    if (at < 0) {
        return null;
    }
    return sameOperation[at + step]?.tripId ?? null;
}
