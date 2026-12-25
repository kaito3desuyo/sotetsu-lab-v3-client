import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { PutCalendarDateDto } from 'src/app/libs/calendar/usecase/dtos/holiday.dto';

/** 運転日の前後を比べて、足した日と外した日を昇順で返す */
export function diffOperatingDates(
    before: readonly string[],
    after: readonly string[],
): { added: string[]; removed: string[] } {
    const beforeSet = new Set(before);
    const afterSet = new Set(after);
    return {
        added: [...afterSet].filter((d) => !beforeSet.has(d)).sort(),
        removed: [...beforeSet].filter((d) => !afterSet.has(d)).sort(),
    };
}

/**
 * PUT に送る運転日: PUT の直前に読み直した行に、足した日を加え、外した日を除く。
 * 残る行の memo は保つ。読み直した一覧にしかない日（ほかで足された日）も残る
 */
export function applyOperatingDatesDiff(
    current: readonly CalendarDateDetailsDto[],
    diff: { added: readonly string[]; removed: readonly string[] },
): PutCalendarDateDto[] {
    const removing = new Set(diff.removed);
    const result: PutCalendarDateDto[] = [];
    const present = new Set<string>();
    for (const r of current) {
        // 日付の無い行を落として PUT すると、その行が消える。送らずに止める
        if (!r.date) {
            throw new Error(
                `日付の無い行があります（${r.calendarDateId}）。書き込みを中止しました`,
            );
        }
        if (removing.has(r.date) || present.has(r.date)) continue;
        present.add(r.date);
        result.push({ date: r.date, memo: r.memo ?? null });
    }
    for (const date of diff.added) {
        if (present.has(date) || removing.has(date)) continue;
        present.add(date);
        result.push({ date, memo: null });
    }
    return result.sort((a, b) => a.date.localeCompare(b.date));
}
