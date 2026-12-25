import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';

/** 追加の候補。gapMinutes は 0〜MAX_GAP_MINUTES */
export interface GroupCandidate {
    trip: TripSummaryDto;
    gapMinutes: number;
}

/** 候補に拾う間の幅（分）。見出しの「15 分以内」と使い方の文もこの値 */
const MAX_GAP_MINUTES = 15;

/** 分は (days - 1) * 1440 + HH*60 + mm。days は 1 始まり */
function minutesOf(days: number | null, time: string | null): number | null {
    if (days === null || time === null) return null;
    return (
        (days - 1) * 1440 +
        Number(time.slice(0, 2)) * 60 +
        Number(time.slice(3, 5))
    );
}

function byGapThenNumber(a: GroupCandidate, b: GroupCandidate): number {
    return (
        a.gapMinutes - b.gapMinutes ||
        a.trip.tripNumber.localeCompare(b.trip.tripNumber)
    );
}

/**
 * 同じ向きの列車から、前後につなげる候補を探す。前は「相手の終着駅＝自分の始発駅」で
 * 相手の終着から自分の始発まで 0〜15 分、後ろは「相手の始発駅＝自分の終着駅」で自分の終着から
 * 相手の始発まで 0〜15 分。自分・同じグループの列車・時刻が null の列車は除く。
 */
export function findGroupCandidates(
    self: TripSummaryDto,
    trips: TripSummaryDto[],
    memberTripIds: ReadonlySet<string>,
): { before: GroupCandidate[]; after: GroupCandidate[] } {
    const selfFirst = minutesOf(self.firstDays, self.firstTime);
    const selfLast = minutesOf(self.lastDays, self.lastTime);
    const before: GroupCandidate[] = [];
    const after: GroupCandidate[] = [];

    for (const other of trips) {
        if (
            other.tripId === self.tripId ||
            memberTripIds.has(other.tripId) ||
            other.tripDirection !== self.tripDirection
        ) {
            continue;
        }
        if (
            selfFirst !== null &&
            self.firstStationId !== null &&
            other.lastStationId === self.firstStationId
        ) {
            const otherLast = minutesOf(other.lastDays, other.lastTime);
            if (otherLast !== null) {
                const gap = selfFirst - otherLast;
                if (gap >= 0 && gap <= MAX_GAP_MINUTES) {
                    before.push({ trip: other, gapMinutes: gap });
                }
            }
        }
        if (
            selfLast !== null &&
            self.lastStationId !== null &&
            other.firstStationId === self.lastStationId
        ) {
            const otherFirst = minutesOf(other.firstDays, other.firstTime);
            if (otherFirst !== null) {
                const gap = otherFirst - selfLast;
                if (gap >= 0 && gap <= MAX_GAP_MINUTES) {
                    after.push({ trip: other, gapMinutes: gap });
                }
            }
        }
    }
    return {
        before: before.sort(byGapThenNumber),
        after: after.sort(byGapThenNumber),
    };
}
