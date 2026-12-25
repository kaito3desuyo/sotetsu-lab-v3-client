import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { findGroupCandidates } from './admin-trips-group-candidates.util';

function trip(tripNumber: string, o: Partial<TripSummaryDto> = {}) {
    return {
        tripId: tripNumber,
        tripNumber,
        tripDirection: 0,
        firstStationId: 'a',
        firstDays: 1,
        firstTime: '10:00:00',
        lastStationId: 'b',
        lastDays: 1,
        lastTime: '10:30:00',
        ...o,
    } as TripSummaryDto;
}
const self = trip('SELF', {
    firstStationId: 'm',
    firstTime: '10:00:00',
    lastStationId: 'n',
    lastTime: '10:30:00',
});
const none = new Set<string>();
const ids = (r: { trip: TripSummaryDto }[]) => r.map((c) => c.trip.tripNumber);

describe('findGroupCandidates', () => {
    it('前は 0 分と 15 分が入り 16 分は入らない。間と番号の順に並ぶ', () => {
        const trips = [
            trip('P16', { lastStationId: 'm', lastTime: '09:44:00' }),
            trip('P15', { lastStationId: 'm', lastTime: '09:45:00' }),
            trip('P0b', { lastStationId: 'm', lastTime: '10:00:00' }),
            trip('P0a', { lastStationId: 'm', lastTime: '10:00:00' }),
            trip('P2', { lastStationId: 'm', lastTime: '09:58:00' }),
        ];
        const r = findGroupCandidates(self, trips, none);
        expect(ids(r.before)).toEqual(['P0a', 'P0b', 'P2', 'P15']);
        expect(r.before.map((c) => c.gapMinutes)).toEqual([0, 0, 2, 15]);
        expect(r.after).toEqual([]);
    });

    it('後ろは 0 分と 15 分が入り 16 分は入らない', () => {
        const trips = [
            trip('N16', { firstStationId: 'n', firstTime: '10:46:00' }),
            trip('N15', { firstStationId: 'n', firstTime: '10:45:00' }),
            trip('N0', { firstStationId: 'n', firstTime: '10:30:00' }),
        ];
        const r = findGroupCandidates(self, trips, none);
        expect(ids(r.after)).toEqual(['N0', 'N15']);
        expect(r.after.map((c) => c.gapMinutes)).toEqual([0, 15]);
    });

    it('負の間（相手が先に終わっていない）は入らない', () => {
        const trips = [
            trip('P', { lastStationId: 'm', lastTime: '10:01:00' }),
            trip('N', { firstStationId: 'n', firstTime: '10:29:00' }),
        ];
        const r = findGroupCandidates(self, trips, none);
        expect(r.before).toEqual([]);
        expect(r.after).toEqual([]);
    });

    it('駅が合わない列車は入らない', () => {
        const trips = [
            trip('X', { lastStationId: 'z', lastTime: '09:59:00' }),
            trip('Y', { firstStationId: 'z', firstTime: '10:31:00' }),
        ];
        const r = findGroupCandidates(self, trips, none);
        expect(r.before).toEqual([]);
        expect(r.after).toEqual([]);
    });

    it('向きが違う列車は入らない', () => {
        const trips = [
            trip('P', {
                tripDirection: 1,
                lastStationId: 'm',
                lastTime: '09:59:00',
            }),
        ];
        expect(findGroupCandidates(self, trips, none).before).toEqual([]);
    });

    it('自分と同じグループの列車は入らない', () => {
        const same = trip('SELF', { lastStationId: 'm', lastTime: '09:59:00' });
        const member = trip('M', { lastStationId: 'm', lastTime: '09:59:00' });
        const r = findGroupCandidates(self, [same, member], new Set(['M']));
        expect(r.before).toEqual([]);
    });

    it('時刻が null の列車は入らず、自分の時刻が null なら候補なし', () => {
        const nul = trip('P', {
            lastStationId: 'm',
            lastDays: null,
            lastTime: null,
        });
        expect(findGroupCandidates(self, [nul], none).before).toEqual([]);
        const nself = trip('S', {
            firstStationId: 'm',
            firstDays: null,
            firstTime: null,
        });
        const ok = trip('P2', { lastStationId: 'm', lastTime: '09:59:00' });
        expect(findGroupCandidates(nself, [ok], none).before).toEqual([]);
    });

    it('0 時をまたぐ間も分で数える（days=1 の 23:58 → days=2 の 00:02 は 4 分）', () => {
        const s = trip('S', {
            firstStationId: 'm',
            firstDays: 2,
            firstTime: '00:02:00',
        });
        const p = trip('P', {
            lastStationId: 'm',
            lastDays: 1,
            lastTime: '23:58:00',
        });
        expect(findGroupCandidates(s, [p], none).before[0].gapMinutes).toBe(4);
    });
});
