import {
    expandOperatingDates,
    mergeOperatingDates,
    OperatingDatesParent,
} from './expand-operating-dates.util';

const WEEKDAY: OperatingDatesParent = {
    startDate: '2026-01-01',
    endDate: null,
    isHoliday: false,
    weekdays: [false, true, true, true, true, true, false],
    addedDates: [],
    removedDates: [],
};
const HOLIDAY: OperatingDatesParent = {
    startDate: '2026-01-01',
    endDate: null,
    isHoliday: true,
    weekdays: [true, false, false, false, false, false, true],
    addedDates: [],
    removedDates: [],
};

// 2027-03-15（月）〜2027-03-23（火）。3/20（土）は春分の日で、土曜でもある。3/22（月）を祝日にする
describe('expandOperatingDates', () => {
    const from = '2027-03-15';
    const to = '2027-03-23';

    it('平日は月〜金', () => {
        expect(
            expandOperatingDates({
                from,
                to,
                kind: 'weekday',
                parents: [WEEKDAY, HOLIDAY],
            }),
        ).toEqual([
            '2027-03-15',
            '2027-03-16',
            '2027-03-17',
            '2027-03-18',
            '2027-03-19',
            '2027-03-22',
            '2027-03-23',
        ]);
    });

    it('土休日は土日', () => {
        expect(
            expandOperatingDates({
                from,
                to,
                kind: 'holiday',
                parents: [WEEKDAY, HOLIDAY],
            }),
        ).toEqual(['2027-03-20', '2027-03-21']);
    });

    it('祝日（土休日の親の type1）は土休日に入り、平日から抜ける', () => {
        const holiday = { ...HOLIDAY, addedDates: ['2027-03-22'] };
        const weekday = expandOperatingDates({
            from,
            to,
            kind: 'weekday',
            parents: [WEEKDAY, holiday],
        });
        const off = expandOperatingDates({
            from,
            to,
            kind: 'holiday',
            parents: [WEEKDAY, holiday],
        });
        expect(weekday).not.toContain('2027-03-22');
        expect(off).toEqual(['2027-03-20', '2027-03-21', '2027-03-22']);
    });

    it('平日の親の type1 は祝日にしない', () => {
        const weekday = { ...WEEKDAY, addedDates: ['2027-03-22'] };
        const result = expandOperatingDates({
            from,
            to,
            kind: 'weekday',
            parents: [weekday, HOLIDAY],
        });
        expect(result).toContain('2027-03-22');
    });

    it('type2（年末年始など）の日は、その親では走らないので抜ける', () => {
        const weekday = { ...WEEKDAY, removedDates: ['2027-03-17'] };
        const result = expandOperatingDates({
            from,
            to,
            kind: 'weekday',
            parents: [weekday],
        });
        expect(result).not.toContain('2027-03-17');
        expect(result).toContain('2027-03-16');
    });

    it('type2 の日でも、別の親が走るなら入る', () => {
        const weekday = { ...WEEKDAY, removedDates: ['2027-03-17'] };
        const holiday = { ...HOLIDAY, addedDates: ['2027-03-17'] };
        expect(
            expandOperatingDates({
                from,
                to,
                kind: 'holiday',
                parents: [weekday, holiday],
            }),
        ).toContain('2027-03-17');
    });

    it('どの親も有効でない日（期間の外）は入らない', () => {
        const weekday = {
            ...WEEKDAY,
            startDate: '2027-03-17',
            endDate: '2027-03-19',
        };
        expect(
            expandOperatingDates({
                from,
                to,
                kind: 'everyday',
                parents: [weekday],
            }),
        ).toEqual(['2027-03-17', '2027-03-18', '2027-03-19']);
    });

    it('毎日は、走る日をすべて並べる', () => {
        expect(
            expandOperatingDates({
                from,
                to,
                kind: 'everyday',
                parents: [WEEKDAY, HOLIDAY],
            }),
        ).toHaveLength(9);
    });

    it('親が無い・from が to より後なら空', () => {
        expect(
            expandOperatingDates({ from, to, kind: 'everyday', parents: [] }),
        ).toEqual([]);
        expect(
            expandOperatingDates({
                from: to,
                to: from,
                kind: 'everyday',
                parents: [WEEKDAY],
            }),
        ).toEqual([]);
    });

    it('月をまたいでも日がずれない', () => {
        expect(
            expandOperatingDates({
                from: '2027-02-27',
                to: '2027-03-02',
                kind: 'everyday',
                parents: [WEEKDAY, HOLIDAY],
            }),
        ).toEqual(['2027-02-27', '2027-02-28', '2027-03-01', '2027-03-02']);
    });
});

describe('mergeOperatingDates', () => {
    it('重ならず、古い順に並べる', () => {
        expect(
            mergeOperatingDates(
                ['2027-03-20', '2027-03-18'],
                ['2027-03-19', '2027-03-20'],
            ),
        ).toEqual(['2027-03-18', '2027-03-19', '2027-03-20']);
    });
});
