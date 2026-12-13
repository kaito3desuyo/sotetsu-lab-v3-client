import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import {
    buildNumberChoices,
    buildNumberDays,
    buildRouteRows,
    currentRevisionCalendars,
    findSpecialCandidateDates,
    numberMonthBounds,
    resolveDayCalendars,
    sortRouteRows,
} from './number-calendar.util';

function cal(
    id: string,
    name: string,
    kind: 'weekday' | 'holiday' | 'special',
    startDate: string,
    endDate: string | null,
): CalendarDetailsDto {
    return {
        calendarId: id,
        serviceId: 's',
        calendarName: name,
        sunday: kind === 'holiday',
        monday: kind === 'weekday',
        tuesday: kind === 'weekday',
        wednesday: kind === 'weekday',
        thursday: kind === 'weekday',
        friday: kind === 'weekday',
        saturday: kind === 'holiday',
        startDate,
        endDate,
        createdAt: '',
        updatedAt: '',
    };
}

const oldWeekday = cal(
    'f61f2a44',
    '平日ダイヤ',
    'weekday',
    '2025-03-15',
    '2026-03-13',
);
const oldHoliday = cal(
    '8ba768b1',
    '土休日ダイヤ',
    'holiday',
    '2025-03-15',
    '2026-03-13',
);
const newWeekday = cal('de94e6b3', '平日ダイヤ', 'weekday', '2026-03-14', null);
const newHoliday = cal(
    '806ba3c7',
    '土休日ダイヤ',
    'holiday',
    '2026-03-14',
    null,
);
const special = cal('sp', '臨時ダイヤ', 'special', '2026-03-14', null);
const calendars = [oldWeekday, oldHoliday, newWeekday, newHoliday];

function exc(
    calendarId: string,
    date: string,
    exceptionType: 1 | 2,
): CalendarDateDetailsDto {
    return {
        calendarDateId: `${calendarId}${date}${exceptionType}`,
        calendarId,
        date,
        exceptionType,
    };
}

function op(calendarId: string, operationNumber: string): OperationDetailsDto {
    return {
        operationId: `${calendarId}-${operationNumber}`,
        calendarId,
        operationNumber,
        createdAt: '',
        updatedAt: '',
    };
}

describe('resolveDayCalendars', () => {
    it('改正の境目で前の改正と今の改正の id になる', () => {
        const result = resolveDayCalendars({
            month: '2026-03',
            calendars,
            calendarDates: [],
        });
        expect(result['2026-03-13']).toBe('f61f2a44');
        expect(result['2026-03-14']).toBe('806ba3c7');
        expect(result['2026-03-16']).toBe('de94e6b3');
        expect(Object.keys(result).length).toBe(31);
    });

    it('祝日は土休日ダイヤになる', () => {
        const result = resolveDayCalendars({
            month: '2026-03',
            calendars,
            calendarDates: [
                exc('de94e6b3', '2026-03-20', 2),
                exc('806ba3c7', '2026-03-20', 1),
            ],
        });
        expect(result['2026-03-20']).toBe('806ba3c7');
    });

    it('type 1 の臨時ダイヤは type 2 の平日ダイヤに勝つ', () => {
        const result = resolveDayCalendars({
            month: '2026-03',
            calendars: [...calendars, special],
            calendarDates: [
                exc('de94e6b3', '2026-03-17', 2),
                exc('sp', '2026-03-17', 1),
            ],
        });
        expect(result['2026-03-17']).toBe('sp');
    });

    it('type 1 が無い重なりは calendars の先頭（順を逆にしても先頭）', () => {
        const other = cal(
            'other',
            '別の平日ダイヤ',
            'weekday',
            '2026-03-14',
            null,
        );
        const forward = resolveDayCalendars({
            month: '2026-03',
            calendars: [newWeekday, other],
            calendarDates: [],
        });
        const reversed = resolveDayCalendars({
            month: '2026-03',
            calendars: [other, newWeekday],
            calendarDates: [],
        });
        expect(forward['2026-03-16']).toBe('de94e6b3');
        expect(reversed['2026-03-16']).toBe('other');
    });

    it('type 1 の臨時ダイヤは、後ろに並んでいても平日ダイヤに勝つ', () => {
        const result = resolveDayCalendars({
            month: '2026-03',
            calendars: [newWeekday, special],
            calendarDates: [exc('sp', '2026-03-17', 1)],
        });
        expect(result['2026-03-17']).toBe('sp');
        expect(result['2026-03-18']).toBe('de94e6b3');
    });

    it('当たらない日は入れない', () => {
        const result = resolveDayCalendars({
            month: '2025-03',
            calendars,
            calendarDates: [],
        });
        expect(result['2025-03-14']).toBeUndefined();
        expect(result['2025-03-15']).toBe('8ba768b1');
    });
});

