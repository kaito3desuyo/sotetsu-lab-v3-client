import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { operationNumbersOf, tripHour } from './admin-trips-filter.util';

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

/** 一覧の 1 項目。時間ごとの見出しか、列車の行 */
export type AdminTripsListItem =
    | { kind: 'heading'; key: string; hour: number }
    | {
          kind: 'trip';
          key: string;
          trip: TripSummaryDto;
          operations: string[];
      };

/**
 * 一覧を、始発の時刻の「時」で区切って見出しを挟む。並びは渡された順のまま、
 * 時が変わるところで見出しを置く。始発の時刻が無い列車は、前の見出しの下に続ける
 */
export function buildAdminTripsListItems(
    trips: readonly TripSummaryDto[],
    operationNumbers: ReadonlyMap<string, string>,
): AdminTripsListItem[] {
    const items: AdminTripsListItem[] = [];
    let current: number | null = null;
    for (const trip of trips) {
        const hour = tripHour(trip.firstDays, trip.firstTime);
        if (hour !== null && hour !== current) {
            current = hour;
            items.push({
                kind: 'heading',
                key: `hour-${hour}-${items.length}`,
                hour,
            });
        }
        items.push({
            kind: 'trip',
            key: trip.tripId,
            trip,
            operations: operationNumbersOf(trip, operationNumbers),
        });
    }
    return items;
}
