import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';

/** 管理の列車のダイヤの欄の 1 行 */
export interface AdminTripsCalendarOption {
    calendarId: string;
    label: string;
    isSpecial: boolean;
}

/**
 * 欄の並び。定期は渡された順のまま、各定期の直後にそれを最初の親に持つ臨時を
 * startDate の昇順（同じなら calendarName 順）で置く。臨時は 1 回だけ出し、
 * 最初の親が欄に無い臨時は出さない。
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
    return calendars.flatMap((calendar) => [
        {
            calendarId: calendar.calendarId,
            label: calendar.calendarName,
            isSpecial: false,
        },
        ...sortedSpecials
            .filter(
                (special) =>
                    special.parentCalendarIds[0] === calendar.calendarId,
            )
            .map((special) => ({
                calendarId: special.calendarId,
                label: special.calendarName,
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
