import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';

/** 管理の列車のダイヤの欄の 1 行 */
export interface AdminTripsCalendarOption {
    calendarId: string;
    label: string;
    /** 定期ダイヤの改正日（yyyy-MM-dd）。臨時ダイヤは null */
    startDate: string | null;
    isSpecial: boolean;
}

/**
 * 欄の並び。定期は渡された順のまま、各定期の直後に親のうち欄にある最初の親の下に臨時を
 * startDate の昇順（同じなら calendarName 順）で置く。臨時は 1 回だけ出し、
 * どの親も欄に無い臨時は出さない。
 */
export function buildAdminTripsCalendarOptions(
    calendars: readonly CalendarDetailsDto[],
    specials: readonly SpecialCalendarDetailsDto[],
): AdminTripsCalendarOption[] {
    const sortedSpecials = [...specials].sort(
        (a, b) =>
            a.startDate.localeCompare(b.startDate) ||
            a.calendarName.localeCompare(b.calendarName),
    );
    const calendarIds = new Set(calendars.map((c) => c.calendarId));
    const parentOf = (special: SpecialCalendarDetailsDto): string | undefined =>
        special.parentCalendarIds.find((id) => calendarIds.has(id));
    return calendars.flatMap((calendar) => [
        {
            calendarId: calendar.calendarId,
            label: calendar.calendarName,
            startDate: calendar.startDate ?? null,
            isSpecial: false,
        },
        ...sortedSpecials
            .filter((special) => parentOf(special) === calendar.calendarId)
            .map((special) => ({
                calendarId: special.calendarId,
                label: special.calendarName,
                startDate: null,
                isSpecial: true,
            })),
    ]);
}

/** 列車番号に query を含む列車だけにする。前後の空白は除き、空なら全部。大文字小文字は区別せず、並びは変えない */
export function filterTripSummaries(
    trips: TripSummaryDto[],
    tripNumberQuery: string,
): TripSummaryDto[] {
    const query = tripNumberQuery.trim().toLowerCase();
    if (query === '') return trips;
    return trips.filter((trip) =>
        trip.tripNumber.toLowerCase().includes(query),
    );
}
