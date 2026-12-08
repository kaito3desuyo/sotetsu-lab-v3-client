import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import {
    buildCalendarChoices,
    buildServiceDays,
    formatCalendarLabel,
    isServiceDay,
    operationMonthBounds,
    parseOperationMonth,
} from './operation-calendar.util';

const weekday = {
    calendarId: 'w26',
    calendarName: '平日ダイヤ',
    startDate: '2026-03-14',
    endDate: null,
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    sunday: false,
} as CalendarDetailsDto;
const holiday = {
    ...weekday,
    calendarId: 'h26',
    calendarName: '土休日ダイヤ',
    monday: false,
    tuesday: false,
    wednesday: false,
    thursday: false,
    friday: false,
    saturday: true,
    sunday: true,
} as CalendarDetailsDto;
const oldWeekday = {
    ...weekday,
    calendarId: 'w25',
    startDate: '2025-03-15',
    endDate: '2026-03-13',
} as CalendarDetailsDto;
const special = {
    ...weekday,
    calendarId: 's23',
    calendarName: '2023年11月JR渋谷駅工事臨時ダイヤ',
    startDate: '2023-03-18',
    endDate: '2024-03-15',
    monday: false,
    tuesday: false,
    wednesday: false,
    thursday: false,
    friday: false,
} as CalendarDetailsDto;
const bunka = [
    { calendarId: 'w26', date: '2026-11-03', exceptionType: 2 },
    { calendarId: 'h26', date: '2026-11-03', exceptionType: 1 },
] as CalendarDateDetailsDto[];

describe('operation-calendar.util', () => {
    it('平日ダイヤは平日が true、土日と除外の祝日が false', () => {
        const days = buildServiceDays(weekday, '2026-11', bunka);
        expect(days['2026-11-02']).toBe(true); // 月
        expect(days['2026-11-03']).toBe(false); // 文化の日（除外）
        expect(days['2026-11-07']).toBe(false); // 土
        expect(Object.keys(days)).toHaveLength(30);
    });
    it('土休日ダイヤは追加の祝日が true', () =>
        expect(isServiceDay(holiday, '2026-11-03', bunka)).toBe(true));
    it('施行期間の外は false', () => {
        expect(isServiceDay(oldWeekday, '2026-03-13', [])).toBe(true);
        expect(isServiceDay(oldWeekday, '2026-03-16', [])).toBe(false);
        expect(isServiceDay(weekday, '2026-03-13', [])).toBe(false);
    });
    it('臨時ダイヤは追加の日だけ true', () => {
        expect(
            isServiceDay(special, '2023-11-18', [
                { calendarId: 's23', date: '2023-11-18', exceptionType: 1 },
            ] as CalendarDateDetailsDto[]),
        ).toBe(true);
        expect(isServiceDay(special, '2023-11-20', [])).toBe(false);
    });
    it('月の範囲', () => {
        expect(operationMonthBounds(weekday, '2026-12')).toEqual({
            min: '2026-03',
            max: '2026-12',
        });
        expect(operationMonthBounds(oldWeekday, '2026-12')).toEqual({
            min: '2025-03',
            max: '2026-03',
        });
    });
    it('施行が今の月より先のダイヤは min を max にそろえる', () => {
        const future = {
            ...weekday,
            calendarId: 'w27',
            startDate: '2027-03-13',
        } as CalendarDetailsDto;
        expect(operationMonthBounds(future, '2026-12')).toEqual({
            min: '2026-12',
            max: '2026-12',
        });
    });
    it.each([
        ['2026-05', '2026-05'],
        ['2026-02', '2026-12'],
        ['2027-01', '2026-12'],
        ['garbage', '2026-12'],
        [undefined, '2026-12'],
    ])('parseOperationMonth(%s) は %s', (value, expected) =>
        expect(
            parseOperationMonth(value, { min: '2026-03', max: '2026-12' }),
        ).toBe(expected),
    );
    it('見出し', () => {
        expect(formatCalendarLabel(weekday)).toBe(
            '2026年3月14日改正 平日ダイヤ',
        );
        expect(formatCalendarLabel(special)).toBe(
            '2023年11月JR渋谷駅工事臨時ダイヤ',
        );
    });
    it('候補は今の改正とひとつ前の改正、平日→土休日の順', () => {
        const oldHoliday = {
            ...holiday,
            calendarId: 'h25',
            startDate: '2025-03-15',
            endDate: '2026-03-13',
        } as CalendarDetailsDto;
        const older = {
            ...weekday,
            calendarId: 'w24',
            startDate: '2024-03-16',
            endDate: '2025-03-14',
        } as CalendarDetailsDto;
        const all = [holiday, older, oldHoliday, weekday, oldWeekday];
        expect(
            buildCalendarChoices(all, '2026-12-08', null).map(
                (c) => c.calendarId,
            ),
        ).toEqual(['w26', 'h26', 'w25', 'h25']);
        expect(
            buildCalendarChoices(all, '2026-12-08', 'w24').map(
                (c) => c.calendarId,
            ),
        ).toEqual(['w26', 'h26', 'w25', 'h25', 'w24']);
    });
    it('改正の途中に始まる臨時ダイヤは、その改正の平日・土休日の後ろに並ぶ', () => {
        const oldHoliday = {
            ...holiday,
            calendarId: 'h25',
            startDate: '2025-03-15',
            endDate: '2026-03-13',
        } as CalendarDetailsDto;
        const s26 = {
            ...special,
            calendarId: 's26',
            startDate: '2026-06-01',
            endDate: '2026-06-30',
        } as CalendarDetailsDto;
        const all = [s26, holiday, oldHoliday, weekday, oldWeekday, special];
        expect(
            buildCalendarChoices(all, '2026-12-08', null).map(
                (c) => c.calendarId,
            ),
        ).toEqual(['w26', 'h26', 's26', 'w25', 'h25']);
    });
});
