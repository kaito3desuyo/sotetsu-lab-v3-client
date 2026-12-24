import { formatDiaTime } from './format-dia-time.util';

describe('formatDiaTime', () => {
    it('空・null・undefined は空文字', () => {
        expect(formatDiaTime(null)).toBe('');
        expect(formatDiaTime(undefined)).toBe('');
        expect(formatDiaTime('')).toBe('');
    });

    it('2 桁の時は時分をそのまま 4 桁にする', () => {
        expect(formatDiaTime('10:05:00')).toBe('1005');
        expect(formatDiaTime('23:59:00')).toBe('2359');
    });

    it('1 桁の時は頭に「-」を付ける', () => {
        expect(formatDiaTime('05:00:00')).toBe('-500');
        expect(formatDiaTime('00:10:00')).toBe('-010');
    });

    it('24 時以降（GTFS の日またぎ）は時をそのまま残す', () => {
        expect(formatDiaTime('24:10:00')).toBe('2410');
        expect(formatDiaTime('25:05:00')).toBe('2505');
    });
});
