import { format, parse } from 'date-fns';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

/** 'YYYY-MM-DD' の曜日の真偽値を、そのダイヤから取る（端末の時刻帯の暦の日で判定）。 */
function runsOnWeekday(calendar: CalendarDetailsDto, date: string): boolean {
    const day = parse(date, 'yyyy-MM-dd', new Date()).getDay();
    return [
        calendar.sunday,
        calendar.monday,
        calendar.tuesday,
        calendar.wednesday,
        calendar.thursday,
        calendar.friday,
        calendar.saturday,
    ][day];
}

/**
 * その日にそのダイヤが運行するか。api の resolveCalendarIdBySpecificDate と同じ規則。
 * calendarDates は全ダイヤ分が混ざっていてよい。
 */
export function isServiceDay(
    calendar: CalendarDetailsDto,
    date: string,
    calendarDates: CalendarDateDetailsDto[],
): boolean {
    if (date < calendar.startDate) return false;
    if (calendar.endDate && date > calendar.endDate) return false;
    const exceptions = calendarDates.filter(
        (item) => item.calendarId === calendar.calendarId && item.date === date,
    );
    if (exceptions.some((item) => item.exceptionType === 1)) return true;
    if (exceptions.some((item) => item.exceptionType === 2)) return false;
    return runsOnWeekday(calendar, date);
}

/** URL の月。'YYYY-MM' の形で範囲の中ならそれ、それ以外は max。 */
export function parseOperationMonth(
    value: string | undefined,
    bounds: { min: string; max: string },
): string {
    if (
        value &&
        MONTH_PATTERN.test(value) &&
        value >= bounds.min &&
        value <= bounds.max
    ) {
        return value;
    }
    return bounds.max;
}

/** ダイヤの見出し。平日・土休日のダイヤは改正の日つき、臨時ダイヤは名前だけ。 */
export function formatCalendarLabel(calendar: CalendarDetailsDto): string {
    if (!isRegularCalendar(calendar)) return calendar.calendarName;
    const start = format(
        parse(calendar.startDate, 'yyyy-MM-dd', new Date()),
        'yyyy年M月d日',
    );
    return `${start}改正 ${calendar.calendarName}`;
}

export function isRegularCalendar(calendar: CalendarDetailsDto): boolean {
    return [
        calendar.sunday,
        calendar.monday,
        calendar.tuesday,
        calendar.wednesday,
        calendar.thursday,
        calendar.friday,
        calendar.saturday,
    ].some(Boolean);
}
