const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function parse(dateKey: string): { y: number; m: number; d: number } {
    const [y, m, d] = dateKey.split('-').map(Number);
    return { y, m, d };
}

/** '2027-03-13' → '2027/3/13' */
export function formatSlashDate(dateKey: string): string {
    const { y, m, d } = parse(dateKey);
    return `${y}/${m}/${d}`;
}

/** '2027-03-22' → '3/22（月）'。端末の時刻帯によらず日付の文字列から曜日を求める */
export function formatMonthDayWeek(dateKey: string): string {
    const { y, m, d } = parse(dateKey);
    const week = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return `${m}/${d}（${week}）`;
}

/** '2028-01-01' → '2028/1/1（土）' */
export function formatSlashDateWeek(dateKey: string): string {
    const { y, m, d } = parse(dateKey);
    const week = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
    return `${y}/${m}/${d}（${week}）`;
}
