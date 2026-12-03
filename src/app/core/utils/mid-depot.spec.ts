import { TripOperationListDetailsDto } from '../../libs/trip/usecase/dtos/trip-operation-list-details.dto';
import { segmentRangeOf, segmentStarts } from './mid-depot';

const trip = (id: string, depotIn = false, depotOut = false) =>
    ({
        tripOperationListId: id,
        trip: { depotIn, depotOut },
    }) as TripOperationListDetailsDto;

describe('mid-depot', () => {
    it('入庫のすぐ次が出庫なら区切る', () => {
        const list = [
            trip('a', false, true),
            trip('b', true),
            trip('c', false, true),
            trip('d', true),
        ];
        expect(segmentStarts(list)).toEqual([0, 2]);
        expect(segmentRangeOf(list, 1)).toEqual({ start: 0, end: 1 });
        expect(segmentRangeOf(list, 3)).toEqual({ start: 2, end: 3 });
    });
    it('入庫の次が出庫でなければ区切らない', () => {
        expect(segmentStarts([trip('a'), trip('b', true), trip('c')])).toEqual([
            0,
        ]);
    });
    it('入庫と出庫の両方の印がある列車は、前とも後とも区切る', () => {
        expect(
            segmentStarts([
                trip('a', true),
                trip('b', true, true),
                trip('c', false, true),
            ]),
        ).toEqual([0, 1, 2]);
    });
    it('空なら空', () => {
        expect(segmentStarts([])).toEqual([]);
    });
});
