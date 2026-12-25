import { buildRunDayMonths, initialMonthIndex } from './run-day-months.util';

describe('buildRunDayMonths', () => {
    it('日付のある月を、昇順・重複なしで返す', () => {
        expect(
            buildRunDayMonths(['2026-05-02', '2026-04-04', '2026-04-18']),
        ).toEqual(['2026-04', '2026-05']);
    });

    it('日付が無ければ空', () => {
        expect(buildRunDayMonths([])).toEqual([]);
    });
});

describe('initialMonthIndex', () => {
    it('今日以後に月が無ければ最後の月', () => {
        expect(initialMonthIndex(['2026-04', '2026-05'], '2026-12-24')).toBe(1);
    });

    it('今日の月以後で最初の月', () => {
        expect(
            initialMonthIndex(['2026-11', '2027-01', '2027-03'], '2026-12-24'),
        ).toBe(1);
    });

    it('今日の月に日付があればその月', () => {
        expect(initialMonthIndex(['2026-12', '2027-01'], '2026-12-24')).toBe(0);
    });

    it('月が無ければ 0', () => {
        expect(initialMonthIndex([], '2026-12-24')).toBe(0);
    });
});
