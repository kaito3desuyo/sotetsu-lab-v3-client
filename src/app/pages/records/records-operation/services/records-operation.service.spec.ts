import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { RecordsOperationStore } from '../stores/records-operation.store';
import { RecordsOperationService } from './records-operation.service';

function setup() {
    const sightingApi = {
        findManyBySpecificPeriod: jest.fn(),
        findOneTimeCrossSectionByOperationNumber: jest.fn(),
    };
    const operationApi = {
        findManyByCalendarId: jest.fn(),
        findOneWithTrips: jest.fn(),
    };
    const calendarDateApi = { findMany: jest.fn() };
    TestBed.configureTestingModule({
        providers: [
            RecordsOperationService,
            { provide: OperationSightingService, useValue: sightingApi },
            { provide: OperationService, useValue: operationApi },
            { provide: CalendarDateService, useValue: calendarDateApi },
        ],
    });
    return {
        sightingApi,
        operationApi,
        calendarDateApi,
        store: TestBed.inject(RecordsOperationStore),
        service: TestBed.inject(RecordsOperationService),
    };
}

describe('RecordsOperationService', () => {
    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('月の目撃を、推定込み・運用の id つきで 1 回取る', async () => {
        const { sightingApi, store, service } = setup();
        const items = [{ operationSightingId: 'a' }];
        sightingApi.findManyBySpecificPeriod.mockReturnValue(of(items));
        await new Promise<void>((resolve) =>
            service
                .fetchMonth({ operationId: 'op-70', month: '2026-11' })
                .subscribe({ complete: resolve }),
        );
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledTimes(1);
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith({
            from: '2026-11-01',
            to: '2026-11-30',
            includeCarriedOver: true,
            operationId: 'op-70',
        });
        expect(store.sightings()).toEqual(items);
        expect(store.sightingsFor()).toEqual({
            operationId: 'op-70',
            month: '2026-11',
        });
        expect(store.loaded()).toBe(true);
        expect(store.isLoading()).toBe(false);
    });

    it('遅れて届いた前の月の結果で上書きしない', () => {
        const { sightingApi, store, service } = setup();
        const old$ = new Subject<unknown[]>();
        const latest$ = new Subject<unknown[]>();
        sightingApi.findManyBySpecificPeriod
            .mockReturnValueOnce(old$)
            .mockReturnValueOnce(latest$);
        service
            .fetchMonth({ operationId: 'op-70', month: '2026-10' })
            .subscribe();
        service
            .fetchMonth({ operationId: 'op-70', month: '2026-11' })
            .subscribe();
        latest$.next([{ operationSightingId: 'new' }]);
        latest$.complete();
        old$.next([{ operationSightingId: 'old' }]);
        old$.complete();
        expect(store.month()).toBe('2026-11');
        expect(store.sightings().map((s) => s.operationSightingId)).toEqual([
            'new',
        ]);
        expect(store.isLoading()).toBe(false);
    });

    it('取得に失敗したら loadError を立てる', () => {
        const { sightingApi, store, service } = setup();
        sightingApi.findManyBySpecificPeriod.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service
            .fetchMonth({ operationId: 'op-70', month: '2026-11' })
            .subscribe();
        expect(store.loadError()).toBe(true);
        expect(store.loaded()).toBe(true);
    });

    it('ダイヤの運用の一覧を取って、ダイヤの id とともに置く', () => {
        const { operationApi, store, service } = setup();
        const ops = [{ operationId: 'op-70' }];
        operationApi.findManyByCalendarId.mockReturnValue(of(ops));
        service.fetchOperations({ calendarId: 'c1' }).subscribe();
        expect(operationApi.findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: 'c1',
        });
        expect(store.operations()).toEqual(ops);
        expect(store.operationsFor()).toBe('c1');
        expect(store.operationsError()).toBe(false);
    });

    it('運用の一覧が取れなければ operationsError を立てて空にする', () => {
        const { operationApi, store, service } = setup();
        operationApi.findManyByCalendarId.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchOperations({ calendarId: 'c1' }).subscribe();
        expect(store.operationsError()).toBe(true);
        expect(store.operations()).toEqual([]);
        expect(store.operationsFor()).toBe('c1');
    });

    it('ダイヤの日は calendarId を渡さず月で取る', () => {
        const { calendarDateApi, store, service } = setup();
        const dates = [{ calendarDateId: 'x' }];
        calendarDateApi.findMany.mockReturnValue(of(dates));
        service.fetchCalendarDates({ month: '2026-11' }).subscribe();
        expect(calendarDateApi.findMany).toHaveBeenCalledWith({
            from: '2026-11-01',
            to: '2026-11-30',
        });
        expect(store.calendarDates()).toEqual(dates);
        expect(store.calendarDatesMonth()).toBe('2026-11');
        expect(store.calendarDatesSettledMonth()).toBe('2026-11');
    });

    it('ダイヤの日が取れなければ、月は置かず、取れなかった月として覚える', () => {
        const { calendarDateApi, store, service } = setup();
        calendarDateApi.findMany.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchCalendarDates({ month: '2026-11' }).subscribe();
        expect(store.calendarDates()).toEqual([]);
        expect(store.calendarDatesMonth()).toBeNull();
        expect(store.calendarDatesSettledMonth()).toBe('2026-11');
    });

    it('要約を運用の番号で取り、運用の id とともに置く', () => {
        const { sightingApi, store, service } = setup();
        store.startMonth({ operationId: 'op-70', month: '2026-11' });
        const summary = { latestSighting: null, expectedSighting: null };
        sightingApi.findOneTimeCrossSectionByOperationNumber.mockReturnValue(
            of(summary),
        );
        service
            .fetchSummary({ operationId: 'op-70', operationNumber: '70' })
            .subscribe();
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalledWith({ operationNumber: '70' });
        expect(store.summary()).toBe(summary);
        expect(store.summaryFor()).toBe('op-70');
    });

    it('運用が替わったあとに届いた前の運用の要約は捨てる', () => {
        const { sightingApi, store, service } = setup();
        store.startMonth({ operationId: 'op-71', month: '2026-11' });
        sightingApi.findOneTimeCrossSectionByOperationNumber.mockReturnValue(
            of({ latestSighting: null, expectedSighting: null }),
        );
        service
            .fetchSummary({ operationId: 'op-70', operationNumber: '70' })
            .subscribe();
        expect(store.summaryFor()).toBeNull();
    });

    it('要約が取れなければ summaryError を立てる', () => {
        const { sightingApi, store, service } = setup();
        store.startMonth({ operationId: 'op-70', month: '2026-11' });
        sightingApi.findOneTimeCrossSectionByOperationNumber.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service
            .fetchSummary({ operationId: 'op-70', operationNumber: '70' })
            .subscribe();
        expect(store.summaryError()).toBe(true);
        expect(store.summaryFor()).toBe('op-70');
    });

    it('行路を取って置く。取れなければ null', () => {
        const { operationApi, store, service } = setup();
        store.startMonth({ operationId: 'op-70', month: '2026-11' });
        const trips = { operation: {}, trips: [] };
        operationApi.findOneWithTrips.mockReturnValue(of(trips));
        service.fetchTrips({ operationId: 'op-70' }).subscribe();
        expect(operationApi.findOneWithTrips).toHaveBeenCalledWith({
            operationId: 'op-70',
        });
        expect(store.trips()).toBe(trips);
        expect(store.tripsFor()).toBe('op-70');

        operationApi.findOneWithTrips.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchTrips({ operationId: 'op-70' }).subscribe();
        expect(store.trips()).toBeNull();
        expect(store.tripsFor()).toBe('op-70');
    });
});
