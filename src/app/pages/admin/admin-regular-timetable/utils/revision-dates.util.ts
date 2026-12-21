import { format, parse } from 'date-fns';

const MS_PER_DAY = 86_400_000;

/** 'yyyy-MM-dd' に日数を足す（暦の日だけで数え、端末の時刻帯に頼らない） */
export function addDaysKey(dateKey: string, days: number): string {
    const [y, m, d] = dateKey.split('-').map(Number);
    const at = new Date(Date.UTC(y, m - 1, d) + days * MS_PER_DAY);
    return at.toISOString().slice(0, 10);
}

/** 'yyyy-MM-dd' → 端末の時刻帯のその日 0 時（日付ピッカー用） */
export function keyToDate(dateKey: string): Date {
    return parse(dateKey, 'yyyy-MM-dd', new Date(0));
}

/** 日付ピッカーの値 → 'yyyy-MM-dd' */
export function dateToKey(date: Date): string {
    return format(date, 'yyyy-MM-dd');
}

/** 大きいほうの日（'yyyy-MM-dd' は文字列のまま比べられる） */
export function laterKey(a: string, b: string): string {
    return a > b ? a : b;
}
