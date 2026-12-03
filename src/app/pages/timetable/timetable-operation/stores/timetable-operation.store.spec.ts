import { TestBed } from '@angular/core/testing';
import { trips59 } from '../utils/operation-day.fixtures';
import { TimetableOperationStore } from './timetable-operation.store';

const OP = 'op59';

const TRIPS_59 = trips59(OP);

describe('Store: TimetableOperation', () => {
    let store: InstanceType<typeof TimetableOperationStore>;

    beforeEach(() => {
        store = TestBed.inject(TimetableOperationStore);
        store.start({
            operationNumber: '59',
            date: '2026-11-18',
            viewKind: 'today',
        });
        store.setOperations([TRIPS_59.operation]);
        store.setTrips(TRIPS_59);
    });

    const numbers = () =>
        store
            .rows()
            .filter((r) => r.kind === 'trip')
            .map((r) => r.formationNumber);

    it('inferredAtSeconds を含む区切りにだけ、推定の編成が出る', () => {
        store.setInferredFormationNumber('20105', 17 * 3600);
        expect(numbers()).toEqual([null, '20105', '20105', '20105']);
    });

    it('inferredAtSeconds が無ければ、最初の区切りに出る', () => {
        store.setInferredFormationNumber('20105');
        expect(numbers()).toEqual(['20105', null, null, null]);
    });
});
