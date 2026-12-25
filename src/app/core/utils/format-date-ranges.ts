/** 'yyyy-MM-dd' の次の日を、時刻帯に左右されずに返す。 */
function nextDay(date: string): string {
    const [year, month, day] = date.split('-').map(Number);
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    return next.toISOString().slice(0, 10);
}

function formatDay(date: string, withYear: boolean): string {
    const [year, month, day] = date.split('-').map(Number);
    return withYear ? `${year}/${month}/${day}` : `${month}/${day}`;
}

/**
 * 日付の並びを、続く日ごとにまとめて書く（例: 「3/19〜9/26、10/3」）。
 *
 * - `runsOn` が false の日は並びから外す。続くかどうかも、`runsOn` が true の日だけで見る
 *   （平日のみのダイヤなら、金曜と次の月曜は続いている）。
 * - 年は、今年でない日と、年をまたぐ区間の両端にだけ付ける（例: 「2027/3/19」）。
 *
 * @param today 今日の 'yyyy-MM-dd'（今年の判定に使う）
 */
export function formatDateRanges(
    dates: readonly string[],
    options: { runsOn: (date: string) => boolean; today: string },
): string {
    const { runsOn, today } = options;
    const thisYear = today.slice(0, 4);
    const days = [...new Set(dates)].filter(runsOn).sort();

    const ranges: { start: string; end: string }[] = [];
    for (const day of days) {
        const last = ranges.at(-1);
        if (last && isNextRunningDay(last.end, day, runsOn)) {
            last.end = day;
        } else {
            ranges.push({ start: day, end: day });
        }
    }

    return ranges
        .map(({ start, end }) => {
            const crossesYear = start.slice(0, 4) !== end.slice(0, 4);
            const withYear = (day: string) =>
                crossesYear || day.slice(0, 4) !== thisYear;
            return start === end
                ? formatDay(start, withYear(start))
                : `${formatDay(start, withYear(start))}〜${formatDay(end, withYear(end))}`;
        })
        .join('、');
}

/** `from` の次に `runsOn` が true になる日が `to` か。 */
function isNextRunningDay(
    from: string,
    to: string,
    runsOn: (date: string) => boolean,
): boolean {
    for (let day = nextDay(from); day < to; day = nextDay(day)) {
        if (runsOn(day)) return false;
    }
    return true;
}
