import { ControlBandSummaryPart } from 'src/app/shared/control-band/control-band-summary.util';
import { getDaysInMonth } from 'date-fns';
import { toRailwayDateKey } from 'src/app/core/utils/railway-day';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { OperationRouteRow } from '../components/records-operation-route/records-operation-route.component';
import { OperationSummaryEntry } from '../components/records-operation-summary/records-operation-summary.component';
import { collapseRepeated } from '../../shared/collapse-repeated.util';
import { formatCalendarLabel } from './operation-calendar.util';

type OperationsByCalendar = Readonly<
    Record<string, readonly OperationDetailsDto[]>
>;

/**
 * 要約の今日の欄。編成は、引き継ぎ（sightedAsOperation あり）なら推定した編成（「?」）、
 * 無ければ最新の目撃の編成。最新の目撃の鉄道日が今日でなければ編成は null。
 * 引き継ぎでも、今日の目撃を暦と同じくまとめた最後が同じ編成の目撃なら「?」を付けない。
 */
export function buildTodayEntry(
    summary: OperationSightingTimeCrossSectionDto | null,
    today: string,
    todaySightings: readonly OperationSightingDetailsDto[] = [],
): OperationSummaryEntry {
    const latest = summary?.latestSighting;
    const isToday = !!latest && toRailwayDateKey(latest.sightingTime) === today;
    const inferred = !!summary?.sightedAsOperation;
    const formationNumber = !isToday
        ? null
        : ((inferred
              ? summary?.expectedSighting?.formation?.formationNumber
              : latest.formation?.formationNumber) ?? null);
    const lastOfDay = collapseByFormation(todaySightings).at(-1);
    const sightedToday =
        !!lastOfDay &&
        !lastOfDay.inferred &&
        lastOfDay.formationNumber === formationNumber;
    return {
        formationNumber,
        inferred: formationNumber !== null && inferred && !sightedToday,
        date: today,
    };
}

/** その日の目撃を、暦のマスと同じく続けて同じ編成ごとにまとめる */
function collapseByFormation(
    sightings: readonly OperationSightingDetailsDto[],
) {
    return collapseRepeated(
        sightings.map((s) => ({
            id: s.operationSightingId,
            formationNumber: s.formation?.formationNumber ?? null,
            inferred: !!s.sightedAsOperation,
        })),
        (entry) => entry.formationNumber,
    );
}

