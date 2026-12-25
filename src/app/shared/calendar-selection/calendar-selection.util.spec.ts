import { convertToParamMap } from '@angular/router';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import {
    buildCalendarOptions,
    calendarSelectionUrlParams,
    decodeCalendarSelection,
    encodeCalendarSelection,
    isSameCalendarSelection,
    pickTodaysSelection,
    readCalendarSelectionParams,
} from './calendar-selection.util';

const regular = (calendarId: string): CalendarDetailsDto =>
    ({ calendarId, calendarName: calendarId }) as CalendarDetailsDto;

const special = (
    calendarId: string,
    startDate: string,
    parentCalendarIds: string[],
    calendarName = calendarId,
    operationMode: SpecialCalendarDetailsDto['operationMode'] = 'replace',
): SpecialCalendarDetailsDto => ({
    calendarId,
    serviceId: calendarId,
    calendarName,
    startDate,
    endDate: null,
    parentCalendarIds,
    operationMode,
    operatingDates: [],
    replacedTripIds: [],
});

const active = (
    calendarId: string,
    parentCalendarIds: string[],
): ActiveCalendarDto =>
    ({
        calendarId,
        kind: 'special',
        parentCalendarIds,
        operationMode: 'replace',
    }) as ActiveCalendarDto;

describe('calendar-selection.util', () => {
    describe('encode / decode', () => {
        it('定期は親の id だけ、臨時は P:S にする', () => {
            expect(
                encodeCalendarSelection({ calendarId: 'A', specialId: null }),
            ).toBe('A');
            expect(
                encodeCalendarSelection({ calendarId: 'A', specialId: 'S1' }),
            ).toBe('A:S1');
        });

        it('decode は encode の逆で、空は null', () => {
            expect(decodeCalendarSelection('A:S1')).toEqual({
                calendarId: 'A',
                specialId: 'S1',
            });
            expect(decodeCalendarSelection('A')).toEqual({
                calendarId: 'A',
                specialId: null,
            });
            expect(decodeCalendarSelection('')).toBeNull();
        });
    });

    describe('isSameCalendarSelection', () => {
        it('親と臨時の両方を比べる', () => {
            const a = { calendarId: 'A', specialId: null };
            expect(isSameCalendarSelection(a, { ...a })).toBe(true);
            expect(
                isSameCalendarSelection(a, { calendarId: 'A', specialId: 'S' }),
            ).toBe(false);
            expect(isSameCalendarSelection(a, null)).toBe(false);
            expect(isSameCalendarSelection(null, null)).toBe(true);
        });
    });

    describe('buildCalendarOptions', () => {
        const calendars = [regular('A'), regular('B')];
        const specials = [
            special('S2', '2026-12-30', ['A']),
            special('S1', '2026-12-25', ['A'], 'S1', 'none'),
            special('S3', '2026-12-30', ['A', 'B']),
        ];

        it('定期のあとに親ごとの臨時を startDate 昇順で並べ、親が 2 つなら両方に出す', () => {
            expect(
                buildCalendarOptions(calendars, specials).map((o) => o.value),
            ).toEqual(['A', 'A:S1', 'A:S2', 'A:S3', 'B', 'B:S3']);
        });

        it('startDate が同じなら calendarName 順', () => {
            const result = buildCalendarOptions(
                [regular('A')],
                [
                    special('X', '2026-12-30', ['A'], 'b'),
                    special('Y', '2026-12-30', ['A'], 'a'),
                ],
            );
            expect(result.map((o) => o.value)).toEqual(['A', 'A:Y', 'A:X']);
        });

        it('定期は渡された順のままで、中身を持つ', () => {
            const result = buildCalendarOptions(
                [regular('B'), regular('A')],
                [],
            );
            expect(result.map((o) => o.value)).toEqual(['B', 'A']);
            expect(result[0].special).toBeNull();
            expect(result[0].calendar.calendarId).toBe('B');
            expect(result[0].selection).toEqual({
                calendarId: 'B',
                specialId: null,
            });
        });

        it('臨時の行は臨時と親を持つ。運用なしの臨時も出る', () => {
            const option = buildCalendarOptions(calendars, specials).find(
                (o) => o.value === 'A:S1',
            );
            expect(option?.special?.operationMode).toBe('none');
            expect(option?.calendar.calendarId).toBe('A');
        });

        it('親が欄に無い臨時は出さない', () => {
            const result = buildCalendarOptions(
                [regular('A')],
                [special('S9', '2026-12-25', ['Z'])],
            );
            expect(result.map((o) => o.value)).toEqual(['A']);
        });
    });

    describe('readCalendarSelectionParams', () => {
        const C = '11111111-1111-4111-8111-111111111111';
        const S = '22222222-2222-4222-8222-222222222222';

        it('両方 UUID なら ok', () => {
            expect(
                readCalendarSelectionParams(
                    convertToParamMap({ calendar_id: C, special_id: S }),
                ),
            ).toEqual({
                kind: 'ok',
                value: { calendarId: C, specialId: S },
            });
        });

        it('calendar_id だけなら specialId は null', () => {
            expect(
                readCalendarSelectionParams(
                    convertToParamMap({ calendar_id: C }),
                ),
            ).toEqual({
                kind: 'ok',
                value: { calendarId: C, specialId: null },
            });
        });

        it('どちらも無ければ none', () => {
            expect(readCalendarSelectionParams(convertToParamMap({}))).toEqual({
                kind: 'none',
            });
        });

        it('special_id が UUID でない、または special_id だけなら invalid', () => {
            expect(
                readCalendarSelectionParams(
                    convertToParamMap({ calendar_id: C, special_id: 'abc' }),
                ),
            ).toEqual({ kind: 'invalid' });
            expect(
                readCalendarSelectionParams(
                    convertToParamMap({ special_id: S }),
                ),
            ).toEqual({ kind: 'invalid' });
            expect(
                readCalendarSelectionParams(
                    convertToParamMap({ calendar_id: 'undefined' }),
                ),
            ).toEqual({ kind: 'invalid' });
        });
    });

    describe('calendarSelectionUrlParams', () => {
        it('臨時があるときだけ special_id を付ける', () => {
            expect(
                calendarSelectionUrlParams({
                    calendarId: 'A',
                    specialId: null,
                }),
            ).toEqual({ calendar_id: 'A' });
            expect(
                calendarSelectionUrlParams({
                    calendarId: 'A',
                    specialId: 'S',
                }),
            ).toEqual({ calendar_id: 'A', special_id: 'S' });
        });
    });

    describe('pickTodaysSelection', () => {
        it('臨時が 1 つなら、今日の定期に入る親と組にする', () => {
            expect(
                pickTodaysSelection(['A'], [active('S', ['B', 'A'])]),
            ).toEqual({ calendarId: 'A', specialId: 'S' });
        });

        it('今日の定期に入る親が無ければ親の先頭', () => {
            expect(
                pickTodaysSelection(['X'], [active('S', ['B', 'A'])]),
            ).toEqual({ calendarId: 'B', specialId: 'S' });
        });

        it('臨時が 2 つなら今日の定期だけ', () => {
            expect(
                pickTodaysSelection(
                    ['A'],
                    [active('S1', ['A']), active('S2', ['A'])],
                ),
            ).toEqual({ calendarId: 'A', specialId: null });
        });

        it('臨時が 0 なら今日の定期だけ', () => {
            expect(pickTodaysSelection(['A'], [])).toEqual({
                calendarId: 'A',
                specialId: null,
            });
        });

        it('定期も臨時も無ければ null', () => {
            expect(pickTodaysSelection([], [])).toBeNull();
            expect(
                pickTodaysSelection(
                    [],
                    [active('S1', ['A']), active('S2', ['A'])],
                ),
            ).toBeNull();
        });
    });
});
