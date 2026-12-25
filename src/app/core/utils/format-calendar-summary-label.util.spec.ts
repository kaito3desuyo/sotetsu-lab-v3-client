import {
    formatCalendarSummaryLabel,
    formatCalendarSummaryPart,
} from './format-calendar-summary-label.util';

describe('formatCalendarSummaryLabel', () => {
    it('改正日とダイヤ名を短い形式で整形する', () => {
        expect(
            formatCalendarSummaryLabel({
                calendarName: '土休日',
                startDate: '2026-03-14',
            }),
        ).toBe('2026/3/14改正 土休日');
    });

    it('startDate がなければダイヤ名のみを返す', () => {
        expect(formatCalendarSummaryLabel({ calendarName: '平日' })).toBe(
            '平日',
        );
    });

    it('ダイヤ名がなければ改正日のみを返す', () => {
        expect(formatCalendarSummaryLabel({ startDate: '2026-03-14' })).toBe(
            '2026/3/14改正',
        );
    });
});

describe('formatCalendarSummaryPart', () => {
    it('通常は年付き、狭い幅は年を落とす', () => {
        expect(
            formatCalendarSummaryPart({
                calendarName: '土休日',
                startDate: '2026-03-14',
            }),
        ).toEqual({
            text: '2026/3/14改正 土休日',
            short: '3/14改正 土休日',
        });
    });

    it('ダイヤ名の末尾の「ダイヤ」を狭い幅では落とす', () => {
        expect(
            formatCalendarSummaryPart({
                calendarName: '平日ダイヤ',
                startDate: '2026-03-14',
            }),
        ).toEqual({
            text: '2026/3/14改正 平日ダイヤ',
            short: '3/14改正 平日',
        });
    });

    it('startDate がなければダイヤ名だけ（臨時ダイヤ）', () => {
        expect(formatCalendarSummaryPart({ calendarName: '花博臨' })).toEqual({
            text: '花博臨',
            short: '花博臨',
        });
    });

    it('名前が「ダイヤ」だけなら落とさない', () => {
        expect(
            formatCalendarSummaryPart({ calendarName: 'ダイヤ' }).short,
        ).toBe('ダイヤ');
    });
});
