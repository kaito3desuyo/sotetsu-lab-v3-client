import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import {
    formatDiagramDateLabel,
    formatTrainDiagramSummary,
} from './train-diagram-summary.util';

describe('formatTrainDiagramSummary', () => {
    it('ダイヤ・向き・路線の順（何の表か → 向き → 絞り込み。docs/design.md 操作帯）', () => {
        expect(
            formatTrainDiagramSummary({
                routes: { text: '路線：本線' },
                calendar: { text: '平日' },
                direction: 'down',
            }),
        ).toEqual([{ text: '平日' }, { text: '下り' }, { text: '路線：本線' }]);
    });
    it('両方は「上り・下り」。日付の文字列も受ける', () => {
        expect(
            summaryPartsText(
                formatTrainDiagramSummary({
                    routes: { text: '全路線' },
                    calendar: '2027/3/19（金）',
                    direction: 'both',
                }),
            ),
        ).toBe('2027/3/19（金） 上り・下り 全路線');
    });
    it('ダイヤが無ければ飛ばす。路線の短い書き方は残る', () => {
        expect(
            formatTrainDiagramSummary({
                routes: {
                    text: '路線：相鉄の 4 路線',
                    short: '路線：相鉄 4 路線',
                },
                calendar: { text: '' },
                direction: 'up',
            }),
        ).toEqual([
            { text: '上り' },
            { text: '路線：相鉄の 4 路線', short: '路線：相鉄 4 路線' },
        ]);
    });
});

describe('formatTrainDiagramSummary の臨時', () => {
    it('臨時の名前はダイヤのあと、向きの前に置く', () => {
        expect(
            summaryPartsText(
                formatTrainDiagramSummary({
                    routes: { text: '全路線' },
                    calendar: { text: '土休日' },
                    special: '花博臨',
                    direction: 'down',
                }),
            ),
        ).toBe('土休日 花博臨 下り 全路線');
    });
});

describe('formatDiagramDateLabel', () => {
    it('年月日と曜日で書く', () => {
        expect(formatDiagramDateLabel('2027-03-19')).toBe('2027/3/19（金）');
        expect(formatDiagramDateLabel('2026-12-13')).toBe('2026/12/13（日）');
    });
    it('日付の形でなければそのまま返す', () => {
        expect(formatDiagramDateLabel('abc')).toBe('abc');
    });
});
