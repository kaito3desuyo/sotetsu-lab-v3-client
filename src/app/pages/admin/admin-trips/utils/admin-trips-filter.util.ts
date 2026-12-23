import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';

/** 管理の列車の絞り込み条件。欄どうしは「かつ」、空は「すべて」 */
export interface AdminTripsFilter {
    tripNumber: string;
    operationNumber: string;
    tripClassNames: string[];
    firstStationId: string | null;
    lastStationId: string | null;
    stopStationId: string | null;
    fromHour: number | null;
    toHour: number | null;
    group: 'multi' | 'single' | null;
}

export const EMPTY_ADMIN_TRIPS_FILTER: AdminTripsFilter = {
    tripNumber: '',
    operationNumber: '',
    tripClassNames: [],
    firstStationId: null,
    lastStationId: null,
    stopStationId: null,
    fromHour: null,
    toHour: null,
    group: null,
};

/** `days` は 1 始まり（当日 1・翌日の 0 時過ぎ 2）。時は (days - 1) * 24 + HH。どちらかが null なら null */
export function tripHour(
    days: number | null,
    time: string | null,
): number | null {
    if (days === null || time === null) return null;
    return (days - 1) * 24 + Number(time.slice(0, 2));
}

/** 列車の運用番号。operationIds の順で、引けない id は飛ばす */
export function operationNumbersOf(
    trip: TripSummaryDto,
    operationNumbers: ReadonlyMap<string, string>,
): string[] {
    return trip.operationIds.flatMap((id) => {
        const n = operationNumbers.get(id);
        return n === undefined ? [] : [n];
    });
}

/** 種別名の選択肢。重複なし・一覧に出た順 */
export function tripClassNameOptions(trips: TripSummaryDto[]): string[] {
    return [...new Set(trips.map((t) => t.tripClassName))];
}

/** 始発駅／終着駅の選択肢。重複なし・null を除く */
export function stationIdOptions(
    trips: TripSummaryDto[],
    edge: 'first' | 'last',
): string[] {
    const ids = trips.map((t) =>
        edge === 'first' ? t.firstStationId : t.lastStationId,
    );
    return [...new Set(ids.filter((id): id is string => id !== null))];
}

export function isAdminTripsFilterActive(filter: AdminTripsFilter): boolean {
    return (
        filter.tripNumber.trim() !== '' ||
        filter.operationNumber.trim() !== '' ||
        filter.tripClassNames.length > 0 ||
        filter.firstStationId !== null ||
        filter.lastStationId !== null ||
        filter.stopStationId !== null ||
        filter.fromHour !== null ||
        filter.toHour !== null ||
        filter.group !== null
    );
}

/** 条件で絞る。並びは変えない。operationNumbers は運用の id → 番号 */
export function filterAdminTrips(
    trips: TripSummaryDto[],
    filter: AdminTripsFilter,
    operationNumbers: ReadonlyMap<string, string>,
): TripSummaryDto[] {
    const tripNumber = filter.tripNumber.trim().toLowerCase();
    const operationNumber = filter.operationNumber.trim().toLowerCase();
    const hasHour = filter.fromHour !== null || filter.toHour !== null;
    const useStation = filter.stopStationId !== null;

    return trips.filter((trip) => {
        if (
            tripNumber !== '' &&
            !trip.tripNumber.toLowerCase().includes(tripNumber)
        ) {
            return false;
        }
        if (
            operationNumber !== '' &&
            !operationNumbersOf(trip, operationNumbers).some((n) =>
                n.toLowerCase().includes(operationNumber),
            )
        ) {
            return false;
        }
        if (
            filter.tripClassNames.length > 0 &&
            !filter.tripClassNames.includes(trip.tripClassName)
        ) {
            return false;
        }
        if (
            filter.firstStationId !== null &&
            trip.firstStationId !== filter.firstStationId
        ) {
            return false;
        }
        if (
            filter.lastStationId !== null &&
            trip.lastStationId !== filter.lastStationId
        ) {
            return false;
        }
        if (hasHour) {
            const hour = useStation
                ? tripHour(trip.stationDays, trip.stationTime)
                : tripHour(trip.firstDays, trip.firstTime);
            if (hour === null) return false;
            if (filter.fromHour !== null && hour < filter.fromHour) {
                return false;
            }
            if (filter.toHour !== null && hour > filter.toHour) return false;
        }
        if (filter.group === 'multi' && trip.groupSize < 2) return false;
        if (filter.group === 'single' && trip.groupSize !== 1) return false;
        return true;
    });
}
