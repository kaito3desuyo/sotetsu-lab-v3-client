import {
    compareOperationNumbers,
    generateOperationSortNumber,
} from './generate-operation-sort-number';

const sortNumber = (num: string) => Number(generateOperationSortNumber(num));

describe('generateOperationSortNumber', () => {
    it('これまでの値は変えない', () => {
        expect(generateOperationSortNumber('101')).toBe('101');
        expect(generateOperationSortNumber('11')).toBe('11');
        expect(generateOperationSortNumber('16G')).toBe('116');
        expect(generateOperationSortNumber('16K')).toBe('216');
    });

    it('後ろに記号の付いた番号は、同じ頭のすぐ後ろに並べる', () => {
        expect(sortNumber('16K')).toBeLessThan(sortNumber('16K(変)'));
        expect(sortNumber('16K(変)')).toBeLessThan(sortNumber('17K'));
        expect(sortNumber('16G(変)')).toBeGreaterThan(sortNumber('16G'));
        expect(sortNumber('16G(変)')).toBeLessThan(sortNumber('17G'));
        expect(sortNumber('16G(変)')).toBeLessThan(sortNumber('01K'));
        expect(sortNumber('100(変)')).toBeGreaterThan(sortNumber('100'));
        expect(sortNumber('100(変)')).toBeGreaterThan(sortNumber('65K'));
    });

    it('記号どうしは文字列の順に並べる', () => {
        expect(sortNumber('16K(変)')).toBeLessThan(sortNumber('16K(臨)'));
        expect(sortNumber('16K(a)')).toBeLessThan(sortNumber('16K(b)'));
    });

    it('本番の並び（記号付きが混ざる）', () => {
        const sorted = [
            '16K(変)',
            '12K(変)',
            '26K',
            '04K(変)',
            '04K',
            '16K',
        ].sort((a, b) => sortNumber(a) - sortNumber(b));
        expect(sorted).toEqual([
            '04K',
            '04K(変)',
            '12K(変)',
            '16K',
            '16K(変)',
            '26K',
        ]);
    });
});

describe('compareOperationNumbers', () => {
    it('記号なし → G → K の順に並べる', () => {
        const list = ['01K', '12', '31G', '11K', '11', '100', '11G'];
        expect([...list].sort(compareOperationNumbers)).toEqual([
            '11',
            '12',
            '11G',
            '31G',
            '01K',
            '11K',
            '100',
        ]);
    });

    it('休車の 100 はどの番号よりも後ろ（K の後ろ）', () => {
        const list = ['100', '01K', '65K', '95G', '31G', '87', '11'];
        expect([...list].sort(compareOperationNumbers)).toEqual([
            '11',
            '87',
            '31G',
            '95G',
            '01K',
            '65K',
            '100',
        ]);
    });
});
