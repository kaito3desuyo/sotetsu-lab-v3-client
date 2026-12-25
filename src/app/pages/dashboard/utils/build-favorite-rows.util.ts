import { parseISO } from 'date-fns';
import { calculateDayCountFromToday } from 'src/app/core/utils/calculate-day-count-from-today';
import { operationTimetableLink } from 'src/app/core/utils/operation-timetable-link';
import { formatJst } from 'src/app/core/utils/railway-day';
import {
    FavoriteItem,
    FavoriteKind,
} from 'src/app/global-states/favorites.state';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';

/** トップのお気に入りの 1 行 */
export interface FavoriteRow {
    kind: FavoriteKind;
    number: string;
    /** 編成なら今日の運番、運番なら今日の編成番号。分からなければ null */
    counterpart: string | null;
    inferred: boolean;
    /** 最後の目撃が今日なら 'HH:mm'、ほかは null */
    sightedAt: string | null;
    link: readonly unknown[];
}

/**
 * お気に入りごとに、時刻断面から今日の割り当てを拾う。
 * 「?」はリアルタイム運用のカードと同じ決まり（最後の目撃が今日でない、またはつながりから引き継いだ目撃）
 */
export function buildFavoriteRows(
    items: readonly FavoriteItem[],
    byFormation: Record<string, OperationSightingTimeCrossSectionDto>,
    byOperation: Record<string, OperationSightingTimeCrossSectionDto>,
): FavoriteRow[] {
    return items.map(({ kind, number }) => {
        const cs =
            kind === 'formation' ? byFormation[number] : byOperation[number];
        const counterpart =
            (kind === 'formation'
                ? cs?.expectedSighting?.operation?.operationNumber
                : cs?.expectedSighting?.formation?.formationNumber) ?? null;
        const sightingTime = cs?.latestSighting?.sightingTime;
        const isToday = calculateDayCountFromToday(sightingTime) === 0;

        return {
            kind,
            number,
            counterpart,
            inferred:
                counterpart !== null && (!isToday || !!cs?.sightedAsOperation),
            sightedAt:
                isToday && sightingTime
                    ? formatJst(parseISO(sightingTime), 'HH:mm')
                    : null,
            link:
                kind === 'formation'
                    ? ['/timetable', 'formation', { formation_number: number }]
                    : (operationTimetableLink(number, 'today') ?? []),
        };
    });
}
