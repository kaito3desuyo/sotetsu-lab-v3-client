import {
    EMPTY_TIME,
    formatClock,
    stationNameOf,
} from './admin-time-label.util';

describe('formatClock', () => {
    it('"HH:mm:ss" の先頭 5 文字を返し、日をまたぐ時刻もそのまま出す', () => {
        expect(formatClock('06:05:00')).toBe('06:05');
        expect(formatClock('24:10:30')).toBe('24:10');
    });

    it('時刻が無ければ「—」', () => {
        expect(formatClock(null)).toBe(EMPTY_TIME);
        expect(EMPTY_TIME).toBe('—');
    });
});

describe('stationNameOf', () => {
    const names = new Map([['s1', '海老名']]);

    it('駅名を返す', () => {
        expect(stationNameOf(names, 's1')).toBe('海老名');
    });

    it('駅が無い・引けない id は「—」', () => {
        expect(stationNameOf(names, null)).toBe(EMPTY_TIME);
        expect(stationNameOf(names, 'unknown')).toBe(EMPTY_TIME);
    });
});
