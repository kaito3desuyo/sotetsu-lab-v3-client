import { formatDateRanges } from './format-date-ranges';

const always = () => true;
/** 土日は走らない（平日ダイヤ）。2026-03-20 は金曜 */
const weekdaysOnly = (date: string) => {
    const [y, m, d] = date.split('-').map(Number);
    const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return weekday >= 1 && weekday <= 5;
};
const today = '2026-03-01';

describe('formatDateRanges', () => {
    it('続く日を 1 つの区間にまとめる', () => {
        expect(
            formatDateRanges(['2026-03-19', '2026-03-20', '2026-03-21'], {
                runsOn: always,
                today,
            }),
        ).toBe('3/19〜3/21');
    });

    it('1 日だけの区間は日付 1 つで書き、離れた区間は「、」でつなぐ', () => {
        expect(
            formatDateRanges(['2026-09-26', '2026-09-19', '2026-09-20'], {
                runsOn: always,
                today,
            }),
        ).toBe('9/19〜9/20、9/26');
        expect(
            formatDateRanges(['2026-09-19'], { runsOn: always, today }),
        ).toBe('9/19');
    });

    it('同じ日が重なっても 1 日として数える', () => {
        expect(
            formatDateRanges(['2026-09-19', '2026-09-19'], {
                runsOn: always,
                today,
            }),
        ).toBe('9/19');
    });

    it('開いた定期ダイヤが走る日だけで続きを見る（平日ダイヤで金曜と次の月曜がつながる）', () => {
        // 2026-03-20 金・03-23 月
        expect(
            formatDateRanges(['2026-03-20', '2026-03-23'], {
                runsOn: weekdaysOnly,
                today,
            }),
        ).toBe('3/20〜3/23');
        // 暦の上で続いていても、走らない日（土）は並びから外す
        expect(
            formatDateRanges(['2026-03-20', '2026-03-21', '2026-03-23'], {
                runsOn: weekdaysOnly,
                today,
            }),
        ).toBe('3/20〜3/23');
    });

    it('走る日が間に 1 日でもあれば、続かない', () => {
        // 03-24 火が走るのに運転日に無い
        expect(
            formatDateRanges(['2026-03-23', '2026-03-25'], {
                runsOn: weekdaysOnly,
                today,
            }),
        ).toBe('3/23、3/25');
    });

    it('走る日が無ければ空の文字列', () => {
        expect(
            formatDateRanges(['2026-03-21', '2026-03-22'], {
                runsOn: weekdaysOnly,
                today,
            }),
        ).toBe('');
        expect(formatDateRanges([], { runsOn: always, today })).toBe('');
    });

    it('年は今年でないときだけ書く', () => {
        expect(
            formatDateRanges(['2027-03-19', '2027-03-20'], {
                runsOn: always,
                today,
            }),
        ).toBe('2027/3/19〜2027/3/20');
        expect(
            formatDateRanges(['2025-12-31'], { runsOn: always, today }),
        ).toBe('2025/12/31');
    });

    it('年をまたぐ区間は、今年が含まれても両端に年を書く', () => {
        expect(
            formatDateRanges(['2026-12-30', '2026-12-31', '2027-01-01'], {
                runsOn: always,
                today,
            }),
        ).toBe('2026/12/30〜2027/1/1');
    });
});
