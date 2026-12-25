import { buildWeekdayStrip } from './weekday-strip.util';

const NONE = {
    monday: false,
    tuesday: false,
    wednesday: false,
    thursday: false,
    friday: false,
    saturday: false,
    sunday: false,
};

describe('buildWeekdayStrip', () => {
    it('月〜金が立っていれば平日の升になる', () => {
        const strip = buildWeekdayStrip({
            ...NONE,
            monday: true,
            tuesday: true,
            wednesday: true,
            thursday: true,
            friday: true,
        });
        expect(strip.cells.map((c) => c.label)).toEqual([
            '月',
            '火',
            '水',
            '木',
            '金',
            '土',
            '日',
        ]);
        expect(strip.cells.map((c) => c.on)).toEqual([
            true,
            true,
            true,
            true,
            true,
            false,
            false,
        ]);
        expect(strip.ariaLabel).toBe('走る曜日: 月・火・水・木・金');
    });

    it('土日だけが立っていれば土休日の升になる', () => {
        const strip = buildWeekdayStrip({
            ...NONE,
            saturday: true,
            sunday: true,
        });
        expect(strip.cells.map((c) => c.on)).toEqual([
            false,
            false,
            false,
            false,
            false,
            true,
            true,
        ]);
        expect(strip.ariaLabel).toBe('走る曜日: 土・日');
    });

    it('1 つも立っていなければ「曜日の指定なし」', () => {
        expect(buildWeekdayStrip(NONE).ariaLabel).toBe('曜日の指定なし');
    });
});
