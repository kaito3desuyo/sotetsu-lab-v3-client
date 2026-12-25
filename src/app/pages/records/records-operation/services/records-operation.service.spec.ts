import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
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
        findManyActive: jest.fn(),
        findOneWithTrips: jest.fn(),
    };
    const calendarDateApi = { findMany: jest.fn() };
    const calendarApi = { findManyActive: jest.fn() };
    calendarApi.findManyActive.mockReturnValue(of([]));
    TestBed.configureTestingModule({
        providers: [
            RecordsOperationService,
            { provide: OperationSightingService, useValue: sightingApi },
            { provide: OperationService, useValue: operationApi },
            { provide: CalendarDateService, useValue: calendarDateApi },
            { provide: CalendarService, useValue: calendarApi },
        ],
    });
    return {
        sightingApi,
        operationApi,
        calendarDateApi,
        calendarApi,
        store: TestBed.inject(RecordsOperationStore),
        service: TestBed.inject(RecordsOperationService),
    };
}

describe('RecordsOperationService', () => {
    beforeEach(() => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
    });

    it('月の目撃を、推定込み・運用番号つきで 1 回取る', async () => {
        const { sightingApi, store, service } = setup();
        const items = [{ operationSightingId: 'a' }];
        sightingApi.findManyBySpecificPeriod.mockReturnValue(of(items));
        await new Promise<void>((resolve) =>
            service
                .fetchMonth({ operationNumber: '70', month: '2026-11' })
                .subscribe({ complete: resolve }),
        );
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledTimes(1);
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith({
            from: '2026-11-01',
            to: '2026-11-30',
            includeCarriedOver: true,
            operationNumber: '70',
        });
        expect(store.sightings()).toEqual(items);
        expect(store.sightingsFor()).toEqual({
            operationNumber: '70',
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
            .fetchMonth({ operationNumber: '70', month: '2026-10' })
            .subscribe();
        service
            .fetchMonth({ operationNumber: '70', month: '2026-11' })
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
            .fetchMonth({ operationNumber: '70', month: '2026-11' })
            .subscribe();
        expect(store.loadError()).toBe(true);
        expect(store.loaded()).toBe(true);
    });

    it('ダイヤの運用の一覧を取って、ダイヤの id ごとに置く', () => {
        const { operationApi, store, service } = setup();
        const ops = [{ operationId: 'op-70' }];
        operationApi.findManyByCalendarId.mockReturnValue(of(ops));
        service.fetchOperations('c1').subscribe();
        expect(operationApi.findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: 'c1',
        });
        expect(store.operationsByCalendar()).toEqual({ c1: ops });
        expect(store.operationsErrorCalendars()).toEqual([]);
    });

    it('持っているダイヤの運用は取り直さない', () => {
        const { operationApi, service } = setup();
        operationApi.findManyByCalendarId.mockReturnValue(of([]));
        service.fetchOperations('c1').subscribe();
        service.fetchOperations('c1').subscribe();
        expect(operationApi.findManyByCalendarId).toHaveBeenCalledTimes(1);
    });

    it('運用の一覧が取れなければダイヤを失敗に足し、次は取り直す', () => {
        const { operationApi, store, service } = setup();
        operationApi.findManyByCalendarId.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchOperations('c1').subscribe();
        expect(store.operationsErrorCalendars()).toEqual(['c1']);
        expect(store.operationsByCalendar()).toEqual({});
        operationApi.findManyByCalendarId.mockReturnValue(of([]));
        service.fetchOperations('c1').subscribe();
        expect(operationApi.findManyByCalendarId).toHaveBeenCalledTimes(2);
        expect(store.operationsErrorCalendars()).toEqual([]);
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

    it('要約を運用番号で取って置く', () => {
        const { sightingApi, store, service } = setup();
        store.startMonth({ operationNumber: '70', month: '2026-11' });
        const summary = { latestSighting: null, expectedSighting: null };
        sightingApi.findOneTimeCrossSectionByOperationNumber.mockReturnValue(
            of(summary),
        );
        service.fetchSummary('70').subscribe();
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalledWith({ operationNumber: '70' });
        expect(store.summary()).toBe(summary);
        expect(store.summaryFor()).toBe('70');
    });

    it('番号が替わったあとに届いた前の番号の要約は捨てる', () => {
        const { sightingApi, store, service } = setup();
        store.startMonth({ operationNumber: '71', month: '2026-11' });
        sightingApi.findOneTimeCrossSectionByOperationNumber.mockReturnValue(
            of({ latestSighting: null, expectedSighting: null }),
        );
        service.fetchSummary('70').subscribe();
        expect(store.summaryFor()).toBeNull();
    });

    it('要約が取れなければ summaryError を立てる', () => {
        const { sightingApi, store, service } = setup();
        store.startMonth({ operationNumber: '70', month: '2026-11' });
        sightingApi.findOneTimeCrossSectionByOperationNumber.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchSummary('70').subscribe();
        expect(store.summaryError()).toBe(true);
        expect(store.summaryFor()).toBe('70');
    });

    it('行路を運用の id ごとに置き、持っている運用は取り直さない', () => {
        const { operationApi, store, service } = setup();
        const trips = { operation: {}, trips: [] };
        operationApi.findOneWithTrips.mockReturnValue(of(trips));
        service.fetchTrips('op-70').subscribe();
        service.fetchTrips('op-70').subscribe();
        expect(operationApi.findOneWithTrips).toHaveBeenCalledTimes(1);
        expect(operationApi.findOneWithTrips).toHaveBeenCalledWith({
            operationId: 'op-70',
        });
        expect(store.tripsByOperation()).toEqual({ 'op-70': trips });
    });

    it('行路が取れなければ何も置かず、次は取り直す', () => {
        const { operationApi, store, service } = setup();
        operationApi.findOneWithTrips.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchTrips('op-70').subscribe();
        expect(store.tripsByOperation()).toEqual({});
        expect(store.tripsErrorOperations()).toEqual(['op-70']);
        operationApi.findOneWithTrips.mockReturnValue(
            of({ operation: {}, trips: [] }),
        );
        service.fetchTrips('op-70').subscribe();
        expect(operationApi.findOneWithTrips).toHaveBeenCalledTimes(2);
        expect(store.tripsErrorOperations()).toEqual([]);
    });

    it('取り直しを始めたら、返るまでの間も失敗の一覧から外す', () => {
        const { operationApi, store, service } = setup();
        operationApi.findManyByCalendarId.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchOperations('c1').subscribe();
        operationApi.findOneWithTrips.mockReturnValue(
            throwError(() => new Error('x')),
        );
        service.fetchTrips('op-70').subscribe();
        expect(store.operationsErrorCalendars()).toEqual(['c1']);
        expect(store.tripsErrorOperations()).toEqual(['op-70']);
        operationApi.findManyByCalendarId.mockReturnValue(
            new Subject<unknown[]>(),
        );
        operationApi.findOneWithTrips.mockReturnValue(new Subject<unknown>());
        service.fetchOperations('c1').subscribe();
        service.fetchTrips('op-70').subscribe();
        expect(store.operationsErrorCalendars()).toEqual([]);
        expect(store.tripsErrorOperations()).toEqual([]);
    });

    it('行路が null で返ったときも失敗に足す', () => {
        const { operationApi, store, service } = setup();
        operationApi.findOneWithTrips.mockReturnValue(of(null));
        service.fetchTrips('op-70').subscribe();
        expect(store.tripsErrorOperations()).toEqual(['op-70']);
    });

    it('臨時がありうる日の運用を日付で取り、持っている日は取り直さない。失敗は日付に残す', async () => {
        const { operationApi, store, service } = setup();
        operationApi.findManyActive
            .mockReturnValueOnce(of([{ operationId: 'o1' }]))
            .mockReturnValueOnce(throwError(() => new Error('x')));
        const run = (date: string) =>
            new Promise<void>((resolve) =>
                service
                    .fetchSpecialOperations(date)
                    .subscribe({ complete: resolve }),
            );
        await run('2026-12-12');
        await run('2026-12-12');
        await run('2026-12-13');
        expect(operationApi.findManyActive).toHaveBeenCalledTimes(2);
        expect(operationApi.findManyActive).toHaveBeenCalledWith({
            date: '2026-12-12',
        });
        expect(store.specialOperationsByDate()).toEqual({
            '2026-12-12': [{ operationId: 'o1' }],
        });
        expect(store.specialErrorDates()).toEqual(['2026-12-13']);
    });

    it('臨時の日の運用に、その日の有効なダイヤを calendarId で結ぶ（組に無ければ結ばない）', async () => {
        const { operationApi, calendarApi, store, service } = setup();
        operationApi.findManyActive.mockReturnValue(
            of([
                { operationId: 'o1', calendarId: 'c-x' },
                { operationId: 'o2', calendarId: 'c-none' },
            ]),
        );
        calendarApi.findManyActive.mockReturnValue(
            of([{ calendarId: 'c-x', calendarName: '花博臨' }]),
        );
        await new Promise<void>((resolve) =>
            service
                .fetchSpecialOperations('2026-12-12')
                .subscribe({ complete: resolve }),
        );
        expect(calendarApi.findManyActive).toHaveBeenCalledWith({
            date: '2026-12-12',
        });
        expect(store.specialOperationsByDate()['2026-12-12']).toEqual([
            {
                operationId: 'o1',
                calendarId: 'c-x',
                calendar: { calendarId: 'c-x', calendarName: '花博臨' },
            },
            { operationId: 'o2', calendarId: 'c-none' },
        ]);
    });
});
