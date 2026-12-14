import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';

type RunningRule = Pick<
    CalendarDetailsDto,
    | 'sunday'
    | 'monday'
    | 'tuesday'
    | 'wednesday'
    | 'thursday'
    | 'friday'
    | 'saturday'
    | 'startDate'
    | 'endDate'
>;

const WEEKDAY_KEYS = [
    'sunday',
    'monday',
    'tuesday',
    'wednesday',
    'thursday',
    'friday',
    'saturday',
] as const;

/**
 * 定期ダイヤが走る日かを返す関数を作る。
 * 開始日・終了日（両端を含む）の外は走らない。中では曜日で決め、calendar_dates の追加（1）は走る日に、除外（2）は走らない日にする。
 */
export function buildRunsOn(
    calendar: RunningRule,
    calendarDates: readonly CalendarDateDetailsDto[],
): (date: string) => boolean {
    const exceptions = new Map<string, 1 | 2>();
    for (const row of calendarDates) {
        if (row.date && row.exceptionType) {
            exceptions.set(row.date, row.exceptionType);
        }
    }

    return (date) => {
        if (date < calendar.startDate) return false;
        if (calendar.endDate && date > calendar.endDate) return false;
        const exception = exceptions.get(date);
        if (exception) return exception === 1;
        const [year, month, day] = date.split('-').map(Number);
        const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
        return calendar[WEEKDAY_KEYS[weekday]];
    };
}
