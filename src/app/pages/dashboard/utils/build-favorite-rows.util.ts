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
    /** 相手の番号の字の強さ。リアルタイム運用と同じく、最後の目撃が今日なら太字・昨日なら下線 */
    emphasis: 'bold' | 'underline' | 'normal';
    /**
     * 相手が分からないわけ。not-running は今日の運用に無い運番、unknown は今日の目撃はあるが見込みが無い、
     * no-sighting はまだ目撃が無い。相手が分かるときと取得中は null
     */
    absence: 'not-running' | 'unknown' | 'no-sighting' | null;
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
    /** 今日の運用の運番。空なら（取れていなければ）「今日は無い」と言わない */
    todaysOperationNumbers?: ReadonlySet<string>,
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
        const dayCount = calculateDayCountFromToday(sightingTime);
        const isToday = dayCount === 0;
        const sightedAt =
            // 引き継いだ目撃の時刻は元の運番として見たものなので添えない
            isToday && sightingTime && !cs?.sightedAsOperation
                ? formatJst(parseISO(sightingTime), 'HH:mm')
                : null;

        return {
            kind,
            number,
            counterpart,
            inferred:
                counterpart !== null && (!isToday || !!cs?.sightedAsOperation),
            sightedAt,
            pending,
            emphasis: isToday
                ? 'bold'
                : dayCount === 1
                  ? 'underline'
                  : 'normal',
            absence:
                pending || counterpart !== null
                    ? null
                    : kind === 'operation' &&
                        (todaysOperationNumbers?.size ?? 0) > 0 &&
                        !todaysOperationNumbers?.has(number)
                      ? 'not-running'
                      : sightedAt
                        ? 'unknown'
                        : 'no-sighting',
            link:
                kind === 'formation'
                    ? ['/timetable', 'formation', { formation_number: number }]
                    : (operationTimetableLink(number, 'today') ?? []),
        };
    });
}
