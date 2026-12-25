import { groupOperations } from './group-operations.util';

describe('groupOperations', () => {
    it('群の並び・群の中の並びで分ける', () => {
        const groups = groupOperations(
            ['91K', '12', '100', '11', '01K'].map((operationNumber) => ({
                operationNumber,
            })),
        );
        expect(
            groups.map((g) => [
                g.name,
                g.operations.map((o) => o.operationNumber),
            ]),
        ).toEqual([
            ['1群', ['11', '12']],
            ['K群（目黒線）', ['01K']],
            ['9K群', ['91K']],
            ['休', ['100']],
        ]);
    });
});
