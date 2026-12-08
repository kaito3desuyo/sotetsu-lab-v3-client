import { generateOperationSortNumber } from 'src/app/core/utils/generate-operation-sort-number';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import {
    buildCalendarChoices,
    isRegularCalendar,
    isServiceDay,
} from './operation-calendar.util';

type OperationsByCalendar = Readonly<
    Record<string, readonly OperationDetailsDto[]>
>;

/**
 * 月の各日（'YYYY-MM-DD'）のダイヤの id。当たらない日は入れない。
 * 2 つ以上当たる日は、type 1 の追加で当たったダイヤを優先し、なければ calendars の先頭。
 */
export function resolveDayCalendars(params: {
    month: string;
    calendars: readonly CalendarDetailsDto[];
    calendarDates: readonly CalendarDateDetailsDto[];
}): Record<string, string> {
    const { month, calendars } = params;
    const dates = [...params.calendarDates];
    const [year, monthNumber] = month.split('-').map(Number);
    const first = new Date(year, monthNumber - 1, 1);
    first.setFullYear(year);
    const last = new Date(first);
    last.setMonth(first.getMonth() + 1, 0);
    const result: Record<string, string> = {};
    for (let day = 1; day <= last.getDate(); day++) {
        const date = `${month}-${String(day).padStart(2, '0')}`;
        const matched = calendars.filter((c) => isServiceDay(c, date, dates));
        if (matched.length === 0) continue;
        const added = matched.find((c) =>
            dates.some(
                (d) =>
                    d.calendarId === c.calendarId &&
                    d.date === date &&
                    d.exceptionType === 1,
            ),
        );
        result[date] = (added ?? matched[0]).calendarId;
    }
    return result;
}

/** その日のダイヤにその番号があれば true。運用の一覧をまだ持っていないダイヤの日は入れない。 */
export function buildNumberDays(params: {
    dayCalendars: Record<string, string>;
    operationsByCalendar: OperationsByCalendar;
    operationNumber: string;
}): Record<string, boolean> {
    const result: Record<string, boolean> = {};
    for (const [date, calendarId] of Object.entries(params.dayCalendars)) {
        const operations = params.operationsByCalendar[calendarId];
        if (!operations) continue;
        result[date] = operations.some(
            (o) => o.operationNumber === params.operationNumber,
        );
    }
    return result;
}

/** 見られる月の範囲。min は一番古い施行日の月、max は今日の月。 */
export function numberMonthBounds(
    calendars: readonly CalendarDetailsDto[],
    todayKey: string,
): { min: string; max: string } {
    const max = todayKey.slice(0, 7);
    if (calendars.length === 0) return { min: max, max };
    const oldest = calendars
        .map((c) => c.startDate.slice(0, 7))
        .reduce((a, b) => (a < b ? a : b));
    return { min: oldest > max ? max : oldest, max };
}

/** 今日施行中のダイヤのうち、一番新しい改正のもの（臨時ダイヤを含む）。 */
export function currentRevisionCalendars(
    calendars: readonly CalendarDetailsDto[],
    todayKey: string,
): CalendarDetailsDto[] {
    const active = calendars.filter(
        (c) => c.startDate <= todayKey && (!c.endDate || c.endDate >= todayKey),
    );
    const regularStarts = active
        .filter(isRegularCalendar)
        .map((c) => c.startDate);
    if (regularStarts.length === 0) return [];
    const newest = regularStarts.reduce((a, b) => (a > b ? a : b));
    // 旧改正の終わりが未定だと、臨時ダイヤが 2 つの改正の両方に入るので id で 1 つにする
    const seen = new Set<string>();
    return buildCalendarChoices([...active], todayKey, null).filter((c) => {
        const inNewest = isRegularCalendar(c)
            ? c.startDate === newest
            : c.startDate >= newest;
        if (!inNewest || seen.has(c.calendarId)) return false;
        seen.add(c.calendarId);
        return true;
    });
}

/** 番号が同じものは 1 つにまとめ、100 を外す。並びは toOperationSelectOptions と同じ。 */
export function buildNumberChoices(
    operations: readonly OperationDetailsDto[],
): OperationDetailsDto[] {
    const seen = new Set<string>();
    const unique = operations.filter((o) => {
        if (o.operationNumber === '100' || seen.has(o.operationNumber)) {
            return false;
        }
        seen.add(o.operationNumber);
        return true;
    });
    return unique.sort(
        (a, b) =>
            Number(generateOperationSortNumber(a.operationNumber)) -
            Number(generateOperationSortNumber(b.operationNumber)),
    );
}

/** 月に出てくるダイヤのうち、その番号があるもの。startDate の新しい順、同じ改正は calendars の順。 */
export function buildRouteRows(params: {
    dayCalendars: Record<string, string>;
    calendars: readonly CalendarDetailsDto[];
    operationsByCalendar: OperationsByCalendar;
    operationNumber: string;
}): { calendar: CalendarDetailsDto; operation: OperationDetailsDto }[] {
    const used = new Set(Object.values(params.dayCalendars));
    const rows: {
        calendar: CalendarDetailsDto;
        operation: OperationDetailsDto;
    }[] = [];
    for (const calendar of params.calendars) {
        if (!used.has(calendar.calendarId)) continue;
        const operation = params.operationsByCalendar[
            calendar.calendarId
        ]?.find((o) => o.operationNumber === params.operationNumber);
        if (operation) rows.push({ calendar, operation });
    }
    return rows
        .map((row, index) => ({ row, index }))
        .sort(
            (a, b) =>
                b.row.calendar.startDate.localeCompare(
                    a.row.calendar.startDate,
                ) || a.index - b.index,
        )
        .map(({ row }) => row);
}
