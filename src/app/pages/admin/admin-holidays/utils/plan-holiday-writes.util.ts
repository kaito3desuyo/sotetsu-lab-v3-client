import {
    HolidayDto,
    PutCalendarDateDto,
} from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { HolidayLine } from './parse-holiday-lines.util';

export interface RegularPair {
    weekday: RegularTimetableDto;
    holiday: RegularTimetableDto;
}

export interface HolidayBatch {
    pair: RegularPair;
    holidayDates: PutCalendarDateDto[];
    weekdayDates: PutCalendarDateDto[];
}

export interface HolidayAdditionPlan {
    batches: HolidayBatch[];
    alreadyHoliday: string[];
    noPair: string[];
}

export interface DateWrite {
    calendarId: string;
    dates: PutCalendarDateDto[];
}

/** 1 つのダイヤに登録できる日付の上限（API の PUT と同じ） */
export const MAX_CALENDAR_DATES = 1000;

function covers(regular: RegularTimetableDto, date: string): boolean {
    return (
        regular.startDate <= date &&
        (!regular.endDate || date <= regular.endDate)
    );
}

function newest(
    regulars: readonly RegularTimetableDto[],
    pattern: 'weekday' | 'holiday',
    date: string,
): RegularTimetableDto | null {
    const found = regulars
        .filter((r) => r.dayPattern === pattern && covers(r, date))
        .sort((a, b) => b.startDate.localeCompare(a.startDate));
    return found[0] ?? null;
}

/** その日を期間に含む平日ダイヤと土休日ダイヤを 1 つずつ。2 つ以上あれば startDate の新しいほう */
export function findRegularPair(
    regulars: readonly RegularTimetableDto[],
    date: string,
): RegularPair | null {
    const weekday = newest(regulars, 'weekday', date);
    const holiday = newest(regulars, 'holiday', date);
    return weekday && holiday ? { weekday, holiday } : null;
}

/** 貼り付けた日を、組ごとの書き込みに振り分ける */
export function planHolidayAdditions(
    entries: readonly HolidayLine[],
    regulars: readonly RegularTimetableDto[],
    existing: readonly HolidayDto[],
): HolidayAdditionPlan {
    const existingByDate = new Map(existing.map((h) => [h.date, h]));
    const batches = new Map<string, HolidayBatch>();
    const alreadyHoliday: string[] = [];
    const noPair: string[] = [];

    for (const entry of entries) {
        const pair = findRegularPair(regulars, entry.date);
        if (!pair) {
            noPair.push(entry.date);
            continue;
        }
        const found = existingByDate.get(entry.date);
        const hasWeekday = !!found?.weekdayRow;
        const hasHoliday = !!found?.holidayRow;
        if (hasWeekday && hasHoliday) {
            alreadyHoliday.push(entry.date);
            continue;
        }
        const memo = entry.memo ?? found?.memo ?? null;
        const key = `${pair.weekday.calendarId}/${pair.holiday.calendarId}`;
        let batch = batches.get(key);
        if (!batch) {
            batch = { pair, holidayDates: [], weekdayDates: [] };
            batches.set(key, batch);
        }
        if (!hasHoliday) batch.holidayDates.push({ date: entry.date, memo });
        if (!hasWeekday) batch.weekdayDates.push({ date: entry.date, memo });
    }

    return {
        batches: [...batches.values()].sort((a, b) =>
            a.pair.holiday.startDate.localeCompare(b.pair.holiday.startDate),
        ),
        alreadyHoliday,
        noPair,
    };
}

/** 消す日の書き込み先。行のある側だけで、平日ダイヤを先にする */
export function planHolidayRemoval(
    holiday: HolidayDto,
): { calendarId: string; dates: string[] }[] {
    const result: { calendarId: string; dates: string[] }[] = [];
    if (holiday.weekdayRow && holiday.weekdayCalendarId) {
        result.push({
            calendarId: holiday.weekdayCalendarId,
            dates: [holiday.date],
        });
    }
    if (holiday.holidayRow && holiday.holidayCalendarId) {
        result.push({
            calendarId: holiday.holidayCalendarId,
            dates: [holiday.date],
        });
    }
    return result;
}

/** 片側だけの日を、欠けている側に足す。残っている側の memo を写す */
export function planHolidayAlign(holiday: HolidayDto): DateWrite | null {
    if (holiday.status === 'weekday-only' && holiday.holidayCalendarId) {
        return {
            calendarId: holiday.holidayCalendarId,
            dates: [
                {
                    date: holiday.date,
                    memo: holiday.weekdayRow?.memo ?? holiday.memo,
                },
            ],
        };
    }
    if (holiday.status === 'holiday-only' && holiday.weekdayCalendarId) {
        return {
            calendarId: holiday.weekdayCalendarId,
            dates: [
                {
                    date: holiday.date,
                    memo: holiday.holidayRow?.memo ?? holiday.memo,
                },
            ],
        };
    }
    return null;
}

/** 読んだ行を PUT の形にする（memo を保つ）。日付の無い行があれば止める */
export function toPut(
    rows: readonly CalendarDateDetailsDto[],
): PutCalendarDateDto[] {
    return rows.map((r) => {
        // 日付の無い行を落として PUT すると、その行が消える。送らずに止める
        if (!r.date) {
            throw new Error(
                `日付の無い行があります（${r.calendarDateId}）。書き込みを中止しました`,
            );
        }
        return { date: r.date, memo: r.memo ?? null };
    });
}

/** PUT に送る一覧: 読んだ今の行（memo を保つ）に足す日を加える。既にある日は足さない */
export function mergeDates(
    current: readonly CalendarDateDetailsDto[],
    add: readonly PutCalendarDateDto[],
): PutCalendarDateDto[] {
    const result = toPut(current);
    const present = new Set(result.map((r) => r.date));
    for (const a of add) {
        if (present.has(a.date)) continue;
        present.add(a.date);
        result.push({ date: a.date, memo: a.memo });
    }
    return result.sort((a, b) => a.date.localeCompare(b.date));
}

/** PUT に送る一覧: 読んだ今の行（memo を保つ）から消す日を除く */
export function removeDates(
    current: readonly CalendarDateDetailsDto[],
    remove: readonly string[],
): PutCalendarDateDto[] {
    const removing = new Set(remove);
    return toPut(current)
        .filter((r) => !removing.has(r.date))
        .sort((a, b) => a.date.localeCompare(b.date));
}
