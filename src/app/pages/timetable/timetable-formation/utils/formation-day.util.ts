import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import {
    ItineraryLinkEndDto,
    OperationItineraryLinkDto,
} from 'src/app/libs/operation/usecase/dtos/operation-itinerary-link.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { TripOperationListDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-operation-list-details.dto';
import { toServiceSeconds } from 'src/app/core/utils/railway-day';
import {
    isMidDepotBoundary,
    segmentRangeOf,
} from 'src/app/core/utils/mid-depot';
import { formatClock, toZeroBasedDays } from './formation-display.util';

/** 運用を何で決めたか（画面で出し分けるときの材料） */
export type FormationDayBasis =
    'sighting' | 'transfer' | 'circulated' | 'carried-over' | 'unknown';

export type FormationDayRow =
    | {
          kind: 'trip';
          trip: TripOperationListDetailsDto;
          operationId: string;
          operationNumber: string;
          /** 過ぎた扱い（薄く出し、走行中にしない）の印。「?」は inferred */
          estimated: boolean;
          /** 直接の目撃に裏付けられない列車。運用番号の札に「?」を付ける */
          inferred: boolean;
          /** 同日引き継ぎの目撃で運用が決まった列車 */
          carriedOver: boolean;
          /** この列車で見た、この編成の目撃の時刻（ISO・時刻順）。列車の行に「目撃 HH:mm」と出す */
          sightingTimes: string[];
      }
    | { kind: 'depot'; label: 'out' | 'in'; stationId: string; time: string }
    | { kind: 'transfer'; from: string; to: string; stationId: string }
    | {
          kind: 'swap';
          sightingTime: string;
          /** 移った先の運用番号。null なら運用は変わらず、編成だけが入れ替わった（「X から差し替え」の行） */
          toOperationNumber: string | null;
          /** 移った先の区切りで、自分より前に目撃された別の編成のうち一番新しいものの編成番号 */
          fromFormationNumber: string | null;
      }
    | {
          kind: 'unknown';
          lastOperationNumber: string;
          evictedBy: { formationNumber: string; sightingTime: string };
      };

export interface FormationDayInput {
    formationId: string;
    /** 営業日 'yyyy-MM-dd'。ISO の目撃時刻とダイヤの時刻（24 時超え）を同じ軸で比べるのに使う */
    baseDate: string;
    /** その営業日の全編成の目撃 */
    sightings: OperationSightingDetailsDto[];
    /** 目撃が無いときの time-cross-section の運用 */
    firstOperationId: string | null;
    /**
     * firstOperationId を引いた検索の時刻（今日は今、明日は 12:00。鉄道日の 0 時からの秒）。
     * その時刻を含む区切りだけを出す。無ければ最初の区切り
     */
    firstOperationAtSeconds?: number | null;
    tripsByOperationId: Record<string, OperationTripsDto>;
    links: OperationItineraryLinkDto[];
    /** formationId → 編成番号。目撃の一覧は編成を付けて返さないので、不明の行の番号はここから引く */
    formationNumberById?: Record<string, string>;
}

type TripEntry = {
    type: 'trip';
    trip: TripOperationListDetailsDto;
    operationId: string;
    estimated: boolean;
    /** 直接の目撃に裏付けられない列車（「?」を付ける） */
    inferred: boolean;
    /** この編成の直接の目撃が付いた列車 */
    direct: boolean;
    carriedOver: boolean;
    sightingTimes: string[];
};
type PathEntry =
    | TripEntry
    | { type: 'transfer'; from: string; to: string; stationId: string }
    | {
          type: 'swap';
          sightingTime: string;
          toOperationNumber: string | null;
          fromFormationNumber: string | null;
      }
    | {
          type: 'unknown';
          lastOperationNumber: string;
          evictedBy: { formationNumber: string; sightingTime: string };
      };

/** 時刻順に並べた 1 つの運用の列車 */
type Sorted = TripOperationListDetailsDto[];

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

/** 目撃が決める運用。引き継ぎの目撃でも `operationId` を使う（`sightedAsOperation` は引き継ぎの印） */
function effectiveOperationId(s: OperationSightingDetailsDto): string {
    return s.operationId;
}

/**
 * 同日引き継ぎの写し（api が `carriedFromSightingId` に元の目撃の id を付けて返す）のうち、元の目撃が同じ一覧にあるものを捨てる。
 * 写しは元と同じ時刻・同じ編成で運用だけが違うので、残すと同じ時刻に 2 つの運用で見たことになる。
 * 元の目撃が無い写しだけが、引き継ぎで運用を決める材料になる
 */
