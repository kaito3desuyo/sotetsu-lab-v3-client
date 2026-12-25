import { formatPeriodRange } from './formation-display.util';

const period = (startDate: string | null, endDate: string | null) => ({
    startDate,
    endDate,
    vehicleType: '7000',
    agencyName: '相鉄',
    cars: [],
});

describe('formation-display.util', () => {
    it('期間の見出し：始まりが空なら「〜終わり」、終わりが空なら「始まり〜」', () => {
        expect(formatPeriodRange(period('2019-04-29', '2019-05-12'))).toBe(
            '2019/4/29〜2019/5/12',
        );
        expect(formatPeriodRange(period(null, '2019-04-28'))).toBe(
            '〜2019/4/28',
        );
        expect(formatPeriodRange(period('2019-05-13', null))).toBe(
            '2019/5/13〜',
        );
        expect(formatPeriodRange(period(null, null))).toBe('期間不明');
    });
});
