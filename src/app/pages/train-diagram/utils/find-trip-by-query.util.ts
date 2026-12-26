export type TripSearchCandidate = {
    tripId: string;
    tripNumber: string;
    operationNumber?: string;
    minMinute: number;
};

function normalize(value: string): string {
    return value.normalize('NFKC').trim().toUpperCase();
}

/** 当たりが何本もあるとき、左端以降で最も早いもの。無ければ最も遅いもの */
function pickNearest(
    hits: readonly TripSearchCandidate[],
    leftMinute: number,
): string {
    const after = hits.filter((h) => h.minMinute >= leftMinute);
    const pool = after.length ? after : hits;
    const best = pool.reduce((a, b) =>
        (after.length ? b.minMinute < a.minMinute : b.minMinute > a.minMinute)
            ? b
            : a,
    );
    return best.tripId;
}

/**
 * 入力の文字から列車を 1 本選ぶ。列車番号の完全一致を先に、無ければ運用番号の完全一致。
 * 全角・小文字は正規化して比べる。
 */
export function findTripByQuery(
    query: string,
    candidates: readonly TripSearchCandidate[],
    leftMinute: number,
): string | null {
    const q = normalize(query);
    if (!q) {
        return null;
    }
    const byTrip = candidates.filter((c) => normalize(c.tripNumber) === q);
    if (byTrip.length) {
        return pickNearest(byTrip, leftMinute);
    }
    const byOperation = candidates.filter(
        (c) => c.operationNumber && normalize(c.operationNumber) === q,
    );
    return byOperation.length ? pickNearest(byOperation, leftMinute) : null;
}
