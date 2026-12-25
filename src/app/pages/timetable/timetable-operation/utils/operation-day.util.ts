import { segmentRangeOf, segmentStarts } from 'src/app/core/utils/mid-depot';
import { toServiceSeconds } from 'src/app/core/utils/railway-day';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { OperationItineraryLinkDto } from 'src/app/libs/operation/usecase/dtos/operation-itinerary-link.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { TripOperationListDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';
import {
    formatClock,
    toZeroBasedDays,
} from '../../timetable-formation/utils/formation-display.util';

export type OperationDayRow =
    | {
          kind: 'trip';
          trip: TripOperationListDetailsDto;
          /** その列車を走った編成。分からなければ null */
          formationNumber: string | null;
          /** 推し量り（持ち越しの目撃・time-cross-section）なら true。「?」を付ける */
          inferred: boolean;
          /** この列車で見た目撃の時刻（ISO・時刻順） */
          sightingTimes: string[];
      }
    | { kind: 'depot'; label: 'out' | 'in'; stationId: string; time: string }
    | { kind: 'swap'; sightingTime: string; toFormationNumber: string }
    /** 車両が from の運用から to の運用へ移る所。どちらかがこの運用 */
    | { kind: 'transfer'; from: string; to: string; stationId: string };

export interface OperationDayInput {
    /** 見ている運用（その日のダイヤの運用 ID） */
    operationId: string;
    /** 営業日 'yyyy-MM-dd'。ダイヤの形では null（編成を決めない） */
    baseDate: string | null;
    trips: OperationTripsDto;
    /** その営業日の全目撃（includeCarriedOver=true で取ったもの） */
    sightings: OperationSightingDetailsDto[];
    formationNumberById: Record<string, string>;
    /** 今日で、この運用に今日の目撃が無いときの time-cross-section の編成番号。それ以外は null */
    inferredFormationNumber: string | null;
    /** inferredFormationNumber を取ったときの検索の時刻（鉄道日の 0 時からの秒）。無ければ最初の区切りに当てる */
    inferredAtSeconds?: number | null;
    /** そのダイヤの、運番が変わるつながり（区間ごと）。無ければ運番変更の行を出さない */
    links?: OperationItineraryLinkDto[];
}

function startSeconds(t: TripOperationListDetailsDto): number {
    const s = t.startTime;
    const v = toServiceSeconds(
        toZeroBasedDays(s?.departureDays),
        s?.departureTime,
    );
    return Number.isNaN(v)
        ? toServiceSeconds(toZeroBasedDays(s?.arrivalDays), s?.arrivalTime)
        : v;
}

function endSeconds(t: TripOperationListDetailsDto): number {
    const e = t.endTime;
    const v = toServiceSeconds(toZeroBasedDays(e?.arrivalDays), e?.arrivalTime);
    return Number.isNaN(v)
        ? toServiceSeconds(toZeroBasedDays(e?.departureDays), e?.departureTime)
        : v;
}

/** 持ち越し（引き継ぎ）の目撃か。api は引き継ぎに sightedAsOperation、写しに carriedFromSightingId を付ける */
const isCarried = (s: OperationSightingDetailsDto): boolean =>
    !!s.sightedAsOperation || !!s.carriedFromSightingId;

/**
 * 運用の 1 日の列車の並びと、列車ごとに走った編成を組み立てる
 * （設計書「列車ごとの編成の決め方」）。
 * - 目撃した時刻を含む列車から、その目撃の編成が走ったとする。列車と列車の間なら次の列車から。
 * - 途中入出庫の区切りごとに、編成は不明から数え直す。持ち越し・time-cross-section の推し量りは、
 *   検索の時刻から選んだ区切り（車庫にいる間は入庫の前の区切り）にだけ当てる。
 * - 最初の目撃より前は、持ち越しの目撃 → time-cross-section の順で推し量る（inferred）。
 *   出庫のあとの区切りでは、最初の目撃の列車より前も、その編成の推定として出庫の列車からさかのぼって出す。
 * - 続く 2 つの目撃で編成が違えば、後の編成が走る最初の列車の前に swap の行を入れる。
 * - 並べるのはこの運用の列車だけ。車両が別の運用へ移る列車のあとと、別の運用から戻ってくる列車の前に
 *   transfer の行を入れる（出庫・入庫の行より外側）。
 */
