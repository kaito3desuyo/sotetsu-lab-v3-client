import { baseTripClassName } from 'src/app/shared/trip-class-base-name.util';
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

/** 種別名の選択肢。系統の「（…）」を落とした名前でまとめる。重複なし・一覧に出た順 */
export function tripClassNameOptions(trips: TripSummaryDto[]): string[] {
    return [...new Set(trips.map((t) => baseTripClassName(t.tripClassName)))];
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
            !filter.tripClassNames.includes(
                baseTripClassName(trip.tripClassName),
            )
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

/** 時間帯の選択肢（何時台）。0 時過ぎは 24・25 時台 */
export const ADMIN_TRIPS_HOUR_OPTIONS: readonly number[] = Array.from(
    { length: 22 },
    (_, i) => i + 4,
);

/** 時間帯の表記（「7〜9時台」「7時台以降」「9時台以前」） */
export function hourRangeLabel(from: number | null, to: number | null): string {
    if (from !== null && to !== null) {
        return from === to ? `${from}時台` : `${from}〜${to}時台`;
    }
    if (from !== null) return `${from}時台以降`;
    return `${to}時台以前`;
}

/** 要約の行に並べる、使っている条件の文。条件の欄の順に並べる */
export function adminTripsFilterLabels(
    filter: AdminTripsFilter,
    stationName: (stationId: string) => string,
): string[] {
    const labels: string[] = [];
    const tripNumber = filter.tripNumber.trim();
    if (tripNumber !== '') labels.push(tripNumber);
    const operationNumber = filter.operationNumber.trim();
    if (operationNumber !== '') labels.push(`運用 ${operationNumber}`);
    labels.push(...filter.tripClassNames);
    if (filter.firstStationId !== null) {
        labels.push(`始発 ${stationName(filter.firstStationId)}`);
    }
    if (filter.lastStationId !== null) {
        labels.push(`終着 ${stationName(filter.lastStationId)}`);
    }
    const hasHour = filter.fromHour !== null || filter.toHour !== null;
    const range = hasHour ? hourRangeLabel(filter.fromHour, filter.toHour) : '';
    if (filter.stopStationId !== null) {
        const name = stationName(filter.stopStationId);
        labels.push(hasHour ? `${name} ${range}` : `${name}に停車`);
    } else if (hasHour) {
        labels.push(`始発 ${range}`);
    }
    if (filter.group === 'multi') labels.push('2 本以上');
    if (filter.group === 'single') labels.push('1 本だけ');
    return labels;
}
