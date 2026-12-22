import { TestBed } from '@angular/core/testing';
import { Subject, of, throwError } from 'rxjs';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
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

    beforeEach(() => {
        jest.resetAllMocks();
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        TestBed.configureTestingModule({
            providers: [
                AdminTripsService,
                { provide: TripBlockService, useValue: tripBlockService },
            ],
        });
        service = TestBed.inject(AdminTripsService);
        store = TestBed.inject(AdminTripsStore);
    });

    it('取得に成功したら、列車をストアに置いて loaded を返し、読み込み中を戻す', () => {
        tripBlockService.findTripSummaries.mockReturnValue(of([trip('A')]));
        let result: FetchResult | undefined;
        service.fetch('c1', 0).subscribe((r) => (result = r));
        expect(result).toBe('loaded');
        expect(store.trips()).toEqual([trip('A')]);
        expect(store.isLoading()).toBe(false);
    });

    it('forceReload を口に渡す（既定は false）', () => {
        tripBlockService.findTripSummaries.mockReturnValue(of([]));
        service.fetch('c1', 1).subscribe();
        service.fetch('c1', 1, true).subscribe();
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
        service.fetch('c1', 0).subscribe((r) => results.push(r));
        service.fetch('c2', 0).subscribe((r) => results.push(r));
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
        service.fetch('c1', 0).subscribe((r) => (result = r));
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
        service.fetch('c1', 0).subscribe((r) => results.push(r));
        service.fetch('c2', 0).subscribe((r) => results.push(r));
        slow.error(new Error('boom'));
        expect(results).toEqual(['loaded', 'stale']);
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
