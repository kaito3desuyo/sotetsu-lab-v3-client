import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';

export interface TimeDiffRow {
    stationId: string;
    previous: TimeDetailsDto | null;
    current: TimeDetailsDto | null;
    differs: boolean;
    /** 時刻などは同じでも、停車順が入れ替わっている（differs の理由の 1 つ） */
    orderChanged: boolean;
}

function sameTime(a: TimeDetailsDto, b: TimeDetailsDto): boolean {
    return (
        a.arrivalDays === b.arrivalDays &&
        a.arrivalTime === b.arrivalTime &&
        a.departureDays === b.departureDays &&
        a.departureTime === b.departureTime &&
        (a.stopId ?? null) === (b.stopId ?? null) &&
        a.pickupType === b.pickupType &&
        a.dropoffType === b.dropoffType
    );
}

/** 同じ駅が何度か出ても、出た順に対応させるための鍵 */
function occurrenceKeys(times: TimeDetailsDto[]): string[] {
    const seen = new Map<string, number>();
    return times.map((t) => {
        const n = seen.get(t.stationId) ?? 0;
        seen.set(t.stationId, n + 1);
        return `${t.stationId}#${n}`;
    });
}

/**
 * 前の停車順を土台に、新しい側にだけある駅は新しい側で 1 つ前に停まる駅の直後へ入れる。
 * 時刻は届いた文字列のまま比べる
 */
export function buildTimeDiffRows(
    previous: TimeDetailsDto[],
    current: TimeDetailsDto[],
): TimeDiffRow[] {
    const prev = [...previous].sort((a, b) => a.stopSequence - b.stopSequence);
    const curr = [...current].sort((a, b) => a.stopSequence - b.stopSequence);
    const currKeys = occurrenceKeys(curr);
    const currByKey = new Map(currKeys.map((k, i) => [k, i]));
    const matched = new Set<number>();

    const rows: TimeDiffRow[] = [];
    const rowOfCurrent = new Map<number, TimeDiffRow>();
    // 新しい側での位置が、これまでの対応した駅より前なら順が入れ替わっている
    let furthest = -1;
    occurrenceKeys(prev).forEach((key, i) => {
        const j = currByKey.get(key);
        const cur = j === undefined ? null : curr[j];
        const orderChanged = j !== undefined && j < furthest;
        const row: TimeDiffRow = {
            stationId: prev[i].stationId,
            previous: prev[i],
            current: cur,
            differs:
                cur === null ||
                j === undefined ||
                orderChanged ||
                !sameTime(prev[i], cur),
            orderChanged,
        };
        rows.push(row);
        if (j !== undefined) {
            matched.add(j);
            rowOfCurrent.set(j, row);
            furthest = Math.max(furthest, j);
        }
    });

    curr.forEach((cur, j) => {
        if (matched.has(j)) return;
        const row: TimeDiffRow = {
            stationId: cur.stationId,
            previous: null,
            current: cur,
            differs: true,
            orderChanged: false,
        };
        const before = j === 0 ? undefined : rowOfCurrent.get(j - 1);
        // 先頭より前の駅は j = 0 のときだけ。続く駅は直前に入れた行の後ろへ付く
        const at = before === undefined ? 0 : rows.indexOf(before) + 1;
        rows.splice(at, 0, row);
        rowOfCurrent.set(j, row);
    });
    return rows;
}

/** 時刻の表に出ない違い。['種別', '入庫', '出庫'] のうち違うもの */
export function tripAttributeDiffs(
    previous: TripDetailsDto,
    current: TripDetailsDto,
): string[] {
    const diffs: string[] = [];
    if (previous.tripClassId !== current.tripClassId) diffs.push('種別');
    if (previous.depotIn !== current.depotIn) diffs.push('入庫');
    if (previous.depotOut !== current.depotOut) diffs.push('出庫');
    return diffs;
}
