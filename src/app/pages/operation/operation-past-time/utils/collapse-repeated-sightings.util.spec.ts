import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { collapseRepeatedSightings } from './collapse-repeated-sightings.util';

const s = (
    id: string,
    operationNumber: string,
    opts: { copy?: boolean; invalidated?: boolean } = {},
) =>
    ({
        operationSightingId: id,
        operationId: `op-${operationNumber}`,
        sightedAsOperation: opts.copy ? { operationId: 'o' } : null,
        invalidation: opts.invalidated ? { createdAt: 'x' } : null,
    }) as unknown as OperationSightingDetailsDto;
const numberOf = (x: OperationSightingDetailsDto) =>
    x.operationId.replace('op-', '');
const ids = (xs: OperationSightingDetailsDto[]) =>
    xs.map((x) => x.operationSightingId);

describe('collapseRepeatedSightings', () => {
    it('目撃のあとに同じ運用の写しが続けば、目撃 1 件にする', () => {
        expect(
            ids(
                collapseRepeatedSightings(
                    [s('a', '31K'), s('b', '31K', { copy: true })],
                    numberOf,
                ),
            ),
        ).toEqual(['a']);
    });

    it('写しから始まっても、区間の中の目撃を残す', () => {
        expect(
            ids(
                collapseRepeatedSightings(
                    [s('a', '31K', { copy: true }), s('b', '31K')],
                    numberOf,
                ),
            ),
        ).toEqual(['b']);
    });

    it('全部写しなら最初の写しを残す', () => {
        expect(
            ids(
                collapseRepeatedSightings(
                    [
                        s('a', '31K', { copy: true }),
                        s('b', '31K', { copy: true }),
                    ],
                    numberOf,
                ),
            ),
        ).toEqual(['a']);
    });

    it('無効化した目撃はほかとまとめない', () => {
        expect(
            ids(
                collapseRepeatedSightings(
                    [s('a', '31K', { invalidated: true }), s('b', '31K')],
                    numberOf,
                ),
            ),
        ).toEqual(['a', 'b']);
    });

    it('目撃どうしはまとめない（どちらのメニューも押せるように残す）', () => {
        expect(
            ids(
                collapseRepeatedSightings(
                    [
                        s('a', '31K'),
                        s('b', '31K'),
                        s('c', '31K', { copy: true }),
                    ],
                    numberOf,
                ),
            ),
        ).toEqual(['a', 'b']);
    });

    it('残すのは元の DTO そのもの', () => {
        const a = s('a', '31K');
        expect(
            collapseRepeatedSightings(
                [a, s('b', '31K', { copy: true })],
                numberOf,
            )[0],
        ).toBe(a);
    });

    it('離れて同じ運用が戻るときはまとめない', () => {
        expect(
            ids(
                collapseRepeatedSightings(
                    [s('a', '16K'), s('b', '15K'), s('c', '16K')],
                    numberOf,
                ),
            ),
        ).toEqual(['a', 'b', 'c']);
    });

    it('空なら空で、入力を書き換えない', () => {
        expect(collapseRepeatedSightings([], numberOf)).toEqual([]);
        const input = [s('a', '31K', { copy: true }), s('b', '31K')];
        collapseRepeatedSightings(input, numberOf);
        expect(ids(input)).toEqual(['a', 'b']);
    });
});
