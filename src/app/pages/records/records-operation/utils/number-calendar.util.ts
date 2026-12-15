import { generateOperationSortNumber } from 'src/app/core/utils/generate-operation-sort-number';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { isRegularCalendar, isServiceDay } from './operation-calendar.util';

/** 番号の選択肢（番号だけ） */
export type NumberChoice = Pick<OperationDetailsDto, 'operationNumber'>;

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

/**
 * 今の改正の全ダイヤ。今日施行中の通常ダイヤの一番新しい startDate を基準に、
 * 通常ダイヤは同じ startDate のもの、臨時ダイヤはその日以降に始まったもの
 * （期間が終わったものや未来のものも含む）。
 */
export function currentRevisionCalendars(
    calendars: readonly CalendarDetailsDto[],
    todayKey: string,
): CalendarDetailsDto[] {
    const regularStarts = calendars
        .filter(
            (c) =>
                isRegularCalendar(c) &&
                c.startDate <= todayKey &&
                (!c.endDate || c.endDate >= todayKey),
        )
        .map((c) => c.startDate);
    if (regularStarts.length === 0) return [];
    const newest = regularStarts.reduce((a, b) => (a > b ? a : b));
    return calendars.filter((c) =>
        isRegularCalendar(c) ? c.startDate === newest : c.startDate >= newest,
    );
}

/** 番号が同じものは 1 つにまとめ、100 を外す。並びは運用番号の並び（generateOperationSortNumber）。 */
export function buildNumberChoices(
    operations: readonly { operationNumber: string }[],
): NumberChoice[] {
    const seen = new Set<string>();
    const unique = operations.flatMap((o) => {
        if (o.operationNumber === '100' || seen.has(o.operationNumber)) {
            return [];
        }
        seen.add(o.operationNumber);
        return [{ operationNumber: o.operationNumber }];
    });
    return unique.sort(
        (a, b) =>
            Number(generateOperationSortNumber(a.operationNumber)) -
            Number(generateOperationSortNumber(b.operationNumber)),
    );
}

/** 月に出てくるダイヤのうち、その番号があるもの。改正の新しい順、同じ改正は calendars の順（臨時ダイヤはその日までに始まった一番新しい通常ダイヤの改正）。 */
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
    return sortRouteRows(rows, params.calendars);
}

/** 改正の新しい順、同じ改正は元の並び。臨時ダイヤは、その日までに始まった一番新しい通常ダイヤの改正の組に入れる。 */
export function sortRouteRows<T extends { calendar: CalendarDetailsDto }>(
    rows: readonly T[],
    calendars: readonly CalendarDetailsDto[],
): T[] {
    const regularStarts = calendars
        .filter(isRegularCalendar)
        .map((c) => c.startDate);
    const revisionOf = (calendar: CalendarDetailsDto): string =>
        isRegularCalendar(calendar)
            ? calendar.startDate
            : (regularStarts
                  .filter((d) => d <= calendar.startDate)
                  .sort()
                  .at(-1) ?? calendar.startDate);
    return rows
        .map((row, index) => ({ row, index }))
        .sort(
            (a, b) =>
                revisionOf(b.row.calendar).localeCompare(
                    revisionOf(a.row.calendar),
                ) || a.index - b.index,
        )
        .map(({ row }) => row);
}

/**
 * 臨時がありうる日。月のダイヤの日のうち、定期の一覧に無いカレンダーの type 1 の日。
 * 取り消せるカレンダーも親の type 1 を写しているので、ふつうの祝日も入る（その日の運用は定期と同じで、余分な 1 回の取得で済む）。
 */
export function findSpecialCandidateDates(
    calendars: readonly CalendarDetailsDto[],
    calendarDates: readonly CalendarDateDetailsDto[],
): string[] {
    if (calendars.length === 0) return [];
    const known = new Set(calendars.map((c) => c.calendarId));
    return [
        ...new Set(
            calendarDates
                .filter(
                    (d) =>
                        d.exceptionType === 1 &&
                        !!d.calendarId &&
                        !known.has(d.calendarId),
                )
                .flatMap((d) => (d.date ? [d.date] : [])),
        ),
    ].sort();
}

/** 臨時がありうる日の、その日の運用にその番号があるか。取れた日だけ入れる。 */
export function buildSpecialNumberDays(
    specialOperationsByDate: Readonly<
        Record<string, readonly OperationDetailsDto[]>
    >,
    dates: readonly string[],
    operationNumber: string,
): Record<string, boolean> {
    const result: Record<string, boolean> = {};
    for (const date of dates) {
        const operations = specialOperationsByDate[date];
        if (!operations) continue;
        result[date] = operations.some(
            (o) => o.operationNumber === operationNumber,
        );
    }
    return result;
}

/** 臨時がありうる日の運用のうち、その番号で、ダイヤ（運用が持つ calendar）が分かり、まだ行に無いもの。 */
export function buildSpecialRouteRows(params: {
    specialOperationsByDate: Readonly<
        Record<string, readonly OperationDetailsDto[]>
    >;
    dates: readonly string[];
    operationNumber: string;
    existingOperationIds: readonly string[];
}): { calendar: CalendarDetailsDto; operation: OperationDetailsDto }[] {
    const seen = new Set(params.existingOperationIds);
    const rows: {
        calendar: CalendarDetailsDto;
        operation: OperationDetailsDto;
    }[] = [];
    for (const date of params.dates) {
        for (const operation of params.specialOperationsByDate[date] ?? []) {
            if (
                operation.operationNumber !== params.operationNumber ||
                !operation.calendar ||
                seen.has(operation.operationId)
            ) {
                continue;
            }
            seen.add(operation.operationId);
            rows.push({ calendar: operation.calendar, operation });
        }
    }
    return rows;
}
