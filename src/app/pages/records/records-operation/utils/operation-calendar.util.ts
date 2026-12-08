import { format, getDaysInMonth, parse } from 'date-fns';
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

/** 月の全日（'YYYY-MM-DD'）を isServiceDay で判定する。 */
export function buildServiceDays(
    calendar: CalendarDetailsDto,
    month: string,
    calendarDates: CalendarDateDetailsDto[],
): Record<string, boolean> {
    const [year, monthNumber] = month.split('-').map(Number);
    const first = new Date(year, monthNumber - 1, 1);
    first.setFullYear(year);
    const result: Record<string, boolean> = {};
    for (let day = 1; day <= getDaysInMonth(first); day++) {
        const date = `${month}-${String(day).padStart(2, '0')}`;
        result[date] = isServiceDay(calendar, date, calendarDates);
    }
    return result;
}

/** 見られる月の範囲。min は施行開始の月、max は施行終了の月と今の月の早いほう。 */
export function operationMonthBounds(
    calendar: CalendarDetailsDto,
    currentMonth: string,
): { min: string; max: string } {
    const min = calendar.startDate.slice(0, 7);
    const end = calendar.endDate?.slice(0, 7);
    const max = end && end < currentMonth ? end : currentMonth;
    return { min: min > max ? max : min, max };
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
    const regular = [
        calendar.sunday,
        calendar.monday,
        calendar.tuesday,
        calendar.wednesday,
        calendar.thursday,
        calendar.friday,
        calendar.saturday,
    ].some(Boolean);
    if (!regular) return calendar.calendarName;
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

function choiceRank(calendar: CalendarDetailsDto): number {
    if (calendar.monday) return 0;
    if (calendar.saturday) return 1;
    return 2;
}

/**
 * 選べるダイヤの候補。今日までに始まった改正を新しい順に 2 つまで。
 * 改正の中は平日 → 土休日 → ほか（臨時）→ 名前の順。選んでいるダイヤが入っていなければ末尾に足す。
 */
export function buildCalendarChoices(
    calendars: CalendarDetailsDto[],
    today: string,
    selectedId: string | null,
): CalendarDetailsDto[] {
    const started = calendars.filter((c) => c.startDate <= today);
    const regular = started.filter(isRegularCalendar);
    const startDates = [...new Set(regular.map((c) => c.startDate))]
        .sort()
        .reverse()
        .slice(0, 2);
    const byName = (a: CalendarDetailsDto, b: CalendarDetailsDto): number =>
        choiceRank(a) - choiceRank(b) ||
        a.calendarName.localeCompare(b.calendarName, 'ja');
    const choices = startDates.flatMap((startDate) => {
        const group = regular.filter((c) => c.startDate === startDate);
        const ends = group
            .map((c) => c.endDate)
            .filter((d): d is string => !!d);
        const end = ends.length > 0 ? ends.sort().reverse()[0] : null;
        const specials = started.filter(
            (c) =>
                !isRegularCalendar(c) &&
                c.startDate >= startDate &&
                (!end || c.startDate <= end),
        );
        return [...group.sort(byName), ...specials.sort(byName)];
    });
    const selected = calendars.find((c) => c.calendarId === selectedId);
    if (selected && !choices.includes(selected)) choices.push(selected);
    return choices;
}
