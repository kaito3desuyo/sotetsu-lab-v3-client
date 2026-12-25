import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { AdminTripsStore } from '../stores/admin-trips.store';
import { AdminTripsService, FetchResult } from './admin-trips.service';

function trip(tripNumber: string): TripSummaryDto {
    return {
        tripId: `id-${tripNumber}`,
        tripNumber,
        tripBlockId: `block-${tripNumber}`,
    } as TripSummaryDto;
}

describe('AdminTripsService', () => {
    let service: AdminTripsService;
    let store: InstanceType<typeof AdminTripsStore>;
    const tripBlockService = {
        findTripSummaries: jest.fn(),
        deleteTripFromTripBlock: jest.fn(),
    };

    const operationService = { findManyByCalendarId: jest.fn() };

    beforeEach(() => {
        jest.resetAllMocks();
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        TestBed.configureTestingModule({
            providers: [
                AdminTripsService,
                { provide: TripBlockService, useValue: tripBlockService },
                { provide: OperationService, useValue: operationService },
            ],
        });
        service = TestBed.inject(AdminTripsService);
        store = TestBed.inject(AdminTripsStore);
    });

    it('取得に成功したら、列車をストアに置いて loaded を返し、読み込み中を戻す', () => {
        tripBlockService.findTripSummaries.mockReturnValue(of([trip('A')]));
        let result: FetchResult | undefined;
        service.fetch('c1', 0, null).subscribe((r) => (result = r));
        expect(result).toBe('loaded');
        expect(store.trips()).toEqual([trip('A')]);
        expect(store.isLoading()).toBe(false);
    });

    it('forceReload を口に渡す（既定は false）', () => {
        tripBlockService.findTripSummaries.mockReturnValue(of([]));
        service.fetch('c1', 1, null).subscribe();
        service.fetch('c1', 1, null, true).subscribe();
        expect(tripBlockService.findTripSummaries).toHaveBeenNthCalledWith(1, {
            calendarId: 'c1',
            tripDirection: 1,
            forceReload: false,
        });
        expect(tripBlockService.findTripSummaries).toHaveBeenNthCalledWith(2, {
            calendarId: 'c1',
            tripDirection: 1,
            forceReload: true,
        });
    });

    it('取っている間に新しい取得が始まったら、古い応答は捨てて stale を返す', () => {
        const slow = new Subject<TripSummaryDto[]>();
        tripBlockService.findTripSummaries
            .mockReturnValueOnce(slow)
            .mockReturnValueOnce(of([trip('NEW')]));
        const results: FetchResult[] = [];
        service.fetch('c1', 0, null).subscribe((r) => results.push(r));
        service.fetch('c2', 0, null).subscribe((r) => results.push(r));
        slow.next([trip('OLD')]);
        slow.complete();
        expect(results).toEqual(['loaded', 'stale']);
        expect(store.trips()).toEqual([trip('NEW')]);
        expect(store.isLoading()).toBe(false);
    });

    it('失敗したら failed を返し、列車は書き換えず、読み込み中を戻す', () => {
        store.setTrips([trip('KEEP')]);
        tripBlockService.findTripSummaries.mockReturnValue(
            throwError(() => new Error('boom')),
        );
        let result: FetchResult | undefined;
        service.fetch('c1', 0, null).subscribe((r) => (result = r));
        expect(result).toBe('failed');
        expect(store.trips()).toEqual([trip('KEEP')]);
        expect(store.isLoading()).toBe(false);
    });

    it('古い取得が失敗しても、stale を返す', () => {
        const slow = new Subject<TripSummaryDto[]>();
        tripBlockService.findTripSummaries
            .mockReturnValueOnce(slow)
            .mockReturnValueOnce(of([]));
        const results: FetchResult[] = [];
        service.fetch('c1', 0, null).subscribe((r) => results.push(r));
        service.fetch('c2', 0, null).subscribe((r) => results.push(r));
        slow.error(new Error('boom'));
        expect(results).toEqual(['loaded', 'stale']);
    });

    it('停車駅を渡すと stationId 付きで取り、絞っていない一覧も別に取って置く', () => {
        tripBlockService.findTripSummaries.mockImplementation(
            (p: { stationId?: string }) =>
                of(p.stationId ? [trip('A')] : [trip('A'), trip('B')]),
        );
        let result: FetchResult | undefined;
        service.fetch('c1', 0, 's1').subscribe((r) => (result = r));
        expect(result).toBe('loaded');
        expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
            calendarId: 'c1',
            tripDirection: 0,
            stationId: 's1',
            forceReload: false,
        });
        expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
            calendarId: 'c1',
            tripDirection: 0,
            forceReload: false,
        });
        expect(store.trips()).toEqual([trip('A')]);
        expect(store.unfilteredTrips()).toEqual([trip('A'), trip('B')]);
    });

    it('停車駅がなければ 1 回だけ取り、絞っていない一覧にも同じものを置く', () => {
        tripBlockService.findTripSummaries.mockReturnValue(of([trip('A')]));
        service.fetch('c1', 0, null).subscribe();
        expect(tripBlockService.findTripSummaries).toHaveBeenCalledTimes(1);
        expect(store.unfilteredTrips()).toEqual([trip('A')]);
    });

    it('向きを null にすると、tripDirection を渡さずに 1 回で取り、始発の時刻の順に混ぜる', () => {
        const at = (
            tripNumber: string,
            tripDirection: number,
            firstDays: number | null,
            firstTime: string | null,
        ): TripSummaryDto => ({
            ...trip(tripNumber),
            tripDirection,
            firstDays,
            firstTime,
        });
        tripBlockService.findTripSummaries.mockReturnValue(
            of([
                at('U2', 0, 1, '08:00:00'),
                at('U1', 0, 1, '06:00:00'),
                at('D1', 1, 1, '07:00:00'),
                at('N', 0, null, null),
                at('L', 1, 2, '00:10:00'),
            ]),
        );
        service.fetch('c1', null, null).subscribe();
        expect(tripBlockService.findTripSummaries).toHaveBeenCalledTimes(1);
        expect(tripBlockService.findTripSummaries).toHaveBeenCalledWith({
            calendarId: 'c1',
            forceReload: false,
        });
        expect(store.trips().map((t) => t.tripNumber)).toEqual([
            'U1',
            'D1',
            'U2',
            'L',
            'N',
        ]);
    });

    it('fetchOperationNumbers は ids ごとに運用を取り、id → 番号にまとめる', () => {
        operationService.findManyByCalendarId.mockImplementation(
            (p: { calendarId: string }) =>
                of(
                    p.calendarId === 'c1'
                        ? [{ operationId: 'o1', operationNumber: '51K' }]
                        : [{ operationId: 'o2', operationNumber: '52K' }],
                ),
        );
        let result: FetchResult | undefined;
        service
            .fetchOperationNumbers(['c1', 'c2'])
            .subscribe((r) => (result = r));
        expect(result).toBe('loaded');
        expect(operationService.findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: 'c1',
        });
        expect(store.operationNumbers()).toEqual({ o1: '51K', o2: '52K' });
    });

    it('fetchOperationNumbers は古い応答を捨て、失敗したら failed を返す', () => {
        const slow = new Subject<unknown[]>();
        operationService.findManyByCalendarId
            .mockReturnValueOnce(slow)
            .mockReturnValueOnce(
                of([{ operationId: 'o9', operationNumber: '9K' }]),
            );
        const results: FetchResult[] = [];
        service.fetchOperationNumbers(['c1']).subscribe((r) => results.push(r));
        service.fetchOperationNumbers(['c2']).subscribe((r) => results.push(r));
        slow.next([{ operationId: 'o1', operationNumber: 'OLD' }]);
        slow.complete();
        expect(results).toEqual(['loaded', 'stale']);
        expect(store.operationNumbers()).toEqual({ o9: '9K' });

        operationService.findManyByCalendarId.mockReturnValue(
            throwError(() => new Error('boom')),
        );
        let failed: FetchResult | undefined;
        service.fetchOperationNumbers(['c3']).subscribe((r) => (failed = r));
        expect(failed).toBe('failed');
        expect(store.operationNumbers()).toEqual({ o9: '9K' });
    });

    it('deleteTrip は holdAsAnotherTripBlock: false で口を呼ぶ', () => {
        tripBlockService.deleteTripFromTripBlock.mockReturnValue(of(null));
        service.deleteTrip(trip('A')).subscribe();
        expect(tripBlockService.deleteTripFromTripBlock).toHaveBeenCalledWith(
            'block-A',
            { tripId: 'id-A', holdAsAnotherTripBlock: false },
        );
    });
});
