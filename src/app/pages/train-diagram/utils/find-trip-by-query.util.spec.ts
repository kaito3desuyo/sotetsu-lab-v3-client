import {
    findTripByQuery,
    TripSearchCandidate,
} from './find-trip-by-query.util';

const c = (
    tripId: string,
    tripNumber: string,
    minMinute: number,
    operationNumber?: string,
): TripSearchCandidate => ({ tripId, tripNumber, operationNumber, minMinute });

describe('findTripByQuery', () => {
    it('列車番号に当たる', () => {
        expect(findTripByQuery('1530', [c('a', '1530', 300)], 0)).toBe('a');
    });

    it('運用番号に、小文字・全角でも当たる', () => {
        const list = [c('a', '1530', 300, '54K')];
        expect(findTripByQuery('54k', list, 0)).toBe('a');
        expect(findTripByQuery('５４Ｋ', list, 0)).toBe('a');
    });

    it('列車番号と運用番号の両方に当たるなら、列車番号を先にする', () => {
        const list = [c('op', '1530', 300, 'B554K'), c('trip', 'B554K', 500)];
        expect(findTripByQuery('B554K', list, 0)).toBe('trip');
    });

    it('当たりが何本もあれば、左端以降で最も早いもの', () => {
        const list = [c('a', '1530', 300), c('b', '1530', 600)];
        expect(findTripByQuery('1530', list, 400)).toBe('b');
    });

    it('左端より後に無ければ、最も遅いもの', () => {
        const list = [c('a', '1530', 300), c('b', '1530', 600)];
        expect(findTripByQuery('1530', list, 700)).toBe('b');
    });

    it('空・空白だけ・どれにも当たらないなら null', () => {
        const list = [c('a', '1530', 300)];
        expect(findTripByQuery('', list, 0)).toBeNull();
        expect(findTripByQuery('  ', list, 0)).toBeNull();
        expect(findTripByQuery('9999', list, 0)).toBeNull();
    });
});
