import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import {
    buildAdminTripsCalendarOptions,
    filterTripSummaries,
} from './admin-trips-list.util';

function cal(id: string): CalendarDetailsDto {
    return { calendarId: id, calendarName: `定期${id}` } as CalendarDetailsDto;
}
function sp(
    id: string,
    parents: string[],
    startDate = '2026-01-01',
    name = `臨時${id}`,
): SpecialCalendarDetailsDto {
    return {
        calendarId: id,
        calendarName: name,
        parentCalendarIds: parents,
        startDate,
    } as SpecialCalendarDetailsDto;
}
function trip(tripNumber: string): TripSummaryDto {
    return { tripId: tripNumber, tripNumber } as TripSummaryDto;
}

describe('buildAdminTripsCalendarOptions', () => {
    it('定期の順に、各定期の直後へ臨時を startDate 昇順・同じなら名前順で置く', () => {
        const result = buildAdminTripsCalendarOptions(
            [cal('A'), cal('B')],
            [
                sp('s3', ['A'], '2026-03-01'),
                sp('s2', ['A'], '2026-02-01', 'b'),
                sp('s1', ['A'], '2026-02-01', 'a'),
                sp('s4', ['B']),
            ],
        );
        expect(result.map((o) => o.calendarId)).toEqual([
            'A',
            's1',
            's2',
            's3',
            'B',
            's4',
        ]);
        expect(result.map((o) => o.isSpecial)).toEqual([
            false,
            true,
            true,
            true,
            false,
            true,
        ]);
        expect(result[0].label).toBe('定期A');
    });

    it('親が 2 つの臨時は最初の親の下に 1 回だけ出す', () => {
        const result = buildAdminTripsCalendarOptions(
            [cal('A'), cal('B')],
            [sp('s1', ['A', 'B'])],
        );
        expect(result.map((o) => o.calendarId)).toEqual(['A', 's1', 'B']);
    });

    it('最初の親が欄に無く 2 番目の親が欄にある臨時は 2 番目の親の下に出る', () => {
        const result = buildAdminTripsCalendarOptions(
            [cal('A'), cal('B')],
            [sp('s1', ['X', 'B'])],
        );
        expect(result.map((o) => o.calendarId)).toEqual(['A', 'B', 's1']);
    });

    it('親が欄に無い臨時は出さない', () => {
        const result = buildAdminTripsCalendarOptions(
            [cal('A')],
            [sp('s1', ['X'])],
        );
        expect(result.map((o) => o.calendarId)).toEqual(['A']);
    });
});

describe('filterTripSummaries', () => {
    const trips = [trip('B2216K'), trip('A101'), trip('B2217K')];

    it('空や空白だけなら全部を返す', () => {
        expect(filterTripSummaries(trips, '')).toEqual(trips);
        expect(filterTripSummaries(trips, '   ')).toEqual(trips);
    });

    it('大文字小文字を区別せず含むもので絞り、並びを変えない', () => {
        expect(
            filterTripSummaries(trips, ' b22 ').map((t) => t.tripNumber),
        ).toEqual(['B2216K', 'B2217K']);
    });

    it('当たらなければ空', () => {
        expect(filterTripSummaries(trips, 'zzz')).toEqual([]);
    });
});
