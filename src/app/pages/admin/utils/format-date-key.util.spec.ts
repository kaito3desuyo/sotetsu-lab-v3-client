import {
    formatMonthDayWeek,
    formatSlashDate,
    formatSlashDateWeek,
    splitMonthDayWeek,
} from './format-date-key.util';

describe('formatSlashDate', () => {
    it('年/月/日にし、月と日の 0 を落とす', () => {
        expect(formatSlashDate('2027-03-13')).toBe('2027/3/13');
    });
});

describe('formatMonthDayWeek', () => {
    it('月/日（曜日）にする', () => {
        expect(formatMonthDayWeek('2027-03-22')).toBe('3/22（月）');
        expect(formatMonthDayWeek('2027-01-01')).toBe('1/1（金）');
    });
});

describe('formatSlashDateWeek', () => {
    it('年/月/日（曜日）にする', () => {
        expect(formatSlashDateWeek('2028-01-01')).toBe('2028/1/1（土）');
    });
});

describe('splitMonthDayWeek', () => {
    it('月日・曜日・曜日の番号に分ける', () => {
        expect(splitMonthDayWeek('2026-01-03')).toEqual({
            monthDay: '1/3',
            weekday: '土',
            dayOfWeek: 6,
        });
    });
});
