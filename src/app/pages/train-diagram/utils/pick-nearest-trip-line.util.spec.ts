import { TripDiagramLine } from './build-trip-diagram-line.util';
import {
    pickNearestTripLine,
    TAP_RADIUS_PX,
} from './pick-nearest-trip-line.util';

const PX = 2;

function line(
    tripId: string,
    segments: { minute: number; y: number }[][],
): TripDiagramLine {
    return { tripId, segments } as unknown as TripDiagramLine;
}

/** y = 100 の水平線（minute 0〜100 → x 0〜200） */
const horizontal = (id: string, y: number): TripDiagramLine =>
    line(id, [
        [
            { minute: 0, y },
            { minute: 100, y },
        ],
    ]);

describe('pickNearestTripLine', () => {
    const none = new Set<string>();

    it('TAP_RADIUS_PX は 20', () => {
        expect(TAP_RADIUS_PX).toBe(20);
    });

    it('線から 5px の点はその線の id を返す', () => {
        expect(
            pickNearestTripLine(
                [horizontal('a', 100)],
                { x: 50, y: 105 },
                PX,
                none,
            ),
        ).toBe('a');
    });

    it('線から 25px の点は null', () => {
        expect(
            pickNearestTripLine(
                [horizontal('a', 100)],
                { x: 50, y: 125 },
                PX,
                none,
            ),
        ).toBeNull();
    });

    it('2 本の線から 6px と 10px なら 6px の方', () => {
        const lines = [horizontal('near', 100), horizontal('far', 116)];
        expect(pickNearestTripLine(lines, { x: 50, y: 106 }, PX, none)).toBe(
            'near',
        );
    });

    it('強調中の線が 15px、強調外が 5px なら強調中の方', () => {
        const lines = [horizontal('other', 100), horizontal('picked', 120)];
        expect(
            pickNearestTripLine(
                lines,
                { x: 50, y: 105 },
                PX,
                new Set(['picked']),
            ),
        ).toBe('picked');
    });

    it('強調中の線が 25px なら半径の外なので強調外の 5px の方', () => {
        const lines = [horizontal('other', 100), horizontal('picked', 130)];
        expect(
            pickNearestTripLine(
                lines,
                { x: 50, y: 105 },
                PX,
                new Set(['picked']),
            ),
        ).toBe('other');
    });

    it('2 つの segment に分かれた線の 2 つ目の近くでもその線を返す', () => {
        const split = line('split', [
            [
                { minute: 0, y: 0 },
                { minute: 10, y: 0 },
            ],
            [
                { minute: 50, y: 200 },
                { minute: 60, y: 200 },
            ],
        ]);
        expect(pickNearestTripLine([split], { x: 110, y: 205 }, PX, none)).toBe(
            'split',
        );
    });

    it('線分の延長上の点は端点との距離で測る', () => {
        const l = horizontal('a', 100); // x 0〜200
        expect(pickNearestTripLine([l], { x: 215, y: 100 }, PX, none)).toBe(
            'a',
        );
        expect(
            pickNearestTripLine([l], { x: 225, y: 100 }, PX, none),
        ).toBeNull();
    });

    it('1 点だけの segment は点との距離で測る', () => {
        const l = line('dot', [[{ minute: 10, y: 50 }]]);
        expect(pickNearestTripLine([l], { x: 25, y: 50 }, PX, none)).toBe(
            'dot',
        );
        expect(pickNearestTripLine([l], { x: 50, y: 50 }, PX, none)).toBeNull();
    });
});
