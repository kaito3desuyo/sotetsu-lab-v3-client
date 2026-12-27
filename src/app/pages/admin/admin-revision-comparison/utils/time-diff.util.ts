import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';

/** 何が違うか。この順に並べる。「駅」は、片方にしか駅が無いこと */
export type TimeDiffName = '駅' | '時刻' | '番線' | '乗降' | '停車順';

export interface TimeDiffRow {
    stationId: string;
    previous: TimeDetailsDto | null;
    current: TimeDetailsDto | null;
    /** 違う内容の名前（片方に駅が無ければ「駅」）。differs は、これが空でないこと */
    names: TimeDiffName[];
    differs: boolean;
}

/** 同じ駅の前と新で、違う内容の名前（時刻・番線・乗降・停車順の順） */
function differenceNames(
    a: TimeDetailsDto,
    b: TimeDetailsDto,
    orderChanged: boolean,
): TimeDiffName[] {
    const names: TimeDiffName[] = [];
    if (
        a.arrivalDays !== b.arrivalDays ||
        a.arrivalTime !== b.arrivalTime ||
        a.departureDays !== b.departureDays ||
        a.departureTime !== b.departureTime
    ) {
        names.push('時刻');
    }
    if ((a.stopId ?? null) !== (b.stopId ?? null)) names.push('番線');
    if (a.pickupType !== b.pickupType || a.dropoffType !== b.dropoffType) {
        names.push('乗降');
    }
    if (orderChanged) names.push('停車順');
    return names;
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
        const names: TimeDiffName[] =
            cur === null
                ? ['駅']
                : differenceNames(
                      prev[i],
                      cur,
                      j !== undefined && j < furthest,
                  );
        const row: TimeDiffRow = {
            stationId: prev[i].stationId,
            previous: prev[i],
            current: cur,
            names,
            differs: names.length > 0,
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
            names: ['駅'],
            differs: true,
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
