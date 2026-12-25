import { TripOperationListDetailsDto } from '../../libs/trip/usecase/dtos/trip-operation-list-details.dto';
import { isMidDepotBoundary, segmentRangeOf, segmentStarts } from './mid-depot';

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
    it('区切りが無い列車の並びなら、全体が 1 つの区切り', () => {
        const list = [trip('a'), trip('b'), trip('c')];
        expect(segmentRangeOf(list, 1)).toEqual({
            start: 0,
            end: list.length - 1,
        });
    });
    it('範囲外の添字は { start: -1, end: -1 }', () => {
        const list = [trip('a'), trip('b')];
        expect(segmentRangeOf([], 0)).toEqual({ start: -1, end: -1 });
        expect(segmentRangeOf(list, -1)).toEqual({ start: -1, end: -1 });
        expect(segmentRangeOf(list, list.length)).toEqual({
            start: -1,
            end: -1,
        });
    });
    it('isMidDepotBoundary は（入庫, 出庫）のときだけ true', () => {
        expect(
            isMidDepotBoundary(trip('a', true), trip('b', false, true)),
        ).toBe(true);
        expect(isMidDepotBoundary(trip('a', true), trip('b'))).toBe(false);
        expect(isMidDepotBoundary(trip('a'), trip('b', false, true))).toBe(
            false,
        );
        const noTrip = {
            tripOperationListId: 'x',
        } as TripOperationListDetailsDto;
        expect(isMidDepotBoundary(noTrip, trip('b', false, true))).toBe(false);
        expect(isMidDepotBoundary(trip('a', true), noTrip)).toBe(false);
    });
});
