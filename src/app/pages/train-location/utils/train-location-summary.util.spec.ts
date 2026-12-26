import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import { formatTrainLocationSummary } from './train-location-summary.util';

describe('formatTrainLocationSummary', () => {
    it('現在時刻', () => {
        expect(
            summaryPartsText(
                formatTrainLocationSummary({
                    routeName: '本線',
                    mode: 'now',
                    timeText: '08:00',
                    calendarName: '平日',
                }),
            ),
        ).toBe('本線 現在時刻（今日のダイヤ）');
    });
    it('時刻指定は時刻（先頭の 0 を落とす）とダイヤ名', () => {
        expect(
            summaryPartsText(
                formatTrainLocationSummary({
                    routeName: '本線',
                    mode: 'specified',
                    timeText: '08:00',
                    calendarName: '平日',
                }),
            ),
        ).toBe('本線 8:00 指定 平日');
    });
    it('時刻指定で臨時を選んだときは、ダイヤ名のあとに臨時の名前', () => {
        expect(
            summaryPartsText(
                formatTrainLocationSummary({
                    routeName: '本線',
                    mode: 'specified',
                    timeText: '08:00',
                    calendarName: '土休日',
                    specialName: '埼スタ臨',
                }),
            ),
        ).toBe('本線 8:00 指定 土休日 埼スタ臨');
    });
    it('現在時刻では臨時の名前を出さない', () => {
        expect(
            summaryPartsText(
                formatTrainLocationSummary({
                    routeName: '本線',
                    mode: 'now',
                    timeText: '08:00',
                    calendarName: '土休日',
                    specialName: '埼スタ臨',
                }),
            ),
        ).toBe('本線 現在時刻（今日のダイヤ）');
    });
});
