import {
    RevisionComparisonDto,
    RevisionGroupDto,
    RevisionGroupStatus,
} from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { tripHour } from '../../admin-trips/utils/admin-trips-filter.util';

export type RevisionRowStatus = RevisionGroupStatus | 'added';

export type RevisionRow =
    | { key: string; status: RevisionGroupStatus; group: RevisionGroupDto }
    | { key: string; status: 'added'; trip: TripSummaryDto };

export interface RevisionFilter {
    /** 空はすべて */
    statuses: RevisionRowStatus[];
    tripNumber: string;
    fromHour: number | null;
    toHour: number | null;
}

export const DEFAULT_REVISION_FILTER: RevisionFilter = {
    statuses: ['remaining', 'partial'],
    tripNumber: '',
    fromHour: null,
    toHour: null,
};

export const REVISION_STATUS_LABELS: Readonly<
    Record<RevisionRowStatus, string>
> = {
    remaining: '未入力',
    partial: '一部未入力',
    same: '入力済み（違いなし）',
    changed: '入力済み（違いあり）',
    dismissed: '入力しない',
    added: '新しい列車',
};

function summaryHour(trip: TripSummaryDto): number | null {
    return tripHour(trip.firstDays, trip.firstTime);
}

/** グループの始発の時。API が一番早い列車を先頭に置く */
function rowHour(row: RevisionRow): number | null {
    const trip =
        row.status === 'added' ? row.trip : row.group.trips[0]?.previous;
    return trip === undefined ? null : summaryHour(trip);
}

function rowStartKey(row: RevisionRow): number | null {
    const trip =
        row.status === 'added' ? row.trip : row.group.trips[0]?.previous;
    if (
        trip === undefined ||
        trip.firstDays === null ||
        trip.firstTime === null
    ) {
        return null;
    }
    // 時の単位では同じ時台の中が並ばないので、秒まで見る
    const [h, m, s] = trip.firstTime.split(':').map(Number);
    return ((trip.firstDays - 1) * 24 + h) * 3600 + m * 60 + (s ?? 0);
}

/** 始発の早い順。時刻なしは最後。同じ時刻は入力順（グループが先） */
export function buildRevisionRows(dto: RevisionComparisonDto): RevisionRow[] {
    const rows: RevisionRow[] = [
        ...dto.groups.map((group): RevisionRow => ({
            key: group.tripBlockId,
            status: group.status,
            group,
        })),
        ...dto.addedTrips.map((trip): RevisionRow => ({
            key: `added-${trip.tripId}`,
            status: 'added',
            trip,
        })),
    ];
    return rows
        .map((row, index) => ({ row, index, start: rowStartKey(row) }))
        .sort((a, b) => {
            if (a.start === null && b.start === null) return a.index - b.index;
            if (a.start === null) return 1;
            if (b.start === null) return -1;
            return a.start - b.start || a.index - b.index;
        })
        .map((x) => x.row);
}

function rowTripNumbers(row: RevisionRow): string[] {
    return row.status === 'added'
        ? [row.trip.tripNumber]
        : row.group.trips.map((t) => t.previous.tripNumber);
}

export function filterRevisionRows(
    rows: RevisionRow[],
    filter: RevisionFilter,
): RevisionRow[] {
    const number = filter.tripNumber.trim().toLowerCase();
    const hasHour = filter.fromHour !== null || filter.toHour !== null;
    return rows.filter((row) => {
        if (
            filter.statuses.length > 0 &&
            !filter.statuses.includes(row.status)
        ) {
            return false;
        }
        if (
            number !== '' &&
            !rowTripNumbers(row).some((n) => n.toLowerCase().includes(number))
        ) {
            return false;
        }
        if (hasHour) {
            const hour = rowHour(row);
            if (hour === null) return false;
            if (filter.fromHour !== null && hour < filter.fromHour)
                return false;
            if (filter.toHour !== null && hour > filter.toHour) return false;
        }
        return true;
    });
}

export function countRevisionRows(rows: RevisionRow[]): {
    remaining: number;
    partial: number;
    entered: number;
    dismissed: number;
    added: number;
} {
    const count = {
        remaining: 0,
        partial: 0,
        entered: 0,
        dismissed: 0,
        added: 0,
    };
    for (const row of rows) {
        if (row.status === 'same' || row.status === 'changed') count.entered++;
        else count[row.status]++;
    }
    return count;
}

export type RevisionListItem =
    | { kind: 'heading'; key: string; hour: number }
    | { kind: 'row'; key: string; row: RevisionRow };

/** 始発の時が変わる所に見出しを置く。時刻なしは前の見出しの下 */
export function buildRevisionListItems(
    rows: RevisionRow[],
): RevisionListItem[] {
    const items: RevisionListItem[] = [];
    let current: number | null = null;
    for (const row of rows) {
        const hour = rowHour(row);
        if (hour !== null && hour !== current) {
            current = hour;
            items.push({ kind: 'heading', key: `heading-${hour}`, hour });
        }
        items.push({ kind: 'row', key: row.key, row });
    }
    return items;
}

/** visible の中で key より後ろにある最初の「未入力」。無ければ null */
export function nextRemainingKey(
    visible: RevisionRow[],
    key: string,
): string | null {
    const index = visible.findIndex((r) => r.key === key);
    if (index < 0) return null;
    return (
        visible.slice(index + 1).find((r) => r.status === 'remaining')?.key ??
        null
    );
}

/** key が visible にあれば key。無ければ all の並びで後ろにあり、visible に残る最初の行。無ければ null */
export function anchorKey(
    all: RevisionRow[],
    visible: RevisionRow[],
    key: string,
): string | null {
    const visibleKeys = new Set(visible.map((r) => r.key));
    if (visibleKeys.has(key)) return key;
    const index = all.findIndex((r) => r.key === key);
    if (index < 0) return null;
    return (
        all.slice(index + 1).find((r) => visibleKeys.has(r.key))?.key ?? null
    );
}

/** 相手も対象外の印も無い前の列車 */
export function unresolvedTrips(group: RevisionGroupDto): TripSummaryDto[] {
    return group.trips
        .filter((pair) => pair.current === null && !pair.dismissed)
        .map((pair) => pair.previous);
}

/** 始発駅と始発の時刻が同じ列車。番号の書き方が違うだけの、同じ列車かもしれない。時刻の無い列車は比べない */
export function sameStartTrips(
    trip: TripSummaryDto,
    addedTrips: readonly TripSummaryDto[],
): TripSummaryDto[] {
    if (trip.firstStationId === null || trip.firstTime === null) return [];
    return addedTrips.filter(
        (added) =>
            added.tripDirection === trip.tripDirection &&
            added.firstStationId === trip.firstStationId &&
            added.firstDays === trip.firstDays &&
            added.firstTime === trip.firstTime,
    );
}
