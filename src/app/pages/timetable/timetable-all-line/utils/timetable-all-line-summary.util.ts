import { formatCalendarSummaryPart } from 'src/app/core/utils/format-calendar-summary-label.util';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import {
    ControlBandSummaryPart,
    joinSummaryParts,
} from 'src/app/shared/control-band/control-band-summary.util';

/**
 * 細帯の要約の頭。例「2026/3/14改正 平日」「下り」。後ろに路線の絞り込みが続く。
 * 何の表か（ダイヤ）→ 向きの順に並べる（docs/design.md 操作帯）
 */
export function formatTimetableAllLineSummaryLead(params: {
    calendar:
        | Pick<CalendarDetailsDto, 'calendarName' | 'startDate'>
        | null
        | undefined;
    /** 選んだ臨時ダイヤ。名前はダイヤのあと、向きの前に置く */
    special?: Pick<SpecialCalendarDetailsDto, 'calendarName'> | null;
    directionLabel: string | null | undefined;
}): ControlBandSummaryPart[] {
    return joinSummaryParts([
        params.calendar ? formatCalendarSummaryPart(params.calendar) : null,
        params.special?.calendarName,
        params.directionLabel,
    ]);
}
