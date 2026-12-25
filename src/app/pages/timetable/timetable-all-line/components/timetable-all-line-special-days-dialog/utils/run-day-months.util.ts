/** 運転日（運休日）のある月 'YYYY-MM' を、昇順・重複なしで返す。 */
export function buildRunDayMonths(dateKeys: readonly string[]): string[] {
    return [...new Set(dateKeys.map((key) => key.slice(0, 7)))].sort();
}

/**
 * 最初に出す月の位置。今日（'YYYY-MM-DD'・4 時区切りの鉄道日）の月以後で最初の月。
 * 今日以後に月が無ければ、最後の月。月が無ければ 0。
 */
export function initialMonthIndex(
    months: readonly string[],
    today: string,
): number {
    const index = months.findIndex((month) => month >= today.slice(0, 7));
    return index === -1 ? Math.max(0, months.length - 1) : index;
}
