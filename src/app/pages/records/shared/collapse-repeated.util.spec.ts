import { collapseRepeated } from './collapse-repeated.util';

const e = (id: string, n: string | null, inferred = false) => ({
    id,
    n,
    inferred,
});
type Entry = ReturnType<typeof e>;
const key = (x: Entry) => x.n;

describe('collapseRepeated', () => {
    it('全部同じ番号なら 1 つにまとめ、最初の id を残す', () => {
        expect(
            collapseRepeated(
                [e('a', '5188'), e('b', '5188', true), e('c', '5188', true)],
                key,
            ),
        ).toEqual([e('a', '5188', false)]);
    });

    it('途中で替わったところだけ残す', () => {
        expect(
            collapseRepeated(
                [e('a', '3106'), e('b', '3109'), e('c', '3109', true)],
                key,
            ),
        ).toEqual([e('a', '3106'), e('b', '3109', false)]);
    });

    it('離れて同じ番号が戻るときはまとめない', () => {
        expect(
            collapseRepeated(
                [e('a', '16K'), e('b', '15K'), e('c', '16K')],
                key,
            ).map((x) => x.n),
        ).toEqual(['16K', '15K', '16K']);
    });

    it('全部推定なら ? のまま', () => {
        expect(
            collapseRepeated([e('a', '31K', true), e('b', '31K', true)], key),
        ).toEqual([e('a', '31K', true)]);
    });

    it('推定のあとに目撃が来たら ? を外す', () => {
        expect(
            collapseRepeated([e('a', '5188', true), e('b', '5188')], key),
        ).toEqual([e('a', '5188', false)]);
    });

    it('不明の続きも 1 つにまとめる', () => {
        expect(
            collapseRepeated([e('a', null), e('b', null, true)], key),
        ).toEqual([e('a', null, false)]);
    });

    it('不明と番号が交互なら 3 つ並ぶ', () => {
        expect(
            collapseRepeated([e('a', null), e('b', '5188'), e('c', null)], key),
        ).toHaveLength(3);
    });

    it('空なら空', () => {
        expect(collapseRepeated([], key)).toEqual([]);
    });

    it('入力の配列と要素を書き換えない', () => {
        const input = [e('a', '5188', true), e('b', '5188')];
        collapseRepeated(input, key);
        expect(input).toEqual([e('a', '5188', true), e('b', '5188')]);
    });
});
