import { diffOperatingDates } from './diff-operating-dates.util';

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