describe('buildNumberDays', () => {
    it('土休日ダイヤに無い番号は土曜が false、平日が true', () => {
        const dayCalendars = resolveDayCalendars({
            month: '2026-03',
            calendars,
            calendarDates: [],
        });
        const result = buildNumberDays({
            dayCalendars,
            operationsByCalendar: {
                de94e6b3: [op('de94e6b3', '99')],
                '806ba3c7': [op('806ba3c7', '10')],
            },
            operationNumber: '99',
        });
        expect(result['2026-03-16']).toBe(true);
        expect(result['2026-03-21']).toBe(false);
        expect(result['2026-03-13']).toBeUndefined();
    });
});

describe('buildRouteRows', () => {
    it('2026-03 で 4 行、先頭が今の改正の平日ダイヤ', () => {
        const dayCalendars = resolveDayCalendars({
            month: '2026-03',
            calendars,
            calendarDates: [],
        });
        const operationsByCalendar = Object.fromEntries(
            calendars.map((c) => [c.calendarId, [op(c.calendarId, '99')]]),
        );
        const rows = buildRouteRows({
            dayCalendars,
            calendars,
            operationsByCalendar,
            operationNumber: '99',
        });
        expect(rows.length).toBe(4);
        expect(rows[0].calendar.calendarId).toBe('de94e6b3');
        expect(rows[1].calendar.calendarId).toBe('806ba3c7');
        expect(rows[2].calendar.calendarId).toBe('f61f2a44');
        expect(rows[3].calendar.calendarId).toBe('8ba768b1');
    });

    it('番号が無いダイヤと、月に出ないダイヤは出ない', () => {
        const dayCalendars = resolveDayCalendars({
            month: '2026-03',
            calendars,
            calendarDates: [],
        });
        const rows = buildRouteRows({
            dayCalendars,
            calendars: [...calendars, special],
            operationsByCalendar: {
                de94e6b3: [op('de94e6b3', '99')],
                '806ba3c7': [op('806ba3c7', '10')],
                f61f2a44: [op('f61f2a44', '99')],
                sp: [op('sp', '99')],
            },
            operationNumber: '99',
        });
        expect(rows.map((r) => r.calendar.calendarId)).toEqual([
            'de94e6b3',
            'f61f2a44',
        ]);
    });
});

describe('buildRouteRows（臨時ダイヤの並び）', () => {
    it('臨時ダイヤは、その日までに始まった一番新しい通常ダイヤの改正の組に入り、calendars の順で並ぶ', () => {
        const later = cal('lt', '臨時ダイヤ', 'special', '2026-03-16', null);
        const all = [...calendars, later];
        const dayCalendars = {
            '2026-03-13': 'f61f2a44',
            '2026-03-14': '806ba3c7',
            '2026-03-16': 'lt',
            '2026-03-17': 'de94e6b3',
        };
        const rows = buildRouteRows({
            dayCalendars,
            calendars: all,
            operationsByCalendar: Object.fromEntries(
                all.map((c) => [c.calendarId, [op(c.calendarId, '99')]]),
            ),
            operationNumber: '99',
        });
        expect(rows.map((r) => r.calendar.calendarId)).toEqual([
            'de94e6b3',
            '806ba3c7',
            'lt',
            'f61f2a44',
        ]);
    });
});

describe('buildNumberChoices', () => {
    it('重複をまとめ 100 を外して番号順に並べる', () => {
        const result = buildNumberChoices([
            op('a', '11'),
            op('a', '100'),
            op('a', '2'),
            op('b', '11'),
        ]);
        expect(result).toEqual([
            { operationNumber: '2' },
            { operationNumber: '11' },
        ]);
    });
});

