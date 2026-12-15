import { joinSummaryParts } from 'src/app/shared/control-band/control-band-summary.util';

const DIRECTION_LABEL = {
    up: '上り',
    down: '下り',
    both: '上り・下り',
} as const;

/** 畳んだ 1 行の要約。例「本線 下り 平日」。選んだ主なもの（路線・方向）を先に、ダイヤを後に並べる（docs/design.md 操作帯） */
export function formatTrainDiagramSummary(params: {
    routes: string;
    calendarName: string | null | undefined;
    direction: 'up' | 'down' | 'both';
}): string {
    return joinSummaryParts([
        params.routes,
        DIRECTION_LABEL[params.direction],
        params.calendarName,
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
