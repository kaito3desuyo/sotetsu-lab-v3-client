import { TestBed } from '@angular/core/testing';
import { patchState } from '@ngrx/signals';
import { unprotected } from '@ngrx/signals/testing';
import {
    RevisionComparisonDto,
    RevisionGroupDto,
    RevisionGroupStatus,
} from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { DEFAULT_REVISION_FILTER } from '../utils/revision-rows.util';
import { AdminRevisionComparisonStore } from './admin-revision-comparison.store';

function group(
    id: string,
    status: RevisionGroupStatus,
    time: string,
): RevisionGroupDto {
    return {
        tripBlockId: id,
        status,
        trips: [
            {
                previous: {
                    tripId: `t-${id}`,
                    tripNumber: id,
                    tripBlockId: id,
                    firstDays: 1,
                    firstTime: time,
                } as TripSummaryDto,
                current: null,
                isSame: null,
                dismissed: status === 'dismissed',
            },
        ],
    };
}

function dto(groups: RevisionGroupDto[]): RevisionComparisonDto {
    return {
        calendarId: 'c1',
        previousCalendar: null,
        groups,
        addedTrips: [],
    };
}

describe('AdminRevisionComparisonStore', () => {
    let store: InstanceType<typeof AdminRevisionComparisonStore>;

    beforeEach(() => {
        store = TestBed.inject(AdminRevisionComparisonStore);
    });

    function openSomething(): void {
        patchState(unprotected(store), {
            comparison: dto([group('g1', 'remaining', '06:00:00')]),
            openKey: 'g1',
            detail: { key: 'g1', previous: null, current: [] },
            detailError: true,
            stale: true,
        });
    }

    describe('setCondition', () => {
        it('同じダイヤと向きなら、openKey・detail・comparison と filter が残る', () => {
            store.setCondition({ calendarId: 'c1', tripDirection: 0 });
            store.setFilter({ ...DEFAULT_REVISION_FILTER, tripNumber: '60' });
            openSomething();

            store.setCondition({ calendarId: 'c1', tripDirection: 0 });

            expect(store.openKey()).toBe('g1');
            expect(store.detail()).not.toBeNull();
            expect(store.comparison()).not.toBeNull();
            expect(store.filter().tripNumber).toBe('60');
        });

        it('ダイヤが変わると、openKey・detail・comparison・stale が消え、filter は残る', () => {
            store.setCondition({ calendarId: 'c1', tripDirection: 0 });
            store.setFilter({ ...DEFAULT_REVISION_FILTER, tripNumber: '60' });
            openSomething();

            store.setCondition({ calendarId: 'c2', tripDirection: 0 });

            expect(store.calendarId()).toBe('c2');
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
            expect(store.detailError()).toBe(false);
            expect(store.comparison()).toBeNull();
            expect(store.stale()).toBe(false);
            expect(store.filter().tripNumber).toBe('60');
        });

        it('向きが変わっても同じように消え、filter は残る', () => {
            store.setCondition({ calendarId: 'c1', tripDirection: 0 });
            store.setFilter({ ...DEFAULT_REVISION_FILTER, tripNumber: '60' });
            openSomething();

            store.setCondition({ calendarId: 'c1', tripDirection: 1 });

            expect(store.tripDirection()).toBe(1);
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
            expect(store.comparison()).toBeNull();
            expect(store.filter().tripNumber).toBe('60');
        });

        it('変わったときだけ、取得・照合・詳細の番号が古くなる', () => {
            store.setCondition({ calendarId: 'c1', tripDirection: 0 });
            const fetchSeq = store.nextFetchSeq();
            const comparisonSeq = store.nextComparisonSeq();
            const openSeq = store.nextOpenSeq();
            const epoch = store.conditionEpoch();

            store.setCondition({ calendarId: 'c1', tripDirection: 0 });
            expect(store.isLatestFetch(fetchSeq)).toBe(true);
            expect(store.isLatestComparison(comparisonSeq)).toBe(true);
            expect(store.isLatestOpen(openSeq)).toBe(true);
            expect(store.conditionEpoch()).toBe(epoch);

            store.setCondition({ calendarId: 'c2', tripDirection: 0 });
            expect(store.isLatestFetch(fetchSeq)).toBe(false);
            expect(store.isLatestComparison(comparisonSeq)).toBe(false);
            expect(store.isLatestOpen(openSeq)).toBe(false);
            expect(store.conditionEpoch()).not.toBe(epoch);
        });

        it('条件が変わっても saving は触らない', () => {
            store.setSaving(true);
            store.setCondition({ calendarId: 'c2', tripDirection: 1 });
            expect(store.saving()).toBe(true);
        });
    });

    describe('computed', () => {
        it('rows は始発の早い順、visibleRows は絞り込み、counts は絞り込み前の件数', () => {
            patchState(unprotected(store), {
                comparison: dto([
                    group('g-b', 'same', '07:00:00'),
                    group('g-a', 'remaining', '06:00:00'),
                    group('g-c', 'partial', '08:00:00'),
                ]),
            });
            expect(store.rows().map((r) => r.key)).toEqual([
                'g-a',
                'g-b',
                'g-c',
            ]);
            expect(store.visibleRows().map((r) => r.key)).toEqual([
                'g-a',
                'g-c',
            ]);
            expect(store.counts()).toEqual({
                remaining: 1,
                partial: 1,
                entered: 1,
                dismissed: 0,
                added: 0,
            });
        });

        it('comparison が null なら rows は空', () => {
            expect(store.rows()).toEqual([]);
        });

        it('isLoading は enable/disable の数で決まる', () => {
            store.enableLoading();
            store.enableLoading();
            store.disableLoading();
            expect(store.isLoading()).toBe(true);
            store.disableLoading();
            expect(store.isLoading()).toBe(false);
        });

        it('writeLocked は saving か stale のとき true', () => {
            expect(store.writeLocked()).toBe(false);
            store.setSaving(true);
            expect(store.writeLocked()).toBe(true);
            store.setSaving(false);
            expect(store.writeLocked()).toBe(false);
            store.setStale(true);
            expect(store.writeLocked()).toBe(true);
        });
    });

    describe('番号', () => {
        it('closeOpen は開いた行を閉じ、読み込み中の詳細の応答を古くする', () => {
            openSomething();
            const seq = store.nextOpenSeq();
            store.closeOpen();
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
            expect(store.detailError()).toBe(false);
            expect(store.openedIds()).toBeNull();
            expect(store.isLatestOpen(seq)).toBe(false);
        });
    });
});
