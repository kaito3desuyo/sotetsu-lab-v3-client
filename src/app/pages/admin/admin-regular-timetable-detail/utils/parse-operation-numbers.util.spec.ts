import {
    MAX_OPERATION_NUMBERS,
    parseOperationNumbers,
} from './parse-operation-numbers.util';

describe('parseOperationNumbers', () => {
    it('番号は記号なし → G → K の順（サイトの標準）に並べる', () => {
        expect(parseOperationNumbers('01K 12 31G 11K 11', []).toAdd).toEqual([
            '11',
            '12',
            '31G',
            '01K',
            '11K',
        ]);
    });

    it('全角を半角に、英字を大文字にそろえる', () => {
        expect(parseOperationNumbers('０１Ｋ 02k', []).toAdd).toEqual([
            '01K',
            '02K',
        ]);
    });

    it('改行・タブ・カンマ・読点で区切り、空の欄を捨てる', () => {
        const r = parseOperationNumbers('01K\n02K\t03K,04K、05K，06K,,', []);
        expect(r.toAdd).toEqual(['01K', '02K', '03K', '04K', '05K', '06K']);
    });

    it('入力の中の重複は 1 つにまとめ、duplicates に出す', () => {
        const r = parseOperationNumbers('01K 01K 02K', []);
        expect(r.toAdd).toEqual(['01K', '02K']);
        expect(r.duplicates).toEqual(['01K']);
    });

    it('既にある番号を外す', () => {
        const r = parseOperationNumbers('01K 02K', ['01K']);
        expect(r.existing).toEqual(['01K']);
        expect(r.toAdd).toEqual(['02K']);
    });

    it('01K と 1K はそろえない', () => {
        const r = parseOperationNumbers('01K 1K', []);
        expect(r.toAdd).toEqual(['1K', '01K']);
    });

    it('10 文字を超える番号があれば送れない', () => {
        const r = parseOperationNumbers('12345678901', []);
        expect(r.tooLong).toEqual(['12345678901']);
        expect(r.canSubmit).toBe(false);
    });

    it('0 件と 201 件は送れず、200 件は送れる', () => {
        const make = (n: number) =>
            Array.from({ length: n }, (_, i) => `A${i}`).join(' ');
        expect(parseOperationNumbers('', []).canSubmit).toBe(false);
        expect(
            parseOperationNumbers(make(MAX_OPERATION_NUMBERS), []).canSubmit,
        ).toBe(true);
        expect(
            parseOperationNumbers(make(MAX_OPERATION_NUMBERS + 1), [])
                .canSubmit,
        ).toBe(false);
    });
});
