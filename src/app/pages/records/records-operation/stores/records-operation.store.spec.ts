import { TestBed } from '@angular/core/testing';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { RecordsOperationStore } from './records-operation.store';

const sighting = (
    id: string,
    sightingTime: string,
    extra: Partial<OperationSightingDetailsDto> = {},
): OperationSightingDetailsDto =>
    ({
        operationSightingId: id,
        formationId: 'f1',
        operationId: 'op-70',
        sightingTime,
        ...extra,
    }) as OperationSightingDetailsDto;

describe('RecordsOperationStore', () => {
    it('目撃を鉄道日（4 時区切り）ごとに分け、無効化されたものは除く', () => {
        const store = TestBed.inject(RecordsOperationStore);
        store.setSightings([
            sighting('a', '2026-11-10T20:00:00Z'), // 日本時間 11/11 05:00 → 11/11
            sighting('b', '2026-11-10T18:00:00Z'), // 日本時間 11/11 03:00 → 11/10
            sighting('c', '2026-11-10T21:00:00Z', {
                invalidation: {} as never,
            }),
            sighting('d', '2026-11-11T01:00:00Z'),
        ]);
        const byDate = store.sightingsByDate();
        expect(Object.keys(byDate).sort()).toEqual([
            '2026-11-10',
            '2026-11-11',
        ]);
        expect(byDate['2026-11-11'].map((s) => s.operationSightingId)).toEqual([
            'a',
            'd',
        ]);
    });

    it('取得の世代は新しい番号だけが最新になる', () => {
        const store = TestBed.inject(RecordsOperationStore);
        const first = store.nextFetchSeq();
        const second = store.nextFetchSeq();
        expect(store.isLatestFetch(first)).toBe(false);
        expect(store.isLatestFetch(second)).toBe(true);
        const d1 = store.nextDatesSeq();
        const d2 = store.nextDatesSeq();
        expect(store.isLatestDatesFetch(d1)).toBe(false);
        expect(store.isLatestDatesFetch(d2)).toBe(true);
    });

    it('月を始めると前の月の目撃を捨てる', () => {
        const store = TestBed.inject(RecordsOperationStore);
        store.setSightings([sighting('a', '2026-11-10T20:00:00Z')]);
        store.setLoaded(true);
        store.startMonth({ operationNumber: '70', month: '2026-10' });
        expect(store.sightings()).toEqual([]);
        expect(store.loaded()).toBe(false);
        expect(store.month()).toBe('2026-10');
        expect(store.operationNumber()).toBe('70');
    });

    it('ダイヤごとの運用と運用ごとの行路を、別々に積む', () => {
        const store = TestBed.inject(RecordsOperationStore);
        const a = [{ operationId: 'o1' }] as never[];
        const b = [{ operationId: 'o2' }] as never[];
        store.setOperations('c1', a);
        store.setOperations('c2', b);
        expect(store.operationsByCalendar()).toEqual({ c1: a, c2: b });
        const t1 = { operation: {}, trips: [] } as never;
        store.setTrips('o1', t1);
        expect(store.tripsByOperation()).toEqual({ o1: t1 });
    });

    it('運用の取得に失敗したダイヤを覚え、取れたら外す', () => {
        const store = TestBed.inject(RecordsOperationStore);
        store.setOperationsError('c1');
        store.setOperationsError('c1');
        expect(store.operationsErrorCalendars()).toEqual(['c1']);
        store.setOperations('c1', []);
        expect(store.operationsErrorCalendars()).toEqual([]);
    });

    it('行路の取得に失敗した運用を覚え、取れたら外す', () => {
        const store = TestBed.inject(RecordsOperationStore);
        store.setTripsError('o1');
        store.setTripsError('o1');
        expect(store.tripsErrorOperations()).toEqual(['o1']);
        store.setTrips('o1', { operation: {}, trips: [] } as never);
        expect(store.tripsErrorOperations()).toEqual([]);
    });
});
