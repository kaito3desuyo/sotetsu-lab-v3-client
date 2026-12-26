import { TripDiagramLine } from './build-trip-diagram-line.util';
import { TripOperationRef } from './build-trip-operation-index.util';
import { neighborTripInOperation } from './neighbor-trip-in-operation.util';

const line = (tripId: string, minMinute: number): TripDiagramLine =>
    ({ tripId, minMinute }) as unknown as TripDiagramLine;

const ref = (operationId: string): TripOperationRef => ({
    operationId,
    operationNumber: operationId,
});

describe('neighborTripInOperation', () => {
    // 並びをわざとばらして、出発順に直して数えることを確かめる
    const lines = [
        line('c', 300),
        line('a', 100),
        line('x', 150),
        line('b', 200),
        line('n', 250),
    ];
    const index = new Map<string, TripOperationRef>([
        ['a', ref('op1')],
        ['b', ref('op1')],
        ['c', ref('op1')],
        ['x', ref('op2')],
    ]);

    it('同じ運用の列車を出発順に、1 つ後ろ・1 つ前を返す', () => {
        expect(neighborTripInOperation('a', 1, index, lines)).toBe('b');
        expect(neighborTripInOperation('b', 1, index, lines)).toBe('c');
        expect(neighborTripInOperation('c', -1, index, lines)).toBe('b');
    });

    it('最初の列車の前・最後の列車の後は null', () => {
        expect(neighborTripInOperation('a', -1, index, lines)).toBeNull();
        expect(neighborTripInOperation('c', 1, index, lines)).toBeNull();
    });

    it('運用の無い列車は null', () => {
        expect(neighborTripInOperation('n', 1, index, lines)).toBeNull();
        expect(neighborTripInOperation('zzz', 1, index, lines)).toBeNull();
    });

    it('描いていない列車は飛ばす', () => {
        const drawn = lines.filter((l) => l.tripId !== 'b');
        expect(neighborTripInOperation('a', 1, index, drawn)).toBe('c');
    });

    it('選んだ列車が描かれていなければ null', () => {
        const drawn = lines.filter((l) => l.tripId !== 'a');
        expect(neighborTripInOperation('a', 1, index, drawn)).toBeNull();
    });
});
