import { buildRunsOn } from './regular-calendar-runs-on';

const weekdayCalendar = {
    sunday: false,
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    startDate: '2026-03-01',
    endDate: '2026-12-31',
};

describe('buildRunsOn', () => {
    it('曜日で決める', () => {
        const runsOn = buildRunsOn(weekdayCalendar, []);
        expect(runsOn('2026-03-20')).toBe(true); // 金
        expect(runsOn('2026-03-21')).toBe(false); // 土
    });

    it('開始日と終了日の外は走らない（両端は含む）', () => {
        const runsOn = buildRunsOn(weekdayCalendar, []);
        expect(runsOn('2026-02-27')).toBe(false);
        expect(runsOn('2026-03-02')).toBe(true);
        expect(runsOn('2026-12-31')).toBe(true);
        expect(runsOn('2027-01-04')).toBe(false);
        expect(
            buildRunsOn(
                { ...weekdayCalendar, endDate: null },
                [],
            )('2030-01-07'),
        ).toBe(true);
    });

    it('calendar_dates の追加（1）は走る日、除外（2）は走らない日にする', () => {
        const runsOn = buildRunsOn(weekdayCalendar, [
            {
                calendarDateId: 'a',
                date: '2026-03-21',
                exceptionType: 1,
            },
            {
                calendarDateId: 'b',
                date: '2026-03-20',
                exceptionType: 2,
            },
        ]);
        expect(runsOn('2026-03-21')).toBe(true);
        expect(runsOn('2026-03-20')).toBe(false);
    });

    it('期間の外の追加は走る日にしない', () => {
        const runsOn = buildRunsOn(weekdayCalendar, [
            { calendarDateId: 'a', date: '2027-01-02', exceptionType: 1 },
        ]);
        expect(runsOn('2027-01-02')).toBe(false);
    });
});