export function dropCarriedCopies<
    T extends Pick<
        OperationSightingDetailsDto,
        'operationSightingId' | 'carriedFromSightingId'
    >,
>(sightings: T[]): T[] {
    const ids = new Set(sightings.map((s) => s.operationSightingId));
    return sightings.filter(
        (s) => !s.carriedFromSightingId || !ids.has(s.carriedFromSightingId),
    );
}

/** 時刻を含む列車が無い（-1）ときは、最後の列車の添字（length - 1）にする。空なら 0 */
function lastIfNone(index: number, length: number): number {
    return index >= 0 ? index : Math.max(0, length - 1);
}

function build(
    input: FormationDayInput,
    missing: Set<string>,
): FormationDayRow[] {
    const baseMs = Date.parse(`${input.baseDate}T00:00:00+09:00`);
    const sightingSeconds = (s: OperationSightingDetailsDto): number =>
        (Date.parse(s.sightingTime) - baseMs) / 1000;

    const sortedCache = new Map<string, Sorted | null>();
    /** 運用の列車を時刻順にしたもの。まだ取得していなければ null（missing に記録する） */
    const tripsOf = (operationId: string): Sorted | null => {
        if (sortedCache.has(operationId)) {
            return sortedCache.get(operationId) ?? null;
        }
        const dto = input.tripsByOperationId[operationId];
        if (!dto) {
            missing.add(operationId);
            sortedCache.set(operationId, null);
            return null;
        }
        const sorted = [...dto.trips].sort(
            (a, b) => startSeconds(a) - startSeconds(b),
        );
        sortedCache.set(operationId, sorted);
        return sorted;
    };
    const numberOf = (operationId: string): string =>
        input.tripsByOperationId[operationId]?.operation?.operationNumber ?? '';

    const nextByTol = new Map<string, ItineraryLinkEndDto>();
    const previousByTol = new Map<string, ItineraryLinkEndDto>();
    for (const l of input.links) {
        if (l.next) nextByTol.set(l.tripOperationListId, l.next);
        if (l.previous) previousByTol.set(l.tripOperationListId, l.previous);
    }

    const tripEntry = (
        trip: TripOperationListDetailsDto,
        operationId: string,
    ): TripEntry => ({
        type: 'trip',
        trip,
        operationId,
        estimated: false,
        inferred: false,
        direct: false,
        carriedOver: false,
        sightingTimes: [],
    });

    /**
     * 目撃の時刻 sec を結び付ける列車（終わりが sec より後の最初の列車）の添字。無ければ -1。
     * 着いた分ちょうどの目撃は次の列車に付ける（api の pickForSighting・運用別時刻表と同じ）
     */
    const indexContaining = (list: Sorted, sec: number): number =>
        list.findIndex((t) => sec < endSeconds(t));

    /**
     * 検索の時刻 sec に当てる列車の添字（api の pickAt と同じ）。出ている列車のうち、最後に出たもの。
     * 車庫にいる間は入庫の列車、最初の列車より前なら最初の列車になる
     */
    const indexAtSearchTime = (list: Sorted, sec: number): number => {
        let idx = 0;
        list.forEach((t, i) => {
            if (startSeconds(t) <= sec) idx = i;
        });
        return idx;
    };

    /**
     * operationId の anchorIdx 番目の列車に着いた編成が、その運用の中でどこから入ったかを、
     * 運番変更の previous をさかのぼって求める。
     * 戻り値の startIdx はその運用での開始位置、prefix はそれより前に走った列車と運番変更の帯。
     */
    const lead = (
        operationId: string,
        anchorIdx: number,
        seen: Set<string>,
    ): { startIdx: number; prefix: PathEntry[] } => {
        const list = tripsOf(operationId);
        if (!list) return { startIdx: 0, prefix: [] };
        const anchor = Math.min(anchorIdx, list.length - 1);
        // 途中入出庫の区切りの始まりより前は、同じ編成の走りではないので見ない
        const segStart = Math.max(0, segmentRangeOf(list, anchor).start);
        let j = -1;
        for (let i = anchor; i >= segStart; i--) {
            if (previousByTol.has(list[i].tripOperationListId)) {
                j = i;
                break;
            }
        }
        if (j < 0) return { startIdx: segStart, prefix: [] };
        const entryTol = list[j].tripOperationListId;
        const prev = previousByTol.get(entryTol);
        if (!prev) return { startIdx: segStart, prefix: [] };
        if (seen.has(entryTol)) return { startIdx: j, prefix: [] };
        seen.add(entryTol);
        const prevList = tripsOf(prev.operationId);
        const pi = prevList
            ? prevList.findIndex(
                  (t) => t.tripOperationListId === prev.tripOperationListId,
              )
            : -1;
        if (!prevList || pi < 0) return { startIdx: j, prefix: [] };
        const sub = lead(prev.operationId, pi, seen);
        // さかのぼる先の運用で、別の編成が直接目撃された列車があれば、そこへは入らない（その列車は別の編成のもの）
        const otherSighted = valid.some((o) => {
            if (
                !isDirect(o) ||
                o.formationId === input.formationId ||
                effectiveOperationId(o) !== prev.operationId
            ) {
                return false;
            }
            const k = indexContaining(prevList, sightingSeconds(o));
            return k >= sub.startIdx && k <= pi;
        });
        if (otherSighted) return { startIdx: j, prefix: [] };
        return {
            startIdx: j,
            prefix: [
                ...sub.prefix,
                ...prevList
                    .slice(sub.startIdx, pi + 1)
                    .map((t) => tripEntry(t, prev.operationId)),
                {
                    type: 'transfer',
                    from: numberOf(prev.operationId) || prev.operationNumber,
                    to: numberOf(operationId),
                    stationId: prev.stationId,
                },
            ],
        };
    };

    /** 前日からの引き継ぎ・写しでない、直接の目撃か */
    const isDirect = (s: OperationSightingDetailsDto): boolean =>
        !s.sightedAsOperation && !s.carriedFromSightingId;

    /**
     * operationId の depotIdx 番目（入庫の列車）のあと、次の区切りへ推定で続けてよいか。
     * 次の区切りは、出庫の列車から運番変更をたどった車両の行程（途中入出庫の区切りか運用の最後まで）で数える（api と同じ）。
     * 行程に直接の目撃（編成は問わない）が無く、この編成の直接の目撃が、
     * 入庫の列車の終わりから行程の最後の列車の終わりまでの間に行程の外で無いときだけ続ける
     */
    const canContinuePastDepot = (opId: string, depotIdx: number): boolean => {
        const list = tripsOf(opId);
        if (!list) return false;
        const seg = segmentRangeOf(list, depotIdx + 1);
        if (seg.start < 0) return false;
        const tolIds = new Set<string>();
        let lastEnd = endSeconds(list[depotIdx + 1]);
        let curList: Sorted | null = list;
        let curIdx = depotIdx + 1;
        while (curList && curIdx < curList.length) {
            const t = curList[curIdx];
            if (tolIds.has(t.tripOperationListId)) break;
            tolIds.add(t.tripOperationListId);
            lastEnd = endSeconds(t);
            const nx = nextByTol.get(t.tripOperationListId);
            if (nx) {
                const nl = tripsOf(nx.operationId);
                const ni = nl
                    ? nl.findIndex(
                          (x) =>
                              x.tripOperationListId === nx.tripOperationListId,
                      )
                    : -1;
                if (!nl || ni < 0) break;
                curList = nl;
                curIdx = ni;
                continue;
            }
            if (
                curIdx + 1 >= curList.length ||
                isMidDepotBoundary(t, curList[curIdx + 1])
            ) {
                break;
            }
            curIdx++;
        }
        const inItinerary = (o: OperationSightingDetailsDto): boolean => {
            const oid = effectiveOperationId(o);
            const l = oid === null ? null : tripsOf(oid);
            if (!l) return false;
            const k = indexContaining(l, sightingSeconds(o));
            return k >= 0 && tolIds.has(l[k].tripOperationListId);
        };
        const direct = valid.filter(isDirect);
        if (direct.some((o) => inItinerary(o))) return false;
        const from = endSeconds(list[depotIdx]);
        return !direct.some((o) => {
            const sec = sightingSeconds(o);
            return (
                o.formationId === input.formationId &&
                sec >= from &&
                sec <= lastEnd &&
                !inItinerary(o)
            );
        });
    };

    /**
     * operationId の startIdx 番目から、運番変更をたどって path に足す。
     * 運番変更が無く次が出庫の列車なら、次の区切りに直接の目撃が無いかぎり出庫の列車から推定で続け、あれば（`canContinuePastDepot`）その入庫で止める（途中入出庫の区切り）
     */
    const walk = (
        path: PathEntry[],
        operationId: string,
        startIdx: number,
    ): void => {
        const visited = new Set(
            path.flatMap((e) =>
                e.type === 'trip' ? [e.trip.tripOperationListId] : [],
            ),
        );
        let opId = operationId;
        let idx = startIdx;
        for (;;) {
            const list = tripsOf(opId);
            if (!list) return;
            let next: ItineraryLinkEndDto | undefined;
            for (let i = idx; i < list.length; i++) {
                const tol = list[i];
                if (visited.has(tol.tripOperationListId)) return;
                visited.add(tol.tripOperationListId);
                const entry = tripEntry(tol, opId);
                path.push(entry);
                next = nextByTol.get(tol.tripOperationListId);
                if (next) break;
                // 運番変更が無く、次が出庫の列車なら、次の区切りに直接の目撃が無いときだけ続け、あるならここで止める
                if (
                    i + 1 < list.length &&
                    isMidDepotBoundary(tol, list[i + 1])
                ) {
                    if (!canContinuePastDepot(opId, i)) return;
                }
            }
            if (!next || visited.has(next.tripOperationListId)) return;
            const nextList = tripsOf(next.operationId);
            if (!nextList) return;
            const ni = nextList.findIndex(
                (t) => t.tripOperationListId === next.tripOperationListId,
            );
            if (ni < 0) return;
            path.push({
                type: 'transfer',
                from: numberOf(opId),
                to: numberOf(next.operationId) || next.operationNumber,
                stationId: next.stationId,
            });
            opId = next.operationId;
            idx = ni;
        }
    };

    /** 引き継ぎの目撃で運用が決まった列車に印を付ける（path の from 番目から） */
    const markCarriedOver = (
        path: PathEntry[],
        from: number,
        s: OperationSightingDetailsDto,
    ): void => {
        if (!s.sightedAsOperation) return;
        for (const e of path.slice(from)) {
            if (e.type === 'trip') e.carriedOver = true;
        }
    };

    /** path の末尾に残った運番変更の帯（行き先の列車を切り落としたあとのもの）を外す */
    const trimTrailingTransfers = (path: PathEntry[]): void => {
        while (path.length > 0 && path[path.length - 1].type === 'transfer') {
            path.pop();
        }
    };

    /** 区間ごと切った結果、path の末尾に残った差し替えの行（切った区間への差し替え）を外す */
    const trimTrailingSwap = (path: PathEntry[]): void => {
        if (path.length > 0 && path[path.length - 1].type === 'swap') {
            path.pop();
        }
    };

    /** path の中で、sec を含む列車の添字。無ければ -1 */
    const pathIndexContaining = (path: PathEntry[], sec: number): number =>
        path.findIndex((e) => e.type === 'trip' && sec < endSeconds(e.trip));

    const usable = (s: OperationSightingDetailsDto): boolean =>
        !s.invalidation &&
        !!s.sightingTime &&
        !Number.isNaN(Date.parse(s.sightingTime)) &&
        effectiveOperationId(s) !== null;
    const valid = dropCarriedCopies(input.sightings).filter(usable);
    const own = valid
        .filter((s) => s.formationId === input.formationId)
        .sort((a, b) => sightingSeconds(a) - sightingSeconds(b));

    /** 追い出した目撃から「不明」の中身を作る */
    const unknownOf = (
        evictor: OperationSightingDetailsDto,
    ): Extract<PathEntry, { type: 'unknown' }> => {
        // 追い出した目撃は、その時刻にこの編成がたどっている運用で見ている（運番変更の先もある）
        const evictedOpId = effectiveOperationId(evictor);
        return {
            type: 'unknown',
            lastOperationNumber:
                numberOf(evictedOpId) ||
                evictor.operation?.operationNumber ||
                evictor.sightedAsOperation?.operationNumber ||
                '',
            evictedBy: {
                formationNumber:
                    evictor.formation?.formationNumber ??
                    input.formationNumberById?.[evictor.formationId] ??
                    '',
                sightingTime: evictor.sightingTime,
            },
        };
    };
    /** 別の編成の有効な目撃のうち、from 秒より後・to 秒より前で、その時刻に path がたどる列車と同じ運用のもの（いちばん早い） */
    const findEvictor = (
        path: PathEntry[],
        fromSec: number,
        toSec: number,
    ): OperationSightingDetailsDto | undefined =>
        valid
            .filter((s) => {
                const sec = sightingSeconds(s);
                // 写し・引き継ぎは実際に見た目撃ではないので、追い出しに数えない（api と同じ）
                return (
                    isDirect(s) &&
                    s.formationId !== input.formationId &&
                    sec > fromSec &&
                    sec < toSec
                );
            })
            .sort((a, b) => sightingSeconds(a) - sightingSeconds(b))
            .find((s) => {
                const at = pathIndexContaining(path, sightingSeconds(s));
                return (
                    at >= 0 &&
                    (path[at] as TripEntry).operationId ===
                        effectiveOperationId(s)
                );
            });

    /**
     * operationId の anchorIdx 番目の列車と同じ区切りで、sec 秒より前に目撃された別の編成のうち、一番新しい目撃。
     * 区切りは途中入出庫で分ける（出庫の前の別の編成は、入れ替わりの前触れでない）。
     * 運番変更（previous）で入る運用では、入った列車より前の区間も数えない（lead の startIdx を下限にする）。
     * 入庫の列車の着く分ちょうど以後・出庫の前の目撃は、indexContaining により次の区切りの出庫の列車に数える。
     * 前日からの引き継ぎ（sightedAsOperation・写し）は数えない。直接の目撃だけが差し替えの前の編成になる。
     * 同じ時刻の別の編成は、先とも後とも言えないので数えない
     */
    const latestOtherBefore = (
        operationId: string,
        anchorIdx: number,
        sec: number,
    ): OperationSightingDetailsDto | undefined => {
        const list = tripsOf(operationId);
        if (!list) return undefined;
        const seg = segmentRangeOf(list, anchorIdx);
        if (seg.start < 0) return undefined;
        const candidates = valid.filter(
            (o) =>
                o.formationId !== input.formationId &&
                !o.sightedAsOperation &&
                !o.carriedFromSightingId &&
                effectiveOperationId(o) === operationId &&
                sightingSeconds(o) < sec,
        );
        if (candidates.length === 0) return undefined;
        const lower = Math.max(
            seg.start,
            lead(operationId, anchorIdx, new Set()).startIdx,
        );
        return candidates
            .filter((o) => {
                const k = indexContaining(list, sightingSeconds(o));
                return k >= lower && k <= seg.end;
            })
            .sort((a, b) => sightingSeconds(b) - sightingSeconds(a))[0];
    };
    const formationNumberOf = (o: OperationSightingDetailsDto): string | null =>
        o.formation?.formationNumber ??
        input.formationNumberById?.[o.formationId] ??
        null;

    /**
     * path の at 番目の列車がある区間の始まり。区間は、運番変更・差し替え・不明の行と、途中入出庫の区切りで分かれる
     * （運番変更で車両が入ってきた列車が、その区間の始まり）
     */
    const sectionStartOf = (path: PathEntry[], at: number): number => {
        let i = at;
        while (i > 0) {
            const prev = path[i - 1];
            if (prev.type !== 'trip') break;
            const cur = path[i];
            if (
                cur.type === 'trip' &&
                (prev.operationId !== cur.operationId ||
                    isMidDepotBoundary(prev.trip, cur.trip))
            ) {
                break;
            }
            i--;
        }
        return i;
    };

    /**
     * path の from 番目から to 番目までに、この編成の直接の目撃が当たる列車があるか（limitSec 秒より前の目撃だけ見る）。
     * to 番目は追い出した目撃の列車で、自分の目撃が追い出しより前に同じ列車にあれば数える。
     * 追い出しの処理の時点では TripEntry.direct がまだ決まっていないので、その場で調べる
     */
    const hasOwnDirectIn = (
        path: PathEntry[],
        from: number,
        to: number,
        limitSec: number,
    ): boolean =>
        own.some((s) => {
            if (!isDirect(s)) return false;
            const sec = sightingSeconds(s);
            if (sec >= limitSec) return false;
            const k = pathIndexContaining(path, sec);
            const e = k >= 0 ? path[k] : null;
            return (
                k >= from &&
                k <= to &&
                e?.type === 'trip' &&
                e.operationId === effectiveOperationId(s)
            );
        });

    /** path の最後の列車が、運番変更を持たない途中入庫（次の出庫の列車との間で区切れる）か */
    const isStoppedAtDepot = (e: TripEntry): boolean => {
        if (nextByTol.has(e.trip.tripOperationListId)) return false;
        const list = tripsOf(e.operationId);
        if (!list) return false;
        const i = list.findIndex(
            (t) => t.tripOperationListId === e.trip.tripOperationListId,
        );
        return (
            i >= 0 &&
            i + 1 < list.length &&
            isMidDepotBoundary(list[i], list[i + 1])
        );
    };

    const path: PathEntry[] = [];
    let lastKnown = -1;

    // 1. 最初の運用: 最初の目撃の運用。無ければ firstOperationId
    const firstOpId =
        own.length > 0 ? effectiveOperationId(own[0]) : input.firstOperationId;
    if (firstOpId) {
        const list = tripsOf(firstOpId);
        if (list) {
            const atSec = input.firstOperationAtSeconds;
            const anchor =
                own.length > 0
                    ? lastIfNone(
                          indexContaining(list, sightingSeconds(own[0])),
                          list.length,
                      )
                    : atSec != null
                      ? indexAtSearchTime(list, atSec)
                      : 0;
            // 2. 最初の目撃より前は previous をさかのぼる。
            // ただし同じ区切りで先に別の編成が目撃されていれば、さかのぼらず「X から差し替え」の行から始める
            const firstPrior =
                own.length > 0
                    ? latestOtherBefore(
                          firstOpId,
                          anchor,
                          sightingSeconds(own[0]),
                      )
                    : undefined;
            if (firstPrior) {
                path.push({
                    type: 'swap',
                    sightingTime: own[0].sightingTime,
                    toOperationNumber: null,
                    fromFormationNumber: formationNumberOf(firstPrior),
                });
                walk(path, firstOpId, anchor);
            } else {
                const { startIdx, prefix } = lead(firstOpId, anchor, new Set());
                path.push(...prefix);
                walk(path, firstOpId, startIdx);
            }
            // 出庫のあとの区切りに目撃が入ったら、目撃の列車の手前までは推し量りの列車
            // （previous で入った別の運用の列車も含む）
            if (own.length > 0 && segmentRangeOf(list, anchor).start > 0) {
                const anchorTol = list[anchor].tripOperationListId;
                for (const e of path) {
                    if (
                        e.type === 'trip' &&
                        e.trip.tripOperationListId === anchorTol
                    ) {
                        break;
                    }
                    if (e.type === 'trip') e.estimated = true;
                }
            }
            if (own.length > 0) {
                const at = pathIndexContaining(path, sightingSeconds(own[0]));
                // 目撃が最後の列車より後なら、最後の列車まで分かっている
                lastKnown = at >= 0 ? at : path.length - 1;
                markCarriedOver(path, 0, own[0]);
            }
        }
    }

    // 3. 目撃のほうがダイヤより強い
    let prevOwnSec = own.length > 0 ? sightingSeconds(own[0]) : 0;
    for (const s of own.slice(1)) {
        const sec = sightingSeconds(s);
        const opId = effectiveOperationId(s);
        const previousSec = prevOwnSec;
        prevOwnSec = sec;
        // 前の自分の目撃から s までの間に、別の編成が同じ運用で目撃されていたら、そこは不明
        const midEvictor = findEvictor(path, previousSec, sec);
        const at = pathIndexContaining(path, sec);
        const here = at >= 0 ? (path[at] as TripEntry) : null;
        if (!midEvictor && here && here.operationId === opId) {
            lastKnown = at;
            continue;
        }
        const list = tripsOf(opId);
        // path が途中入庫で止まっていて、目撃がそのあとの区切りに入るなら、差し替えにせず、その区切りを続けて出す
        const last = path[path.length - 1];
        if (
            !midEvictor &&
            at < 0 &&
            list &&
            last?.type === 'trip' &&
            isStoppedAtDepot(last)
        ) {
            const ni = indexContaining(list, sec);
            if (ni >= 0) {
                const { start } = segmentRangeOf(list, ni);
                const placed = new Set(
                    path.flatMap((e) =>
                        e.type === 'trip' ? [e.trip.tripOperationListId] : [],
                    ),
                );
                const lifted = lead(opId, ni, new Set());
                // 同じ区切りで先に別の編成が目撃されていれば、出庫へさかのぼらず「X から差し替え」の行から続ける
                const prior = latestOtherBefore(opId, ni, sec);
                // 入る区切りの最初の列車が、止まった入庫の次の列車（出庫）なら、続きとして出す。
                // 同じ運用なら運番変更で入る場合も続ける。つながりのない運用は差し替えにする
                const chainFirst =
                    lifted.prefix.find((e): e is TripEntry => e.type === 'trip')
                        ?.trip ?? list[lifted.startIdx];
                const lastList = tripsOf(last.operationId) ?? [];
                const afterLast =
                    lastList[
                        lastList.findIndex(
                            (t) =>
                                t.tripOperationListId ===
                                last.trip.tripOperationListId,
                        ) + 1
                    ];
                const continues =
                    last.operationId === opId ||
                    chainFirst.tripOperationListId ===
                        afterLast?.tripOperationListId;
                if (
                    continues &&
                    start >= 0 &&
                    !placed.has(list[start].tripOperationListId)
                ) {
                    const from = path.length;
                    if (prior) {
                        path.push({
                            type: 'swap',
                            sightingTime: s.sightingTime,
                            toOperationNumber: null,
                            fromFormationNumber: formationNumberOf(prior),
                        });
                        walk(path, opId, ni);
                    } else {
                        // 運番変更で入る別の運用の列車は、止まった入庫より前の時刻のものを出さない（時刻順を保つ）
                        const lastEnd = endSeconds(last.trip);
                        const k = lifted.prefix.findIndex(
                            (e) =>
                                e.type === 'trip' &&
                                startSeconds(e.trip) >= lastEnd,
                        );
                        path.push(...(k >= 0 ? lifted.prefix.slice(k) : []));
                        walk(path, opId, lifted.startIdx);
                    }
                    // 出庫から目撃の列車の手前までは、走ったと分かっていない
                    const target = list[ni].tripOperationListId;
                    for (const e of path.slice(from)) {
                        if (
                            e.type === 'trip' &&
                            e.trip.tripOperationListId === target
                        ) {
                            break;
                        }
                        if (e.type === 'trip') e.estimated = true;
                    }
                    lastKnown = pathIndexContaining(path, sec);
                    if (lastKnown < 0) lastKnown = path.length - 1;
                    markCarriedOver(path, from, s);
                    continue;
                }
            }
        }
        let cut = at >= 0 ? at : path.length;
        let sectionCut = false;
        if (midEvictor) {
            const evictAt = pathIndexContaining(
                path,
                sightingSeconds(midEvictor),
            );
            cut = Math.max(evictAt, lastKnown + 1);
            // 入庫する列車があれば、その最後の列車までは残す
            for (let i = evictAt - 1; i > lastKnown; i--) {
                const e = path[i];
                if (e.type === 'trip' && e.trip.trip?.depotIn) {
                    cut = i + 1;
                    break;
                }
            }
            // 引き継ぎで入った区間で、自分の直接の目撃より先に別の編成が目撃されたら、区間の始まりから先を出さない
            const start = sectionStartOf(path, evictAt);
            if (
                start < cut &&
                !hasOwnDirectIn(
                    path,
                    start,
                    evictAt,
                    sightingSeconds(midEvictor),
                )
            ) {
                cut = start;
                sectionCut = true;
            }
        }
        for (let i = lastKnown + 1; i < cut; i++) {
            const e = path[i];
            if (e.type === 'trip') e.estimated = true;
        }
        path.length = cut;
        // 区間の始まりで切ったときの運番変更の帯は、不明になる区間へ入る帯なので残す。差し替えの行は、区間ごと切ったので外す
        if (!sectionCut) trimTrailingTransfers(path);
        else trimTrailingSwap(path);
        if (midEvictor) path.push(unknownOf(midEvictor));
        // 移った先の区切りで、自分より前に別の編成が目撃されていれば、その編成番号を添える
        const swapIdx = list ? indexContaining(list, sec) : -1;
        const priorSwap =
            swapIdx >= 0 ? latestOtherBefore(opId, swapIdx, sec) : undefined;
        // 追い出されたあと同じ運用で目撃し直したときは、運用は変わらない（「X から差し替え」）
        const lastTripEntry = [...path]
            .reverse()
            .find((e): e is TripEntry => e.type === 'trip');
        path.push({
            type: 'swap',
            sightingTime: s.sightingTime,
            toOperationNumber:
                lastTripEntry?.operationId === opId
                    ? null
                    : numberOf(opId) ||
                      s.sightedAsOperation?.operationNumber ||
                      '',
            fromFormationNumber: priorSwap
                ? formationNumberOf(priorSwap)
                : null,
        });
        lastKnown = path.length - 1;
        if (list) {
            const ni = indexContaining(list, sec);
            if (ni >= 0) {
                const from = path.length;
                walk(path, opId, ni);
                markCarriedOver(path, from, s);
            }
        }
    }

    // 4. この編成の最後の目撃より後に、同じ運用で別の編成が目撃されたら不明
    let unknown: FormationDayRow | null = null;
    if (own.length > 0) {
        const lastOwn = own[own.length - 1];
        const evictor = findEvictor(path, sightingSeconds(lastOwn), Infinity);
        if (evictor) {
            const at = pathIndexContaining(path, sightingSeconds(evictor));
            // 引き継ぎで入った区間で、自分の直接の目撃より先に別の編成が目撃されたら、区間の始まりから先を出さない
            const start = sectionStartOf(path, at);
            const wholeSection =
                start < at &&
                !hasOwnDirectIn(path, start, at, sightingSeconds(evictor));
            path.length = wholeSection ? start : at;
            if (!wholeSection) trimTrailingTransfers(path);
            else trimTrailingSwap(path);
            const u = unknownOf(evictor);
            unknown = {
                kind: 'unknown',
                lastOperationNumber: u.lastOperationNumber,
                evictedBy: u.evictedBy,
            };
        }
    }

    // 目撃を、その時刻を含む列車（終わりが目撃の時刻以後の最初の列車）に付ける。運用が違う列車と、最後の列車より後の目撃には付けない
    for (const s of own) {
        const at = pathIndexContaining(path, sightingSeconds(s));
        const e = at >= 0 ? path[at] : null;
        if (e?.type === 'trip' && e.operationId === effectiveOperationId(s)) {
            e.sightingTimes.push(s.sightingTime);
            // 自分の目撃がある列車は、この編成が走ったと分かっている
            e.estimated = false;
            if (isDirect(s)) e.direct = true;
        }
    }

    // 「?」を付ける列車を決める。直接の目撃がある列車から、同じ運用で続く間だけ「?」なし。
    // 運番変更・差し替え・不明の行と、途中入出庫の区切り、間に運番変更の行が無いまま運用が変わるところで「?」ありに戻る
    let known = false;
    let prevTrip: TripEntry | null = null;
    for (const e of path) {
        if (e.type !== 'trip') {
            known = false;
            prevTrip = null;
            continue;
        }
        if (
            prevTrip &&
            (prevTrip.operationId !== e.operationId ||
                isMidDepotBoundary(prevTrip.trip, e.trip))
        ) {
            known = false;
        }
        if (e.direct) known = true;
        e.inferred = !known;
        prevTrip = e;
    }

    // 5. 入出庫を depot の行にする
    const rows: FormationDayRow[] = [];
    for (const e of path) {
        if (e.type === 'unknown') {
            rows.push({
                kind: 'unknown',
                lastOperationNumber: e.lastOperationNumber,
                evictedBy: e.evictedBy,
            });
            continue;
        }
        if (e.type !== 'trip') {
            rows.push(
                e.type === 'transfer'
                    ? {
                          kind: 'transfer',
                          from: e.from,
                          to: e.to,
                          stationId: e.stationId,
                      }
                    : {
                          kind: 'swap',
                          sightingTime: e.sightingTime,
                          toOperationNumber: e.toOperationNumber,
                          fromFormationNumber: e.fromFormationNumber,
                      },
            );
            continue;
        }
        const { trip } = e;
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
            operationId: e.operationId,
            operationNumber: numberOf(e.operationId),
            estimated: e.estimated,
            inferred: e.inferred,
            carriedOver: e.carriedOver,
            sightingTimes: e.sightingTimes,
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
    }
    if (unknown) rows.push(unknown);
    return rows;
}

