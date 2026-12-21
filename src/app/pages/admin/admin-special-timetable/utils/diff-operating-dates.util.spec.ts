import {
    applyOperatingDatesDiff,
    diffOperatingDates,
} from './diff-operating-dates.util';

describe('diffOperatingDates', () => {
    it('足した日と外した日を昇順で返す', () => {
        expect(
            diffOperatingDates(
                ['2027-01-02', '2027-01-01'],
                ['2027-01-03', '2027-01-01'],
            ),
        ).toEqual({ added: ['2027-01-03'], removed: ['2027-01-02'] });
    });

    it('同じなら両方とも空', () => {
        expect(
            diffOperatingDates(
                ['2027-01-02', '2027-01-01'],
                ['2027-01-01', '2027-01-02'],
            ),
        ).toEqual({ added: [], removed: [] });
    });
});

describe('applyOperatingDatesDiff', () => {
    const row = (date: string, memo: string | null = null) => ({
        calendarDateId: `cd-${date}`,
        date,
        exceptionType: 1 as const,
        memo,
    });

    it('読み直した行に足した日を加え、外した日を除く。残る行の memo は保つ', () => {
        expect(
            applyOperatingDatesDiff(
                [
                    row('2027-01-03'),
                    row('2027-01-01', '元日'),
                    row('2027-01-02'),
                ],
                {
                    added: ['2027-01-04', '2027-01-01'],
                    removed: ['2027-01-02'],
                },
            ),
        ).toEqual([
            { date: '2027-01-01', memo: '元日' },
            { date: '2027-01-03', memo: null },
            { date: '2027-01-04', memo: null },
        ]);
    });

    it('日付の無い行があれば、行を落とさずに止める', () => {
        expect(() =>
            applyOperatingDatesDiff(
                [{ calendarDateId: 'x', exceptionType: 1 }],
                { added: [], removed: [] },
            ),
        ).toThrow('日付の無い行があります');
    });
});
