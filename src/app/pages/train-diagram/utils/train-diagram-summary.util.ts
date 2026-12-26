import {
    ControlBandSummaryPart,
    joinSummaryParts,
} from 'src/app/shared/control-band/control-band-summary.util';

const DIRECTION_LABEL = {
    up: '上り',
    down: '下り',
    both: '上り・下り',
} as const;

/**
 * 畳んだ 1 行の要約。例「平日」「下り」「本線」。何の表か（ダイヤ・日付）→ 向き → 路線の絞り込みの順に並べる
 * （docs/design.md 操作帯）。ダイヤは短い書き方を持てるので、項目のまま受ける
 */
export function formatTrainDiagramSummary(params: {
    routes: ControlBandSummaryPart;
    calendar: ControlBandSummaryPart | string | null | undefined;
    /** 選んだ臨時ダイヤの名前。ダイヤのあと、向きの前に置く */
    special?: string | null;
    direction: 'up' | 'down' | 'both';
}): ControlBandSummaryPart[] {
    return joinSummaryParts([
        params.calendar,
        params.special,
        DIRECTION_LABEL[params.direction],
        params.routes,
    ]);
}

const WEEKDAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'] as const;

/** 日付モードの題名・要約に出す日付。例「2027/3/19（金）」。yyyy-MM-dd でなければそのまま返す */
export function formatDiagramDateLabel(dateKey: string): string {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
    if (!m) return dateKey;
    const [year, month, day] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    return `${year}/${month}/${day}（${WEEKDAY_LABELS[weekday]}）`;
}
