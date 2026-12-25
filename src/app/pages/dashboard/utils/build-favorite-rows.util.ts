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
    /** 最後の目撃が今日で、その番号として見たものなら 'HH:mm'、ほかは null */
    sightedAt: string | null;
    /** まだ取れていない（取った items に無い、またはまだ 1 度も取っていない） */
    pending: boolean;
    link: readonly unknown[];
}

/** 時刻断面の API で取った分。どの items で取ったかを添える */
export interface FavoriteCrossSections {
    items: readonly FavoriteItem[];
    byFormation: Record<string, OperationSightingTimeCrossSectionDto>;
    byOperation: Record<string, OperationSightingTimeCrossSectionDto>;
}

/**
 * お気に入りごとに、時刻断面から今日の割り当てを拾う。行は items から組む（外したものはその場で消える）。
 * 「?」はリアルタイム運用のカードと同じ決まり（最後の目撃が今日でない、またはつながりから引き継いだ目撃）
 */
export function buildFavoriteRows(
    items: readonly FavoriteItem[],
    fetched: FavoriteCrossSections | null,
): FavoriteRow[] {
    return items.map(({ kind, number }) => {
        const pending = !fetched?.items.some(
            (i) => i.kind === kind && i.number === number,
        );
        const cs = pending
            ? undefined
            : kind === 'formation'
              ? fetched?.byFormation[number]
              : fetched?.byOperation[number];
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
            // 引き継いだ目撃の時刻は元の運番として見たものなので添えない
            sightedAt:
                isToday && sightingTime && !cs?.sightedAsOperation
                    ? formatJst(parseISO(sightingTime), 'HH:mm')
                    : null,
            pending,
            link:
                kind === 'formation'
                    ? ['/timetable', 'formation', { formation_number: number }]
                    : (operationTimetableLink(number, 'today') ?? []),
        };
    });
}