export function buildOperationDay(input: OperationDayInput): OperationDayRow[] {
    const trips = [...input.trips.trips].sort(
        (a, b) => startSeconds(a) - startSeconds(b),
    );
    if (trips.length === 0) return [];

    const numberOf = (formationId: string): string | null =>
        input.formationNumberById[formationId] ?? null;
    const byTime = (
        a: OperationSightingDetailsDto,
        b: OperationSightingDetailsDto,
    ): number => Date.parse(a.sightingTime) - Date.parse(b.sightingTime);

    const valid =
        input.baseDate === null
            ? []
            : input.sightings.filter(
                  (s) => s.operationId === input.operationId && !s.invalidation,
              );
    const carried = valid.filter(isCarried).sort(byTime);
    const direct = valid.filter((s) => !isCarried(s)).sort(byTime);

    // 同日引き継ぎの写しのうち、写した枠の始まりが分かるもの。その枠の最初の列車から当てる
    const placed = carried.filter((s) => s.carriedRunStartSeconds != null);
    // 枠の分からない持ち越し（前日からの引き継ぎ・枠の始まりを返さない古い api の写し）は、最初の列車からの推し量りにする。
    // 編成が食い違うものが 2 件以上あれば、どの枠のものか分からないので使わない
    const unplaced = carried.filter((s) => s.carriedRunStartSeconds == null);
    const unplacedAgree = new Set(unplaced.map((s) => s.formationId)).size <= 1;
    const lastCarried = unplacedAgree ? unplaced.at(-1) : undefined;
    type Current = {
        formationId: string | null;
        number: string | null;
        inferred: boolean;
    };
    const blank: Current = { formationId: null, number: null, inferred: false };
    let current: Current = blank;

    // 持ち越し（枠の分からない写し）と time-cross-section の推し量りは、検索の時刻を含む区切りにだけ当てる
    // （検索の時刻が無ければ最初の区切り）
    const starts = new Set(segmentStarts(trips));
    // 鉄道日の 0 時からの秒 sec を含む列車の添字（終わりが sec より後の最初の列車。無ければ最後）
    const tripIndexAt = (sec: number): number => {
        const i = trips.findIndex((t) => sec < endSeconds(t));
        return i >= 0 ? i : trips.length - 1;
    };
    // 検索の時刻に当てる列車の添字（api の pickAt と同じ）。出ている列車のうち最後に出たもの。
    // 車庫にいる間は入庫の列車（入庫の前の区切り）、最初の列車より前なら最初の列車。目撃の tripIndexAt とは境目が違う
    const tripIndexAtSearchTime = (sec: number): number => {
        let idx = 0;
        trips.forEach((t, i) => {
            if (startSeconds(t) <= sec) idx = i;
        });
        return idx;
    };
    const inferredAt = input.inferredAtSeconds;
    const inferTargetStart = ((): number => {
        if (inferredAt == null) return 0;
        const { start } = segmentRangeOf(
            trips,
            tripIndexAtSearchTime(inferredAt),
        );
        return start >= 0 ? start : 0;
    })();
    const inferredInitial: Current = lastCarried
        ? {
              formationId: lastCarried.formationId,
              number: numberOf(lastCarried.formationId),
              inferred: true,
          }
        : input.baseDate !== null && input.inferredFormationNumber
          ? {
                formationId: null,
                number: input.inferredFormationNumber,
                inferred: true,
            }
          : blank;

    // 目撃ごとに、その目撃の編成が走り始める列車の添字（tripIndexAt と同じ）
    const baseMs = Date.parse(`${input.baseDate}T00:00:00+09:00`);
    const startIndexOf = (s: OperationSightingDetailsDto): number => {
        const sec = (Date.parse(s.sightingTime) - baseMs) / 1000;
        return tripIndexAt(sec);
    };
    const directAt = new Map<number, OperationSightingDetailsDto[]>();
    for (const s of direct) {
        const i = startIndexOf(s);
        directAt.set(i, [...(directAt.get(i) ?? []), s]);
    }

    // 写しごとに、写した枠の最初の列車の添字（枠の始まり以降に出る最初の列車。始まりの秒は api と同じ鉄道日の 0 時から）
    const copyAt = new Map<number, OperationSightingDetailsDto>();
    for (const s of placed) {
        const i = trips.findIndex(
            (t) => startSeconds(t) >= (s.carriedRunStartSeconds ?? 0),
        );
        if (i >= 0) copyAt.set(i, s);
    }

    // この運用の区間ごとの、運番が変わるつながり
    const ownNumber = input.trips.operation.operationNumber;
    const linkOf = new Map(
        (input.links ?? [])
            .filter((l) => l.operationId === input.operationId)
            .map((l) => [l.tripOperationListId, l]),
    );

    // 区間（区切りの始まり、または運番変更で車両が入ってきた列車から、車両が出ていく列車か区切りの終わりまで）ごとに、
    // 最初の直接の目撃の編成。区間の始まりから目撃の列車の手前まで、この編成の推定で出す。
    // 当てる始まりは、目撃の列車の手前でいちばん近い「運番変更で入ってきた列車」（無ければ区切りの始まり）。
    // 目撃の列車自身が入ってきた列車なら当てない。途中に車両が出ていく列車があれば、その先は別の区間なので当てない。
    // キーは当て始める列車の添字
    const leadOf = new Map<number, OperationSightingDetailsDto>();
    // さかのぼって当てる範囲（当て始める列車から目撃の列車の手前まで）の添字。この範囲では写しを使わない
    const leadRange = new Set<number>();
    for (const i of [...directAt.keys()].sort((a, b) => a - b)) {
        if (linkOf.get(trips[i].tripOperationListId)?.previous) continue;
        const { start: segStart } = segmentRangeOf(trips, i);
        let from = segStart;
        for (let k = i - 1; k >= segStart; k--) {
            const l = linkOf.get(trips[k].tripOperationListId);
            if (l?.next) {
                from = i;
                break;
            }
            if (l?.previous) {
                from = k;
                break;
            }
        }
        if (from === i) continue;
        const lead = directAt.get(i)?.[0];
        if (lead && !leadOf.has(from)) {
            leadOf.set(from, lead);
            for (let k = from; k < i; k++) leadRange.add(k);
        }
    }

    let lastDirectFormationId: string | null = null;
    const rows: OperationDayRow[] = [];
    trips.forEach((trip, i) => {
        // 途中入出庫を越えたら、走った編成をいったん不明に戻す
        if (starts.has(i)) {
            lastDirectFormationId = null;
            current =
                i === inferTargetStart && inferredInitial !== blank
                    ? inferredInitial
                    : blank;
        } else if (linkOf.get(trip.tripOperationListId)?.previous) {
            // 運番変更で車両が入ってきた。前の列車の編成とは別の車両なので、ここから決め直す
            current = blank;
        }
        // 目撃より前は、区間の最初の直接の目撃の編成を推定で出す（持ち越し・time-cross-section より先）
        const lead = leadOf.get(i);
        if (lead) {
            current = {
                formationId: lead.formationId,
                number: numberOf(lead.formationId),
                inferred: true,
            };
        }
        // 写しは推し量りなので swap に数えない。同じ列車に直接の目撃があれば、下でそちらに替わる
        // さかのぼる範囲では、同じ区間の直接の目撃の編成（lead）を写しより先にする
        const copy = leadRange.has(i) ? undefined : copyAt.get(i);
        if (copy) {
            current = {
                formationId: copy.formationId,
                number: numberOf(copy.formationId),
                inferred: true,
            };
        }
        const here = directAt.get(i) ?? [];
        for (const s of here) {
            const number = numberOf(s.formationId);
            if (
                lastDirectFormationId !== null &&
                s.formationId !== lastDirectFormationId &&
                number
            ) {
                rows.push({
                    kind: 'swap',
                    sightingTime: s.sightingTime,
                    toFormationNumber: number,
                });
            }
            lastDirectFormationId = s.formationId;
            current = { formationId: s.formationId, number, inferred: false };
        }
        const link = linkOf.get(trip.tripOperationListId);
        if (link?.previous) {
            rows.push({
                kind: 'transfer',
                from: link.previous.operationNumber,
                to: ownNumber,
                stationId: link.previous.stationId,
            });
        }
        if (trip.trip?.depotOut) {
            rows.push({
                kind: 'depot',
                label: 'out',
                stationId: trip.startStationId ?? '',
                time: formatClock(
                    trip.startTime?.departureDays,
                    trip.startTime?.departureTime ?? '00:00:00',
                ),
            });
        }
        rows.push({
            kind: 'trip',
            trip,
            formationNumber: current.number,
            inferred: current.inferred,
            sightingTimes: here.map((s) => s.sightingTime),
        });
        if (trip.trip?.depotIn) {
            rows.push({
                kind: 'depot',
                label: 'in',
                stationId: trip.endStationId ?? '',
                time: formatClock(
                    trip.endTime?.arrivalDays,
                    trip.endTime?.arrivalTime ?? '00:00:00',
                ),
            });
        }
        if (link?.next) {
            rows.push({
                kind: 'transfer',
                from: ownNumber,
                to: link.next.operationNumber,
                stationId: link.next.stationId,
            });
            // 車両が出ていった。次に運番変更で入ってくるまで、この編成は出さない
            current = blank;
            lastDirectFormationId = null;
        }
    });
    return rows;
}
