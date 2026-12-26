import { buildTripOperationIndex } from './build-trip-operation-index.util';

const list = (operationId: string, operationNumber: string) => ({
    operationId,
    operation: { operationNumber },
});

describe('buildTripOperationIndex', () => {
    it('運用のある列車だけ入れる', () => {
        const index = buildTripOperationIndex([
            { tripId: 'a', tripOperationLists: [list('o1', '54K')] },
            { tripId: 'b', tripOperationLists: [] },
            { tripId: 'c' },
        ] as never);
        expect([...index.keys()]).toEqual(['a']);
        expect(index.get('a')).toEqual({
            operationId: 'o1',
            operationNumber: '54K',
        });
    });

    it('allowedOperationIds に入る運用の行を先に読む', () => {
        const trips = [
            {
                tripId: 'a',
                tripOperationLists: [list('o1', '54K'), list('o2', '154K')],
            },
        ] as never;
        expect(buildTripOperationIndex(trips).get('a')?.operationNumber).toBe(
            '54K',
        );
        expect(
            buildTripOperationIndex(trips, new Set(['o2'])).get('a')
                ?.operationNumber,
        ).toBe('154K');
    });
});
