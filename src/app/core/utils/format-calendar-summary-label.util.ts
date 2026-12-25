import { format, parse } from 'date-fns';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { ControlBandSummaryPart } from 'src/app/shared/control-band/control-band-summary.util';

/**
 * 折り畳みパネルのヘッダー要約向けにダイヤ（カレンダー）を短いラベルへ整形する純関数。
 * 例: '2026/3/14改正 土休日'。startDate がなければダイヤ名のみを返す。
 */
export function formatCalendarSummaryLabel(
    calendar: Partial<Pick<CalendarDetailsDto, 'calendarName' | 'startDate'>>,
): string {
    const name = calendar.calendarName ?? '';
    if (!calendar.startDate) {
        return name;
    }
    const revisedOn = format(
        parse(calendar.startDate, 'yyyy-MM-dd', new Date()),
        'yyyy/M/d改正',
    );
    return [revisedOn, name].filter((part) => !!part).join(' ');
}

/**
 * 操作帯の要約の項目にするダイヤ。通常は「2026/3/14改正 土休日」、狭い幅では年と
 * ダイヤ名の末尾の「ダイヤ」を落として「3/14改正 土休日」にする。
 * startDate がなければダイヤ名だけ（臨時ダイヤは呼ぶ側が startDate を渡さない）。
 */
export function formatCalendarSummaryPart(
    calendar: Partial<Pick<CalendarDetailsDto, 'calendarName' | 'startDate'>>,
): ControlBandSummaryPart {
    const name = calendar.calendarName ?? '';
    const shortName = name.replace(/(.)ダイヤ$/, '$1');
    const text = formatCalendarSummaryLabel(calendar);
    if (!calendar.startDate) return { text, short: shortName };
    const revisedOn = format(
        parse(calendar.startDate, 'yyyy-MM-dd', new Date()),
        'M/d改正',
    );
    return {
        text,
        short: [revisedOn, shortName].filter((part) => !!part).join(' '),
    };
}