/** 編成の 1 日の列車の並びを組み立てる */
export function buildFormationDay(input: FormationDayInput): FormationDayRow[] {
    return build(input, new Set());
}

/** たどるのに要るのに、まだ tripsByOperationId に無い運用の id。service はこれが空になるまで取りに行く */
export function missingOperationIds(input: FormationDayInput): string[] {
    const missing = new Set<string>();
    build(input, missing);
    return [...missing];
}

/**
 * rows[index] の列車の運用を何で決めたか。index から前へたどり、いちばん近い決め手で決める。
 * 手前に unknown の行があり、そのあとに目撃で差し替えた（swap）行が無ければ unknown、引き継ぎの列車なら carried-over、運番変更なら transfer、
 * 目撃で差し替えた（swap）なら sighting。決め手が無ければ最初の運用の決め方（firstBasis）。
 */
export function basisAt(
    rows: FormationDayRow[],
    index: number,
    firstBasis: FormationDayBasis,
): FormationDayBasis {
    for (let i = Math.min(index, rows.length - 1); i >= 0; i--) {
        const r = rows[i];
        if (r.kind === 'unknown') return 'unknown';
        if (r.kind === 'trip' && r.carriedOver) return 'carried-over';
        if (r.kind === 'transfer') return 'transfer';
        if (r.kind === 'swap') return 'sighting';
    }
    return firstBasis;
}

/** 上の段に並べる、その日にたどった運用の 1 つ */
export interface FormationOperationChainItem {
    operationNumber: string;
    /** その運用の列車がすべて直接の目撃に裏付けられないか。番号に「?」を付ける */
    inferred: boolean;
}

/**
 * その日にたどった運用の番号を時刻順に並べる（「16K → 15K」）。同じ運用の列車が続く間は 1 つにまとめる。
 * 推測かどうかは、その運用が続く間の列車の行がすべて inferred のときだけ「?」（行の札と同じ決め方）
 */
export function operationChain(
    rows: FormationDayRow[],
): FormationOperationChainItem[] {
    const chain: FormationOperationChainItem[] = [];
    for (const r of rows) {
        if (r.kind !== 'trip' || !r.operationNumber) continue;
        const last = chain[chain.length - 1];
        if (last?.operationNumber === r.operationNumber) {
            last.inferred = last.inferred && r.inferred;
            continue;
        }
        chain.push({
            operationNumber: r.operationNumber,
            inferred: r.inferred,
        });
    }
    return chain;
}