describe('numberMonthBounds', () => {
    it('一番古い施行日の月と今日の月', () => {
        expect(numberMonthBounds(calendars, '2026-12-08')).toEqual({
            min: '2025-03',
            max: '2026-12',
        });
    });
    it('未来に始まるダイヤだけでも min は max を超えない', () => {
        const future = cal('fu', '平日ダイヤ', 'weekday', '2027-03-13', null);
        expect(numberMonthBounds([future], '2026-12-08')).toEqual({
            min: '2026-12',
            max: '2026-12',
        });
    });
    it('ダイヤが無ければ今日の月', () => {
        expect(numberMonthBounds([], '2026-12-08')).toEqual({
            min: '2026-12',
            max: '2026-12',
        });
    });
});

describe('currentRevisionCalendars（臨時ダイヤの範囲）', () => {
    const ended = cal(
        'es',
        '臨時ダイヤ',
        'special',
        '2026-06-01',
        '2026-06-02',
    );
    const future = cal(
        'fs',
        '臨時ダイヤ',
        'special',
        '2027-01-01',
        '2027-01-02',
    );
    const before = cal('bs', '臨時ダイヤ', 'special', '2026-01-01', null);
    it('期間が終わった臨時ダイヤと未来の臨時ダイヤも入り、基準より前に始まった臨時ダイヤは入らない', () => {
        const result = currentRevisionCalendars(
            [...calendars, ended, future, before],
            '2026-12-08',
        );
        expect(result.map((c) => c.calendarId).sort()).toEqual(
            ['806ba3c7', 'de94e6b3', 'es', 'fs'].sort(),
        );
    });
});

describe('currentRevisionCalendars', () => {
    it('今日施行中で一番新しい改正（臨時を含む）', () => {
        const result = currentRevisionCalendars(
            [...calendars, special],
            '2026-12-08',
        );
        expect(result.map((c) => c.calendarId).sort()).toEqual(
            ['806ba3c7', 'de94e6b3', 'sp'].sort(),
        );
    });

    it('旧改正が施行中のままでも外れる', () => {
        const stillOld = cal('o1', '平日ダイヤ', 'weekday', '2025-03-15', null);
        const stillOldHoliday = cal(
            'o2',
            '土休日ダイヤ',
            'holiday',
            '2025-03-15',
            '2027-01-01',
        );
        const oldSpecial = cal(
            'os',
            '臨時ダイヤ',
            'special',
            '2025-06-01',
            null,
        );
        const result = currentRevisionCalendars(
            [
                stillOld,
                stillOldHoliday,
                oldSpecial,
                ...calendars.slice(2),
                special,
            ],
            '2026-12-08',
        );
        expect(result.map((c) => c.calendarId).sort()).toEqual(
            ['806ba3c7', 'de94e6b3', 'sp'].sort(),
        );
    });
});

describe('findSpecialCandidateDates', () => {
    const calendars = [cal('a', '平日', 'weekday', '2026-03-14', null)];
    const row = (calendarId: string, date: string, exceptionType: number) =>
        ({ calendarId, date, exceptionType }) as CalendarDateDetailsDto;

    it('一覧に無いカレンダーの type 1 の日を、重ねずに日付順で返す', () => {
        expect(
            findSpecialCandidateDates(calendars, [
                row('x', '2026-12-13', 1),
                row('x', '2026-12-12', 1),
                row('y', '2026-12-12', 1),
                row('x', '2026-12-20', 2),
                row('a', '2026-12-23', 1),
            ]),
        ).toEqual(['2026-12-12', '2026-12-13']);
    });

    it('一覧が空なら何も返さない', () => {
        expect(
            findSpecialCandidateDates([], [row('x', '2026-12-12', 1)]),
        ).toEqual([]);
    });
});

describe('sortRouteRows', () => {
    it('臨時のダイヤの行を、その日までに始まった改正の組に入れて並べる', () => {
        const old = cal('o', '平日', 'weekday', '2025-03-15', null);
        const now = cal('n', '平日', 'weekday', '2026-03-14', null);
        const sp = cal('s', '臨時', 'special', '2025-12-01', '2025-12-01');
        const row = (calendar: CalendarDetailsDto) => ({ calendar });
        expect(
            sortRouteRows([row(old), row(sp), row(now)], [old, now, sp]).map(
                (r) => r.calendar.calendarId,
            ),
        ).toEqual(['n', 'o', 's']);
    });
});
