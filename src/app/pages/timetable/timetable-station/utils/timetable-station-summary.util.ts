import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { formatCalendarSummaryPart } from 'src/app/core/utils/format-calendar-summary-label.util';
import {
    ControlBandSummaryPart,
    joinSummaryParts,
} from 'src/app/shared/control-band/control-band-summary.util';

/** 細帯の要約。例「横浜」「2026/3/14改正 平日」「下り」。何の表か（駅・ダイヤ）→ 向きの順（docs/design.md 操作帯） */
export function formatTimetableStationSummary(params: {
    stationName: string | null | undefined;
    calendar:
        | Pick<CalendarDetailsDto, 'calendarName' | 'startDate'>
        | null
        | undefined;
    /** 選んだ臨時ダイヤ。名前はダイヤのあと、向きの前に置く */
    special?: Pick<SpecialCalendarDetailsDto, 'calendarName'> | null;
    directionLabel: string | null | undefined;
}): ControlBandSummaryPart[] {
    return joinSummaryParts([
        params.stationName,
        params.calendar ? formatCalendarSummaryPart(params.calendar) : null,
        params.special?.calendarName,
        params.directionLabel,
    ]);
}
