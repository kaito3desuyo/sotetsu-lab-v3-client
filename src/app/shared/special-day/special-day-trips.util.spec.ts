import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import {
    buildSpecialTripMarks,
    SpecialTripContext,
} from '../special-trip-note/special-trip-note.util';
import {
    filterTripBlocksForSpecialDay,
    isTripOnSpecialDay,
    narrowContextToSpecial,
    specialDayFilterFromList,
    specialDayFilterOf,
} from './special-day-trips.util';

const special = (calendarId: string, replacedTripIds: string[]) => ({
    calendarId,
    calendarName: calendarId,
    dates: '12/31',
    operatingDates: ['2026-12-31'],
    replacedTripIds,
});

const context: SpecialTripContext = {
    openCalendarId: 'p',
    specials: [special('s1', ['r1']), special('s2', ['r2'])],
    cancelDates: '12/31',
};

const a = { tripId: 'a', calendarId: 'p' };
const r1 = { tripId: 'r1', calendarId: 'c' };
const r2 = { tripId: 'r2', calendarId: 'c' };
const x = { tripId: 'x', calendarId: 's1' };
const y = { tripId: 'y', calendarId: 's2' };

describe('special-day-trips.util', () => {
    describe('specialDayFilterOf', () => {
        it('S があれば全臨時の id と S の置き換える列車を持つ', () => {
            const filter = specialDayFilterOf(context, 's1');
            expect(filter?.specialId).toBe('s1');
            expect([...(filter?.specialCalendarIds ?? [])]).toEqual([
                's1',
                's2',
            ]);
            expect([...(filter?.replacedTripIds ?? [])]).toEqual(['r1']);
        });

        it('一覧に無い S・null は null', () => {
            expect(specialDayFilterOf(context, 'zz')).toBeNull();
            expect(specialDayFilterOf(context, null)).toBeNull();
            expect(specialDayFilterOf(null, 's1')).toBeNull();
        });
    });

    describe('isTripOnSpecialDay', () => {
        it('S の日に走る列車だけ true', () => {
            const filter = specialDayFilterOf(context, 's1');
            expect(isTripOnSpecialDay(a, filter)).toBe(true);
            expect(isTripOnSpecialDay(r1, filter)).toBe(false);
            expect(isTripOnSpecialDay(r2, filter)).toBe(true);
            expect(isTripOnSpecialDay(x, filter)).toBe(true);
            expect(isTripOnSpecialDay(y, filter)).toBe(false);
        });

        it('filter が null ならすべて true', () => {
            for (const t of [a, r1, r2, x, y]) {
                expect(isTripOnSpecialDay(t, null)).toBe(true);
            }
        });
    });

    describe('filterTripBlocksForSpecialDay', () => {
        it('列車を絞り、空になったブロックを外す。元は変えない', () => {
            const blocks = [{ trips: [r1] }, { trips: [a, y] }];
            const result = filterTripBlocksForSpecialDay(
                blocks,
                specialDayFilterOf(context, 's1'),
            );
            expect(result).toEqual([{ trips: [a] }]);
            expect(blocks).toEqual([{ trips: [r1] }, { trips: [a, y] }]);
            expect(blocks[1].trips).toEqual([a, y]);
        });

        it('filter が null なら同じ配列', () => {
            const blocks = [{ trips: [a] }];
            expect(filterTripBlocksForSpecialDay(blocks, null)).toBe(blocks);
        });
    });

    describe('narrowContextToSpecial', () => {
        it('S だけに絞り、cancelDates は null', () => {
            const narrowed = narrowContextToSpecial(context, 's1');
            expect(narrowed?.openCalendarId).toBe('p');
            expect(narrowed?.specials.map((s) => s.calendarId)).toEqual(['s1']);
            expect(narrowed?.cancelDates).toBeNull();
        });

        it('一覧に無い S は null、specialId が null なら context のまま', () => {
            expect(narrowContextToSpecial(context, 'zz')).toBeNull();
            expect(narrowContextToSpecial(context, null)).toBe(context);
            expect(narrowContextToSpecial(null, null)).toBeNull();
        });

        it('buildSpecialTripMarks と組むと S の列車だけに印が付く', () => {
            const { marks } = buildSpecialTripMarks(
                narrowContextToSpecial(context, 's1'),
                [a, r2, x],
                'p',
            );
            expect(marks.get('x')).toBe('special');
            expect(marks.has('r2')).toBe(false);
            expect(marks.has('a')).toBe(false);
        });
    });
});

describe('specialDayFilterFromList', () => {
    const detail = (
        calendarId: string,
        parentCalendarIds: string[],
        replacedTripIds: string[] = [],
    ) =>
        ({
            calendarId,
            parentCalendarIds,
            replacedTripIds,
        }) as unknown as SpecialCalendarDetailsDto;
    const list = [
        detail('s1', ['p'], ['r1']),
        detail('s2', ['p', 'q'], ['r2']),
        detail('s3', ['q'], ['r3']),
    ];

    it('親に P を持つ臨時の id と、S の置き換える列車を持つ', () => {
        const filter = specialDayFilterFromList(list, 'p', 's1');
        expect(filter?.specialId).toBe('s1');
        expect([...(filter?.specialCalendarIds ?? [])]).toEqual(['s1', 's2']);
        expect([...(filter?.replacedTripIds ?? [])]).toEqual(['r1']);
    });

    it('S の親に P が無い組は null', () => {
        expect(specialDayFilterFromList(list, 'p', 's3')).toBeNull();
        expect(specialDayFilterFromList(list, 'zz', 's1')).toBeNull();
    });

    it('一覧に無い S・specialId が null は null', () => {
        expect(specialDayFilterFromList(list, 'p', 'zz')).toBeNull();
        expect(specialDayFilterFromList(list, 'p', null)).toBeNull();
    });
});
