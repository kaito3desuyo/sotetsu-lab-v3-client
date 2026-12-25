import { ParamMap } from '@angular/router';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { parseUuid, readUrlParam } from 'src/app/shared/url-params/url-param';

/** 親の定期ダイヤと、その上の臨時ダイヤ（無ければ null）の組 */
export interface CalendarSelection {
    calendarId: string;
    specialId: string | null;
}

/** ダイヤを選ぶ欄の 1 行 */
export interface CalendarOption {
    /** `mat-select` の値。`encodeCalendarSelection` の結果 */
    value: string;
    selection: CalendarSelection;
    calendar: CalendarDetailsDto;
    special: SpecialCalendarDetailsDto | null;
}

/** 定期は `P`、臨時は `P:S` */
export function encodeCalendarSelection(selection: CalendarSelection): string {
    return selection.specialId === null
        ? selection.calendarId
        : `${selection.calendarId}:${selection.specialId}`;
}

export function decodeCalendarSelection(
    value: string,
): CalendarSelection | null {
    const parts = value.split(':');
    if (parts.length > 2 || parts.some((part) => part === '')) return null;
    return { calendarId: parts[0], specialId: parts[1] ?? null };
}

export function isSameCalendarSelection(
    a: CalendarSelection | null,
    b: CalendarSelection | null,
): boolean {
    if (a === null || b === null) return a === b;
    return a.calendarId === b.calendarId && a.specialId === b.specialId;
}

/**
 * 欄の並び。定期は渡された順のまま、各定期の直後にその親を持つ臨時を
 * startDate の昇順（同じなら calendarName 順）で置く。親が欄に無い臨時は出さない。
 */
export function buildCalendarOptions(
    calendars: readonly CalendarDetailsDto[],
    specials: readonly SpecialCalendarDetailsDto[],
): CalendarOption[] {
    const sortedSpecials = [...specials].sort(
        (a, b) =>
            a.startDate.localeCompare(b.startDate) ||
            a.calendarName.localeCompare(b.calendarName),
    );
    return calendars.flatMap((calendar) => {
        const regularSelection: CalendarSelection = {
            calendarId: calendar.calendarId,
            specialId: null,
        };
        const regular: CalendarOption = {
            value: encodeCalendarSelection(regularSelection),
            selection: regularSelection,
            calendar,
            special: null,
        };
        const children = sortedSpecials
            .filter((special) =>
                special.parentCalendarIds.includes(calendar.calendarId),
            )
            .map((special): CalendarOption => {
                const selection: CalendarSelection = {
                    calendarId: calendar.calendarId,
                    specialId: special.calendarId,
                };
                return {
                    value: encodeCalendarSelection(selection),
                    selection,
                    calendar,
                    special,
                };
            });
        return [regular, ...children];
    });
}

/** `calendar_id` と `special_id` を読む。`special_id` だけある・どちらかが UUID でないなら invalid */
export function readCalendarSelectionParams(
    paramMap: ParamMap,
):
    | { kind: 'ok'; value: CalendarSelection }
    | { kind: 'none' }
    | { kind: 'invalid' } {
    const calendar = readUrlParam(paramMap.get('calendar_id'), parseUuid);
    const special = readUrlParam(paramMap.get('special_id'), parseUuid);
    if (calendar.kind === 'invalid' || special.kind === 'invalid') {
        return { kind: 'invalid' };
    }
    if (calendar.kind === 'missing') {
        return special.kind === 'missing'
            ? { kind: 'none' }
            : { kind: 'invalid' };
    }
    return {
        kind: 'ok',
        value: {
            calendarId: calendar.value,
            specialId: special.kind === 'ok' ? special.value : null,
        },
    };
}

export function calendarSelectionUrlParams(selection: CalendarSelection): {
    calendar_id: string;
    special_id?: string;
} {
    return selection.specialId === null
        ? { calendar_id: selection.calendarId }
        : {
              calendar_id: selection.calendarId,
              special_id: selection.specialId,
          };
}

/**
 * URL にダイヤが無いときに選ぶ組。今日の臨時がちょうど 1 つならその臨時と親、
 * それ以外は今日の定期ダイヤの先頭。どちらも無ければ null。
 */
export function pickTodaysSelection(
    todaysCalendarIds: readonly string[],
    todaysSpecials: readonly ActiveCalendarDto[],
): CalendarSelection | null {
    if (todaysSpecials.length === 1) {
        const special = todaysSpecials[0];
        const parentId =
            special.parentCalendarIds.find((id) =>
                todaysCalendarIds.includes(id),
            ) ?? special.parentCalendarIds[0];
        if (parentId !== undefined) {
            return { calendarId: parentId, specialId: special.calendarId };
        }
    }
    const first = todaysCalendarIds[0];
    return first === undefined ? null : { calendarId: first, specialId: null };
}
