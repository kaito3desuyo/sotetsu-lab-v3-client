import { parseHolidayLines } from './parse-holiday-lines.util';

describe('parseHolidayLines', () => {
    it('YYYY/M/D と YYYY-MM-DD を読む', () => {
        const result = parseHolidayLines('2028/1/1\n2028-02-11');

        expect(result.entries).toEqual([
            { date: '2028-01-01', memo: null },
            { date: '2028-02-11', memo: null },
        ]);
        expect(result.invalidLines).toEqual([]);
    });

    it('内閣府の CSV の行をそのまま読む', () => {
        expect(parseHolidayLines('2027/11/23,勤労感謝の日').entries).toEqual([
            { date: '2027-11-23', memo: '勤労感謝の日' },
        ]);
    });

    it('タブと空白の区切りも読む', () => {
        expect(
            parseHolidayLines('2027/11/3\t文化の日\n2027-05-03 憲法記念日')
                .entries,
        ).toEqual([
            { date: '2027-05-03', memo: '憲法記念日' },
            { date: '2027-11-03', memo: '文化の日' },
        ]);
    });

    it('名前が無ければ memo は null', () => {
        expect(parseHolidayLines('2027/11/23,').entries).toEqual([
            { date: '2027-11-23', memo: null },
        ]);
    });

    it('読めない行と実在しない日は invalidLines', () => {
        const result = parseHolidayLines('国民の休日\n2027/2/30\n2027/2/28');

        expect(result.invalidLines).toEqual(['国民の休日', '2027/2/30']);
        expect(result.entries).toEqual([{ date: '2027-02-28', memo: null }]);
    });

    it('同じ日をまとめて duplicates に出す', () => {
        const result = parseHolidayLines(
            '2027/11/23,勤労感謝の日\n2027-11-23\n2027/11/23,もう一度',
        );

        expect(result.entries).toEqual([
            { date: '2027-11-23', memo: '勤労感謝の日' },
        ]);
        expect(result.duplicates).toEqual(['2027-11-23']);
    });

    it('空行を捨てる', () => {
        const result = parseHolidayLines('\n  \n2027/11/23\r\n\n');

        expect(result.entries).toHaveLength(1);
        expect(result.invalidLines).toEqual([]);
    });
});
