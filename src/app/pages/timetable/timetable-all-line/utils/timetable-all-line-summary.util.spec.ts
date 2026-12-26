import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import { formatTimetableAllLineSummaryLead } from './timetable-all-line-summary.util';

describe('formatTimetableAllLineSummaryLead', () => {
    it('ダイヤ・向きの順（何の表か → 向き。docs/design.md 操作帯）', () => {
        expect(
            summaryPartsText(
                formatTimetableAllLineSummaryLead({
                    calendar: { calendarName: '平日', startDate: '2026-03-14' },
                    directionLabel: '上り',
                }),
            ),
        ).toBe('2026/3/14改正 平日 上り');
    });

    it('ダイヤは狭い幅向けの短い書き方を持つ', () => {
        expect(
            formatTimetableAllLineSummaryLead({
                calendar: { calendarName: '土休日', startDate: '2026-03-14' },
                directionLabel: '上り',
            }),
        ).toEqual([
            { text: '2026/3/14改正 土休日', short: '3/14改正 土休日' },
            { text: '上り' },
        ]);
    });

    it('欠けた部分は飛ばす', () => {
        expect(
            summaryPartsText(
                formatTimetableAllLineSummaryLead({
                    calendar: null,
                    directionLabel: '下り',
                }),
            ),
        ).toBe('下り');
    });

    it('臨時ダイヤの名前はダイヤのあと、向きの前に入る', () => {
        expect(
            summaryPartsText(
                formatTimetableAllLineSummaryLead({
                    calendar: { calendarName: '平日', startDate: '2026-03-14' },
                    special: { calendarName: '花博臨' },
                    directionLabel: '上り',
                }),
            ),
        ).toBe('2026/3/14改正 平日 花博臨 上り');
    });
});
