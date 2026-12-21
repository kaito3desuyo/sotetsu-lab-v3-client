import { HolidayDto } from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import {
    findRegularPair,
    mergeDates,
    planHolidayAdditions,
    planHolidayAlign,
    planHolidayRemoval,
    removeDates,
} from './plan-holiday-writes.util';

function regular(
    id: string,
    dayPattern: 'weekday' | 'holiday',
    startDate: string,
    endDate: string | null,
): RegularTimetableDto {
    return {
        calendarId: id,
        dayPattern,
        startDate,
        endDate,
    } as RegularTimetableDto;
}

const W1 = regular('W1', 'weekday', '2026-03-14', '2027-03-12');
const H1 = regular('H1', 'holiday', '2026-03-14', '2027-03-12');
const W2 = regular('W2', 'weekday', '2027-03-13', null);
const H2 = regular('H2', 'holiday', '2027-03-13', null);
const regulars = [W1, H1, W2, H2];

function holiday(
    date: string,
    status: HolidayDto['status'],
    memo: string | null = '元日',
): HolidayDto {
    const weekdayRow =
        status === 'aligned' || status === 'weekday-only'
            ? { calendarDateId: 'a', exceptionType: 2 as const, memo }
            : null;
    const holidayRow =
        status === 'aligned' || status === 'holiday-only'
            ? { calendarDateId: 'b', exceptionType: 1 as const, memo }
            : null;
    return {
        date,
        memo,
        status,
        weekdayCalendarId: 'W1',
        holidayCalendarId: 'H1',
        weekdayRow,
        holidayRow,
    };
}

describe('findRegularPair', () => {
    it('期間に含む平日ダイヤと土休日ダイヤを 1 つずつ返す', () => {
        expect(findRegularPair(regulars, '2027-03-12')).toEqual({
            weekday: W1,
            holiday: H1,
        });
        expect(findRegularPair(regulars, '2027-03-13')).toEqual({
            weekday: W2,
            holiday: H2,
        });
    });

    it('2 つ以上あれば startDate の新しいほう', () => {
        const W0 = regular('W0', 'weekday', '2026-01-01', null);
        const H0 = regular('H0', 'holiday', '2026-01-01', null);
        expect(findRegularPair([W0, H0, W1, H1], '2026-06-01')?.weekday).toBe(
            W1,
        );
    });
});

describe('planHolidayAdditions', () => {
    it('日ごとに期間を含む組を選び、改正をまたぐと組ごとに分ける', () => {
        const plan = planHolidayAdditions(
            [
                { date: '2027-03-22', memo: '春分の日' },
                { date: '2027-01-01', memo: '元日' },
            ],
            regulars,
            [],
        );

        expect(plan.batches).toHaveLength(2);
        expect(plan.batches[0].pair).toEqual({ weekday: W1, holiday: H1 });
        expect(plan.batches[0].holidayDates).toEqual([
            { date: '2027-01-01', memo: '元日' },
        ]);
        expect(plan.batches[0].weekdayDates).toEqual([
            { date: '2027-01-01', memo: '元日' },
        ]);
        expect(plan.batches[1].pair).toEqual({ weekday: W2, holiday: H2 });
    });

    it('組の無い日は noPair', () => {
        const plan = planHolidayAdditions(
            [{ date: '2026-01-01', memo: '元日' }],
            regulars,
            [],
        );

        expect(plan.noPair).toEqual(['2026-01-01']);
        expect(plan.batches).toEqual([]);
    });

    it('両方の行がある日は alreadyHoliday', () => {
        const plan = planHolidayAdditions(
            [{ date: '2027-01-01', memo: '元日' }],
            regulars,
            [holiday('2027-01-01', 'aligned')],
        );

        expect(plan.alreadyHoliday).toEqual(['2027-01-01']);
        expect(plan.batches).toEqual([]);
    });

    it('片側だけの日は欠けている側にだけ送り、名前が無ければ残っている側の memo を使う', () => {
        const plan = planHolidayAdditions(
            [{ date: '2027-01-01', memo: null }],
            regulars,
            [holiday('2027-01-01', 'weekday-only', '残りの名')],
        );

        expect(plan.batches[0].holidayDates).toEqual([
            { date: '2027-01-01', memo: '残りの名' },
        ]);
        expect(plan.batches[0].weekdayDates).toEqual([]);
    });
});

describe('planHolidayRemoval', () => {
    it('削除は行のある側だけ、平日ダイヤを先にする', () => {
        expect(planHolidayRemoval(holiday('2027-01-01', 'aligned'))).toEqual([
            { calendarId: 'W1', dates: ['2027-01-01'] },
            { calendarId: 'H1', dates: ['2027-01-01'] },
        ]);
        expect(
            planHolidayRemoval(holiday('2027-01-01', 'holiday-only')),
        ).toEqual([{ calendarId: 'H1', dates: ['2027-01-01'] }]);
    });
});

describe('planHolidayAlign', () => {
    it('そろえるは欠けている側へ、残っている側の memo を写す。aligned と type-mismatch は null', () => {
        expect(
            planHolidayAlign(holiday('2027-01-01', 'weekday-only', '元日')),
        ).toEqual({
            calendarId: 'H1',
            dates: [{ date: '2027-01-01', memo: '元日' }],
        });
        expect(
            planHolidayAlign(holiday('2027-01-01', 'holiday-only', '元日')),
        ).toEqual({
            calendarId: 'W1',
            dates: [{ date: '2027-01-01', memo: '元日' }],
        });
        expect(planHolidayAlign(holiday('2027-01-01', 'aligned'))).toBeNull();
        expect(
            planHolidayAlign(holiday('2027-01-01', 'type-mismatch')),
        ).toBeNull();
    });
});

describe('mergeDates / removeDates', () => {
    const current = [
        { calendarDateId: '1', date: '2027-01-01', memo: '元日' },
        { calendarDateId: '2', date: '2027-01-11', memo: null },
    ];

    it('読んだ行の memo を保ち、足す日を日付順に入れる。既にある日は足さない', () => {
        expect(
            mergeDates(current, [
                { date: '2027-01-01', memo: '上書きしない' },
                { date: '2027-01-05', memo: 'x' },
            ]),
        ).toEqual([
            { date: '2027-01-01', memo: '元日' },
            { date: '2027-01-05', memo: 'x' },
            { date: '2027-01-11', memo: null },
        ]);
    });

    it('消す日を除いて memo を保つ', () => {
        expect(removeDates(current, ['2027-01-01'])).toEqual([
            { date: '2027-01-11', memo: null },
        ]);
    });

    it('日付の無い行があれば、黙って落とさず例外にする', () => {
        const broken = [{ calendarDateId: '3', memo: 'x' }];
        expect(() => mergeDates(broken, [])).toThrow();
        expect(() => removeDates(broken, [])).toThrow();
    });
});