/** 月の目撃の、最後の日の最後の目撃（暦のマスと同じくまとめたもの）。無ければ null */
export function buildLastEntry(
    sightingsByDate: Readonly<Record<string, OperationSightingDetailsDto[]>>,
): OperationSummaryEntry | null {
    const date = Object.keys(sightingsByDate)
        .filter((key) => sightingsByDate[key].length > 0)
        .sort()
        .at(-1);
    if (!date) return null;
    const last = collapseByFormation(sightingsByDate[date]).at(-1)!;
    return {
        formationNumber: last.formationNumber,
        inferred: last.inferred,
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

export type OperationView =
    'content' | 'noNumber' | 'operationMissing' | 'error';

/** ページが何を出すか。URL と、取得の結果から決める */
export function resolveOperationView(state: {
    operationNumber: string | null;
    /** 月に出てくるダイヤの運用の一覧が、データも無いまま取得に失敗している */
    listsError: boolean;
    /** 月のダイヤの日と運用の一覧が揃い、どのダイヤにもその番号が無い */
    numberMissing: boolean;
    monthError: boolean;
}): OperationView {
    if (!state.operationNumber) return 'noNumber';
    if (state.listsError || state.monthError) return 'error';
    if (state.numberMissing) return 'operationMissing';
    return 'content';
}

/** ids の全部について、データがあるか、取得に失敗した（データがあればそれを優先） */
export function areAllSettled(
    ids: readonly string[],
    data: Readonly<Record<string, unknown>>,
    errors: readonly string[],
): boolean {
    return ids.every((id) => !!data[id] || errors.includes(id));
}

/** ids のどれかが、データも無いまま取得に失敗している */
export function hasUnrecoveredError(
    ids: readonly string[],
    data: Readonly<Record<string, unknown>>,
    errors: readonly string[],
): boolean {
    return ids.some((id) => !data[id] && errors.includes(id));
}

/** 今日のダイヤにその番号の運用があるか。一覧が揃うまでは 'unknown' */
export function resolveTodayHasNumber(state: {
    todayCalendarIds: readonly string[];
    operationNumber: string;
    operationsByCalendar: OperationsByCalendar;
    operationsErrorCalendars: readonly string[];
}): 'yes' | 'no' | 'unknown' {
    const { todayCalendarIds, operationNumber } = state;
    if (
        todayCalendarIds.some((id) =>
            state.operationsByCalendar[id]?.some(
                (o) => o.operationNumber === operationNumber,
            ),
        )
    ) {
        return 'yes';
    }
    return areAllSettled(
        todayCalendarIds,
        state.operationsByCalendar,
        state.operationsErrorCalendars,
    )
        ? 'no'
        : 'unknown';
}

/**
 * 月の各日の「その日のダイヤにその番号があるか」。ダイヤの無い日は false。
 * 運用の一覧がまだ無いダイヤの日は入れない（薄くしない）。
 */
export function buildMonthNumberDays(
    month: string,
    dayCalendars: Readonly<Record<string, string>>,
    numberDays: Readonly<Record<string, boolean>>,
): Record<string, boolean> {
    const [year, monthNumber] = month.split('-').map(Number);
    const first = new Date(year, monthNumber - 1, 1);
    first.setFullYear(year);
    const result: Record<string, boolean> = {};
    for (let day = 1; day <= getDaysInMonth(first); day++) {
        const date = `${month}-${String(day).padStart(2, '0')}`;
        if (!dayCalendars[date]) result[date] = false;
        else if (numberDays[date] !== undefined)
            result[date] = numberDays[date];
    }
    return result;
}

/** 行路のカードの行。行路が取れなかった運用の行は出さない */
export function buildRouteCardRows(
    rows: readonly {
        calendar: CalendarDetailsDto;
        operation: OperationDetailsDto;
    }[],
    tripsByOperation: Readonly<Record<string, OperationTripsDto>>,
): OperationRouteRow[] {
    return rows.flatMap((row) => {
        const trips = tripsByOperation[row.operation.operationId];
        return trips
            ? [
                  {
                      calendarLabel: formatCalendarLabel(row.calendar),
                      calendarId: row.calendar.calendarId,
                      trips,
                  },
              ]
            : [];
    });
}

/**
 * 運用番号を開いて最初の月の骨組みを外してよいか。ダイヤの日、月のダイヤの運用の一覧、
 * 各行の行路、（今日のダイヤにその番号があるなら）要約が揃ったとき。
 */
export function isFirstMonthSettled(state: {
    datesSettled: boolean;
    monthCalendarIds: readonly string[];
    operationsByCalendar: OperationsByCalendar;
    operationsErrorCalendars: readonly string[];
    rowOperationIds: readonly string[];
    tripsByOperation: Readonly<Record<string, unknown>>;
    tripsErrorOperations: readonly string[];
    todayHasNumber: 'yes' | 'no' | 'unknown';
    summarySettled: boolean;
}): boolean {
    return (
        state.datesSettled &&
        areAllSettled(
            state.monthCalendarIds,
            state.operationsByCalendar,
            state.operationsErrorCalendars,
        ) &&
        areAllSettled(
            state.rowOperationIds,
            state.tripsByOperation,
            state.tripsErrorOperations,
        ) &&
        state.todayHasNumber !== 'unknown' &&
        (state.todayHasNumber === 'no' || state.summarySettled)
    );
}

/**
 * 要約に渡す 2 つの欄。今日のダイヤにその番号があれば今日の欄（要約が届くまでは null）、
 * そうでなければ月の最後の目撃の欄。
 */
export function buildSummaryEntries(state: {
    hasNumber: boolean;
    todayHasNumber: boolean;
    /** 要約が、いま見ている番号の分まで届いて、失敗していない */
    summarySettled: boolean;
    summary: OperationSightingTimeCrossSectionDto | null;
    today: string;
    sightingsByDate: Readonly<Record<string, OperationSightingDetailsDto[]>>;
}): {
    todayEntry: OperationSummaryEntry | null;
    lastEntry: OperationSummaryEntry | null;
} {
    if (!state.hasNumber) return { todayEntry: null, lastEntry: null };
    if (state.todayHasNumber) {
        return {
            todayEntry: state.summarySettled
                ? buildTodayEntry(
                      state.summary,
                      state.today,
                      state.sightingsByDate[state.today] ?? [],
                  )
                : null,
            lastEntry: null,
        };
    }
    return {
        todayEntry: null,
        lastEntry: buildLastEntry(state.sightingsByDate),
    };
}

/** 操作帯の要約。「70運」「2026年12月」 */
export function buildBandSummary(
    operationNumber: string | null,
    month: string,
): ControlBandSummaryPart[] {
    if (!operationNumber) return [{ text: '運用番号を選択してください' }];
    const [year, monthNumber] = month.split('-');
    return [
        { text: `${operationNumber}運` },
        { text: `${year}年${Number(monthNumber)}月` },
    ];
}
