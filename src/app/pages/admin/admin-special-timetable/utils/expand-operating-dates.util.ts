/** 一括入力で選ぶ曜日の区分 */
export type OperatingDayKind = 'weekday' | 'holiday' | 'everyday';

/** 一括入力が親として見る定期ダイヤ 1 つぶん */
export interface OperatingDatesParent {
    /** YYYY-MM-DD */
    startDate: string;
    /** YYYY-MM-DD。null なら期間の終わりを決めない */
    endDate: string | null;
    /** 土休日のダイヤか。このダイヤの type1 の日は祝日として、土休日に入り平日から抜ける */
    isHoliday: boolean;
    /** 曜日ごとに走るか。日曜 = 0 〜 土曜 = 6 */
    weekdays: readonly boolean[];
    /** 運行日例外 type1（その日だけ走る） */
    addedDates: readonly string[];
    /** 運行日例外 type2（その日だけ走らない） */
    removedDates: readonly string[];
}

/** YYYY-MM-DD を UTC の 0 時にする（時差で日がずれないようにする） */
function toUtc(dateKey: string): Date {
    const [y, m, d] = dateKey.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d));
}

function toKey(date: Date): string {
    return date.toISOString().slice(0, 10);
}

function runsOn(
    parent: OperatingDatesParent,
    dateKey: string,
    dayOfWeek: number,
    added: ReadonlySet<string>,
    removed: ReadonlySet<string>,
): boolean {
    if (dateKey < parent.startDate) return false;
    if (parent.endDate !== null && dateKey > parent.endDate) return false;
    if (removed.has(dateKey)) return false;
    return added.has(dateKey) || parent.weekdays[dayOfWeek] === true;
}

/**
 * 期間（from〜to・両端を含む）の日付を、区分に合わせて並べる。
 * - 土休日 = 土日と、土休日の親の type1（祝日・年末年始）の日。平日はそれ以外
 * - どの親も走らない日（期間の外・type2・曜日が合わない）は入れない
 * - 親が複数なら、どれかが走る日は入れる
 */
export function expandOperatingDates(params: {
    from: string;
    to: string;
    kind: OperatingDayKind;
    parents: readonly OperatingDatesParent[];
}): string[] {
    const { from, to, kind, parents } = params;
    if (from > to) return [];

    const holidays = new Set(
        parents.filter((p) => p.isHoliday).flatMap((p) => p.addedDates),
    );
    const sets = parents.map((p) => ({
        parent: p,
        added: new Set(p.addedDates),
        removed: new Set(p.removedDates),
    }));

    const result: string[] = [];
    const last = toUtc(to).getTime();
    for (
        let cursor = toUtc(from);
        cursor.getTime() <= last;
        cursor.setUTCDate(cursor.getUTCDate() + 1)
    ) {
        const key = toKey(cursor);
        const dayOfWeek = cursor.getUTCDay();
        const isHolidayDay =
            dayOfWeek === 0 || dayOfWeek === 6 || holidays.has(key);
        if (kind === 'weekday' && isHolidayDay) continue;
        if (kind === 'holiday' && !isHolidayDay) continue;
        if (
            sets.some(({ parent, added, removed }) =>
                runsOn(parent, key, dayOfWeek, added, removed),
            )
        ) {
            result.push(key);
        }
    }
    return result;
}

/** 日付の並びに足す。重ならず、古い順にする */
export function mergeOperatingDates(
    current: readonly string[],
    added: readonly string[],
): string[] {
    return [...new Set([...current, ...added])].sort();
}
