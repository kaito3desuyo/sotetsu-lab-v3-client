/** 時刻や駅が無いときの表記。管理の列車の一覧と照合のページで使う */
export const EMPTY_TIME = '—';

/** "HH:mm:ss" の先頭 5 文字。日をまたぐ列車も、全線時刻表と同じくそのまま出す。無ければ「—」 */
export function formatClock(time: string | null): string {
    return time === null ? EMPTY_TIME : time.slice(0, 5);
}

/** 駅名。駅が無い・引けないときは「—」 */
export function stationNameOf(
    names: ReadonlyMap<string, string>,
    stationId: string | null,
): string {
    if (stationId === null) return EMPTY_TIME;
    return names.get(stationId) ?? EMPTY_TIME;
}
