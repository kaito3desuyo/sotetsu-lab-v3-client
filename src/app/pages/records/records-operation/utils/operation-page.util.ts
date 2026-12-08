import { addDays, format, parse } from 'date-fns';
import { toRailwayDateKey } from 'src/app/core/utils/railway-day';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { formatCalendarLabel } from './operation-calendar.util';
import { OperationSummaryEntry } from '../components/records-operation-summary/records-operation-summary.component';

const shiftDate = (date: string, days: number): string =>
    format(addDays(parse(date, 'yyyy-MM-dd', new Date()), days), 'yyyy-MM-dd');

/**
 * 改正の境目の「もう一方」。同じダイヤ名で、期間が隣り合うもの
 * （終わりの翌日がこのダイヤの始まり、または始まりが終わりの翌日）。
 */
export function findAdjacentCalendar(
    calendar: CalendarDetailsDto,
    calendars: readonly CalendarDetailsDto[],
    side: 'prev' | 'next',
): CalendarDetailsDto | null {
    return (
        calendars.find((other) => {
            if (
                other.calendarId === calendar.calendarId ||
                other.calendarName !== calendar.calendarName
            ) {
                return false;
            }
            return side === 'prev'
                ? other.endDate === shiftDate(calendar.startDate, -1)
                : !!calendar.endDate &&
                      other.startDate === shiftDate(calendar.endDate, 1);
        }) ?? null
    );
}

/**
 * 要約の今日の欄。編成は、引き継ぎ（sightedAsOperation あり）なら推定した編成（「?」）、
 * 無ければ最新の目撃の編成。最新の目撃の鉄道日が今日でなければ編成は null。
 */
export function buildTodayEntry(
    summary: OperationSightingTimeCrossSectionDto | null,
    today: string,
): OperationSummaryEntry {
    const latest = summary?.latestSighting;
    const isToday = !!latest && toRailwayDateKey(latest.sightingTime) === today;
    const inferred = !!summary?.sightedAsOperation;
    const formationNumber = !isToday
        ? null
        : ((inferred
              ? summary?.expectedSighting?.formation?.formationNumber
              : latest.formation?.formationNumber) ?? null);
    return {
        formationNumber,
        inferred: formationNumber !== null && inferred,
        date: today,
    };
}

/** 月の目撃の、最後の日の最後の目撃。無ければ null */
export function buildLastEntry(
    sightingsByDate: Readonly<Record<string, OperationSightingDetailsDto[]>>,
): OperationSummaryEntry | null {
    const date = Object.keys(sightingsByDate)
        .filter((key) => sightingsByDate[key].length > 0)
        .sort()
        .at(-1);
    if (!date) return null;
    const sighting = sightingsByDate[date].at(-1)!;
    return {
        formationNumber: sighting.formation?.formationNumber ?? null,
        inferred: !!sighting.sightedAsOperation,
        date,
    };
}

/** ダイヤの日でない日（serviceDays が false の日）を除く */
export function restrictToServiceDays<T>(
    byDate: Readonly<Record<string, T>>,
    serviceDays: Readonly<Record<string, boolean>>,
): Record<string, T> {
    return Object.fromEntries(
        Object.entries(byDate).filter(([date]) => serviceDays[date] !== false),
    );
}

export interface OperationBoundary {
    other: CalendarDetailsDto;
    side: 'prev' | 'next';
}

/** 表示している月が改正の境目なら、もう一方の改正のダイヤ。境目でなければ null */
export function findBoundary(
    calendar: CalendarDetailsDto,
    calendars: readonly CalendarDetailsDto[],
    bounds: { min: string; max: string },
    month: string,
): OperationBoundary | null {
    if (month === bounds.min) {
        const other = findAdjacentCalendar(calendar, calendars, 'prev');
        if (other) return { other, side: 'prev' };
    }
    if (calendar.endDate && month === bounds.max) {
        const other = findAdjacentCalendar(calendar, calendars, 'next');
        if (other) return { other, side: 'next' };
    }
    return null;
}

/** 境目のリンク。もう一方の改正に同じ番号の運用があるときだけ作る */
export function buildBoundaryLink(
    boundary: OperationBoundary | null,
    operationNumber: string | null,
    others: { calendarId: string; operations: OperationDetailsDto[] } | null,
): { label: string; commands: unknown[] } | null {
    if (
        !boundary ||
        !operationNumber ||
        others?.calendarId !== boundary.other.calendarId ||
        !others.operations.some((o) => o.operationNumber === operationNumber)
    ) {
        return null;
    }
    const { other, side } = boundary;
    return {
        label: `${formatCalendarLabel(other)}の ${operationNumber}運の記録`,
        commands: [
            '/records',
            'operation',
            {
                calendar_id: other.calendarId,
                operation_number: operationNumber,
                month: (side === 'prev'
                    ? (other.endDate ?? other.startDate)
                    : other.startDate
                ).slice(0, 7),
            },
        ],
    };
}

export type OperationView =
    'content' | 'noCalendar' | 'noNumber' | 'operationMissing' | 'error';

/** ページが何を出すか。URL と、取得の結果から決める */
export function resolveOperationView(state: {
    calendarIdParam: string | null;
    hasCalendar: boolean;
    /** サーバーか、今日のダイヤが分かるか（ダイヤの指定が無いときの扱い） */
    canWaitForCalendar: boolean;
    operationNumber: string | null;
    operationsLoaded: boolean;
    operationsError: boolean;
    hasOperation: boolean;
    monthError: boolean;
}): OperationView {
    if (!state.calendarIdParam) {
        return state.canWaitForCalendar ? 'content' : 'noCalendar';
    }
    if (!state.hasCalendar) return 'noCalendar';
    // 運用の一覧が取れていなければ、番号の有無にかかわらず取り直しを案内する
    if (state.operationsLoaded && state.operationsError) return 'error';
    if (!state.operationNumber) return 'noNumber';
    if (state.operationsLoaded && !state.hasOperation) {
        return 'operationMissing';
    }
    if (state.monthError) return 'error';
    return 'content';
}

/**
 * 要約に渡す 2 つの欄。今日のダイヤなら今日の欄（要約が届くまでは null）、
 * そうでなければ月の最後の目撃の欄。
 */
export function buildSummaryEntries(state: {
    hasOperation: boolean;
    isTodaysCalendar: boolean;
    /** 要約が、いま見ている運用の分まで届いて、失敗していない */
    summarySettled: boolean;
    summary: OperationSightingTimeCrossSectionDto | null;
    today: string;
    sightingsByDate: Readonly<Record<string, OperationSightingDetailsDto[]>>;
}): {
    todayEntry: OperationSummaryEntry | null;
    lastEntry: OperationSummaryEntry | null;
} {
    if (!state.hasOperation) return { todayEntry: null, lastEntry: null };
    if (state.isTodaysCalendar) {
        return {
            todayEntry: state.summarySettled
                ? buildTodayEntry(state.summary, state.today)
                : null,
            lastEntry: null,
        };
    }
    return {
        todayEntry: null,
        lastEntry: buildLastEntry(state.sightingsByDate),
    };
}

/** 操作帯の要約。「2026年3月14日改正 平日 70運 2026年12月」 */
export function buildBandSummary(
    calendar: CalendarDetailsDto | null,
    operationNumber: string | null,
    month: string,
): string {
    if (!operationNumber || !calendar) return '運用番号を選んでください';
    const [year, monthNumber] = month.split('-');
    return `${formatCalendarLabel(calendar)} ${operationNumber}運 ${year}年${Number(monthNumber)}月`;
}
