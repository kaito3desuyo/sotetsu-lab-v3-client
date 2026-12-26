import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import { formatTimetableStationSummary } from './timetable-station-summary.util';

describe('formatTimetableStationSummary', () => {
    it('駅・ダイヤ・向きの順（何の表か → 向き。docs/design.md 操作帯）', () => {
        expect(
            summaryPartsText(
                formatTimetableStationSummary({
                    stationName: '横浜',
                    calendar: { calendarName: '平日', startDate: '2026-03-14' },
                    directionLabel: '下り',
                }),
            ),
        ).toBe('横浜 2026/3/14改正 平日 下り');
    });
    it('欠けた部分は飛ばす', () => {
        expect(
            summaryPartsText(
                formatTimetableStationSummary({
                    stationName: '横浜',
                    calendar: null,
                    directionLabel: null,
                }),
            ),
        ).toBe('横浜');
    });
    it('臨時ダイヤの名前は、ダイヤのあと向きの前に置く', () => {
        expect(
            summaryPartsText(
                formatTimetableStationSummary({
                    stationName: '横浜',
                    calendar: { calendarName: '平日', startDate: '2026-03-14' },
                    special: { calendarName: '花博臨' },
                    directionLabel: '下り',
                }),
            ),
        ).toBe('横浜 2026/3/14改正 平日 花博臨 下り');
    });
});
