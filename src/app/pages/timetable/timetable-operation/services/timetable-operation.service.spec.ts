import { TestBed } from '@angular/core/testing';
import { lastValueFrom, of, Subject, throwError } from 'rxjs';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { FormationService } from 'src/app/libs/formation/usecase/formation.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TimetableOperationStore } from '../stores/timetable-operation.store';
import { TimetableOperationService } from './timetable-operation.service';

const op63 = { operationId: 'op63', operationNumber: '63', calendarId: 'c1' };
const op64 = { operationId: 'op64', operationNumber: '64', calendarId: 'c1' };
const trips63 = {
    operation: op63,
    trips: [
        {
            tripOperationListId: 'a',
            tripId: 'trip-a',
            operationId: 'op63',
            startTime: { departureDays: 1, departureTime: '06:00:00' },
            endTime: { arrivalDays: 1, arrivalTime: '07:00:00' },
            trip: { tripId: 'trip-a' },
        },
    ],
};
const sighting = (formationId: string, operationId = 'op63') => ({
    operationSightingId: `s-${formationId}`,
    formationId,
    operationId,
    sightingTime: '2026-11-16T06:30:00+09:00',
});

describe('Service: TimetableOperation', () => {
    let service: TimetableOperationService;
    let store: InstanceType<typeof TimetableOperationStore>;
    const calendarService = {
        findManyActive: jest.fn(),
        findOne: jest.fn(),
    };
    const formationService = { findManyBySpecificDate: jest.fn() };
    const operationService = {
        findManyByCalendarId: jest.fn(),
        findManyActive: jest.fn(),
        findOneWithTrips: jest.fn(),
        findOneWithCurrentPosition: jest.fn(),
        findManyItineraryLinks: jest.fn(),
    };
    const tripBlockService = {
        findManyByCalendarId: jest.fn(),
        findManyByCalendarIds: jest.fn(),
    };
    const sightingService = {
        findManyBySpecificPeriod: jest.fn(),
        findOneTimeCrossSectionByOperationNumber: jest.fn(),
    };

    beforeEach(() => {
        jest.resetAllMocks();
        calendarService.findManyActive.mockReturnValue(
            of([{ calendarId: 'c1', kind: 'regular' }]),
        );
        calendarService.findOne.mockReturnValue(of({ calendarId: 'c2' }));
        formationService.findManyBySpecificDate.mockReturnValue(
            of([
                { formationId: 'f1', formationNumber: '8708' },
                { formationId: 'f2', formationNumber: '10701' },
            ]),
        );
        operationService.findManyByCalendarId.mockReturnValue(of([op63, op64]));
        operationService.findManyActive.mockReturnValue(of([op63, op64]));
        tripBlockService.findManyByCalendarIds.mockReturnValue(
            of([
                {
                    tripBlockId: 'b1',
                    trips: [
                        {
                            tripId: 'trip-a',
                            times: [
                                { timeId: 't2', stopSequence: 2 },
                                { timeId: 't1', stopSequence: 1 },
                            ],
                        },
                    ],
                },
            ]),
        );
        operationService.findOneWithTrips.mockReturnValue(of(trips63));
        operationService.findManyItineraryLinks.mockReturnValue(of([]));
        tripBlockService.findManyByCalendarId.mockReturnValue(
            of({
                0: [
                    {
                        trips: [
                            {
                                tripId: 'trip-a',
                                times: [
                                    { timeId: 't2', stopSequence: 2 },
                                    { timeId: 't1', stopSequence: 1 },
                                ],
                            },
                        ],
                    },
                ],
            }),
        );
        sightingService.findManyBySpecificPeriod.mockReturnValue(of([]));
        sightingService.findOneTimeCrossSectionByOperationNumber.mockReturnValue(
            of({
                expectedSighting: { formation: { formationNumber: '8708' } },
            }),
        );
        TestBed.configureTestingModule({
            providers: [
                TimetableOperationService,
                { provide: CalendarService, useValue: calendarService },
                { provide: FormationService, useValue: formationService },
                { provide: OperationService, useValue: operationService },
                { provide: TripBlockService, useValue: tripBlockService },
                {
                    provide: OperationSightingService,
                    useValue: sightingService,
                },
            ],
        });
        service = TestBed.inject(TimetableOperationService);
        store = TestBed.inject(TimetableOperationStore);
    });

    afterEach(() => jest.restoreAllMocks());

    const byDate = (
        viewKind: 'past' | 'today',
        operationNumber = '63',
        date = '2026-11-16',
    ) =>
        lastValueFrom(
            service.fetch({
                operationNumber,
                date,
                calendarId: null,
                viewKind,
            }),
        );

    it('日付の形: 日付からダイヤを引き、その番号の運用の列車と目撃を入れる', async () => {
        sightingService.findManyBySpecificPeriod.mockReturnValue(
            of([sighting('f1')]),
        );
        await byDate('past');
        expect(calendarService.findManyActive).toHaveBeenCalledWith(
            expect.objectContaining({ date: '2026-11-16' }),
        );
        expect(operationService.findManyActive).toHaveBeenCalledWith(
            expect.objectContaining({ date: '2026-11-16' }),
        );
        expect(operationService.findOneWithTrips).toHaveBeenCalledWith(
            expect.objectContaining({ operationId: 'op63' }),
        );
        expect(sightingService.findManyBySpecificPeriod).toHaveBeenCalledWith(
            expect.objectContaining({
                from: '2026-11-16',
                to: '2026-11-16',
                includeCarriedOver: true,
            }),
        );
        expect(store.operation()?.operationId).toBe('op63');
        expect(store.operationNumbers()).toEqual(['63', '64']);
        const tripRow = store.rows().find((r) => r.kind === 'trip');
        expect(tripRow).toEqual(
            expect.objectContaining({
                formationNumber: '8708',
                inferred: false,
            }),
        );
        // 各駅の時刻は trip-block から付け、停車順に並べる
        expect(
            store.trips()?.trips[0].trip?.times?.map((t) => t.timeId),
        ).toEqual(['t1', 't2']);
        expect(store.loaded()).toBe(true);
    });

    it('日付の形: 運用の列車をその日の date で取り、その日の臨時のダイヤの id をストアに入れる', async () => {
        calendarService.findManyActive.mockReturnValue(
            of([
                { calendarId: 'c1', kind: 'regular' },
                { calendarId: 'sp1', kind: 'special' },
            ]),
        );
        await byDate('past');
        expect(operationService.findOneWithTrips).toHaveBeenCalledWith(
            expect.objectContaining({
                operationId: 'op63',
                date: '2026-11-16',
            }),
        );
        expect(store.specialCalendarIds()).toEqual(['sp1']);
    });

    it('ダイヤの形: date を渡さず、臨時のダイヤの id は空', async () => {
        await lastValueFrom(
            service.fetch({
                operationNumber: '63',
                date: null,
                calendarId: 'c2',
                viewKind: 'calendar',
            }),
        );
        const args = operationService.findOneWithTrips.mock
            .calls[0][0] as Record<string, unknown>;
        expect(args).not.toHaveProperty('date');
        expect(store.specialCalendarIds()).toEqual([]);
    });

    it('臨時を選んだダイヤの形: 運用・列車・つながりを asSpecial 付きで取り、時刻は親と臨時の分を取る', async () => {
        await lastValueFrom(
            service.fetch({
                operationNumber: '63',
                date: null,
                calendarId: 'c2',
                specialId: 'sp1',
                viewKind: 'calendar',
            }),
        );
        expect(operationService.findManyByCalendarId).toHaveBeenCalledWith(
            expect.objectContaining({ calendarId: 'c2', asSpecial: 'sp1' }),
        );
        expect(operationService.findOneWithTrips).toHaveBeenCalledWith(
            expect.objectContaining({
                operationId: 'op63',
                asSpecial: 'sp1',
            }),
        );
        expect(operationService.findManyItineraryLinks).toHaveBeenCalledWith(
            expect.objectContaining({ calendarId: 'c2', asSpecial: 'sp1' }),
        );
        expect(tripBlockService.findManyByCalendarIds).toHaveBeenCalledWith(
            expect.objectContaining({ calendarIds: ['c2', 'sp1'] }),
        );
        expect(store.specialCalendarIds()).toEqual(['sp1']);
        expect(store.specialId()).toBe('sp1');
        expect(
            store.trips()?.trips[0].trip?.times?.map((t) => t.timeId),
        ).toEqual(['t1', 't2']);
    });

    it('臨時を選んだダイヤの形: S の日の運用に番号が無ければ運用なし', async () => {
        operationService.findManyByCalendarId.mockReturnValue(of([op64]));
        await lastValueFrom(
            service.fetch({
                operationNumber: '63',
                date: null,
                calendarId: 'c2',
                specialId: 'sp1',
                viewKind: 'calendar',
            }),
        );
        expect(store.operation()).toBeNull();
        expect(operationService.findOneWithTrips).not.toHaveBeenCalled();
    });

    it('定期のダイヤの形: asSpecial を付けない', async () => {
        await lastValueFrom(
            service.fetch({
                operationNumber: '63',
                date: null,
                calendarId: 'c2',
                viewKind: 'calendar',
            }),
        );
        expect(
            operationService.findManyByCalendarId.mock.calls[0][0],
        ).not.toHaveProperty('asSpecial');
        expect(
            operationService.findOneWithTrips.mock.calls[0][0],
        ).not.toHaveProperty('asSpecial');
        expect(tripBlockService.findManyByCalendarId).toHaveBeenCalled();
        expect(store.specialId()).toBeNull();
    });

    it('臨時のダイヤの形のあとで定期のダイヤの形を取ると、fetch の asSpecial と store の specialId を空に戻す', async () => {
        const base = {
            operationNumber: '63',
            date: null,
            calendarId: 'c2',
            viewKind: 'calendar' as const,
        };
        await lastValueFrom(service.fetch({ ...base, specialId: 'sp1' }));
        expect(store.specialId()).toBe('sp1');

        await lastValueFrom(service.fetch(base));

        expect(
            operationService.findManyByCalendarId.mock.calls[1][0],
        ).not.toHaveProperty('asSpecial');
        expect(
            operationService.findOneWithTrips.mock.calls[1][0],
        ).not.toHaveProperty('asSpecial');
        expect(store.specialId()).toBeNull();
        expect(store.specialCalendarIds()).toEqual([]);
    });

    it('今日で目撃が無ければ time-cross-section の編成番号を inferredFormationNumber に入れる', async () => {
        await byDate('today');
        expect(
            sightingService.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalledWith(
            expect.objectContaining({ operationNumber: '63' }),
        );
        expect(store.inferredFormationNumber()).toBe('8708');
        expect(store.rows().find((r) => r.kind === 'trip')).toEqual(
            expect.objectContaining({
                formationNumber: '8708',
                inferred: true,
            }),
        );
    });

    it('time-cross-section を取った時刻を、鉄道日の 0 時からの秒で inferredAtSeconds に入れる', async () => {
        // 2026-11-16 10:30 JST
        jest.spyOn(Date, 'now').mockReturnValue(
            Date.parse('2026-11-16T10:30:00+09:00'),
        );
        await byDate('today');
        expect(store.inferredAtSeconds()).toBe(10.5 * 3600);
    });

    it('今日でもこの運用に目撃があれば time-cross-section を呼ばない', async () => {
        sightingService.findManyBySpecificPeriod.mockReturnValue(
            of([sighting('f1')]),
        );
        await byDate('today');
        expect(
            sightingService.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
    });

    it('ほかの運用の目撃しか無ければ、今日は time-cross-section を呼ぶ', async () => {
        sightingService.findManyBySpecificPeriod.mockReturnValue(
            of([sighting('f1', 'op64')]),
        );
        await byDate('today');
        expect(
            sightingService.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalled();
    });

    it('過去の日は time-cross-section を呼ばない', async () => {
        await byDate('past');
        expect(
            sightingService.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        expect(store.inferredFormationNumber()).toBeNull();
        expect(store.inferredAtSeconds()).toBeNull();
    });

    it('日付の形: その日の組にだけある運用（91K）も見つかり、時刻は組で取る', async () => {
        const op91k = {
            operationId: 'op91k',
            operationNumber: '91K',
            calendarId: 'sp1',
        };
        calendarService.findManyActive.mockReturnValue(
            of([
                { calendarId: 'c1', kind: 'regular' },
                { calendarId: 'sp1', kind: 'special' },
            ]),
        );
        operationService.findManyActive.mockReturnValue(
            of([op63, op64, op91k]),
        );
        operationService.findOneWithTrips.mockReturnValue(
            of({ operation: op91k, trips: [] }),
        );
        await byDate('past', '91K');
        expect(store.notFound()).toBe(false);
        expect(store.operation()?.operationId).toBe('op91k');
        expect(tripBlockService.findManyByCalendarIds).toHaveBeenCalledWith(
            expect.objectContaining({ calendarIds: ['c1', 'sp1'] }),
        );
        expect(tripBlockService.findManyByCalendarId).not.toHaveBeenCalled();
        const linkArgs = operationService.findManyItineraryLinks.mock
            .calls[0][0] as Record<string, unknown>;
        expect(linkArgs).not.toHaveProperty('calendarId');
        expect(store.calendar()?.calendarId).toBe('c1');
    });

    it('ダイヤの形: calendarId のダイヤで引き、目撃を取らない', async () => {
        await lastValueFrom(
            service.fetch({
                operationNumber: '63',
                date: null,
                calendarId: 'c2',
                viewKind: 'calendar',
            }),
        );
        expect(calendarService.findOne).toHaveBeenCalledWith(
            expect.objectContaining({ calendarId: 'c2' }),
        );
        expect(calendarService.findManyActive).not.toHaveBeenCalled();
        expect(operationService.findManyActive).not.toHaveBeenCalled();
        expect(tripBlockService.findManyByCalendarIds).not.toHaveBeenCalled();
        expect(tripBlockService.findManyByCalendarId).toHaveBeenCalledWith(
            expect.objectContaining({ calendarId: 'c2' }),
        );
        expect(operationService.findManyItineraryLinks).toHaveBeenCalledWith(
            expect.objectContaining({ calendarId: 'c2' }),
        );
        expect(sightingService.findManyBySpecificPeriod).not.toHaveBeenCalled();
        expect(
            sightingService.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        expect(operationService.findManyByCalendarId).toHaveBeenCalledWith(
            expect.objectContaining({ calendarId: 'c2' }),
        );
        expect(store.rows().find((r) => r.kind === 'trip')).toEqual(
            expect.objectContaining({ formationNumber: null }),
        );
    });

    it('ダイヤの、運番が変わるつながりを取って運番変更の行にする', async () => {
        operationService.findManyItineraryLinks.mockReturnValue(
            of([
                {
                    tripOperationListId: 'a',
                    tripId: 'trip-a',
                    operationId: 'op63',
                    previous: null,
                    next: {
                        tripOperationListId: 'x',
                        tripId: 'trip-x',
                        operationId: 'op64',
                        operationNumber: '64',
                        stationId: 'st1',
                        rule: 2,
                    },
                },
            ]),
        );
        await byDate('past');
        expect(operationService.findManyItineraryLinks).toHaveBeenCalledWith(
            expect.objectContaining({ date: '2026-11-16' }),
        );
        expect(store.rows().at(-1)).toEqual({
            kind: 'transfer',
            from: '63',
            to: '64',
            stationId: 'st1',
        });
    });

    it('つながりの取得に失敗したら loadError で、列車は出す', async () => {
        operationService.findManyItineraryLinks.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await byDate('past');
        expect(store.loadError()).toBe(true);
        expect(store.rows().some((r) => r.kind === 'trip')).toBe(true);
    });

    it('その番号の運用が無ければ notFound で、エラーにしない', async () => {
        await byDate('past', '99');
        expect(store.notFound()).toBe(true);
        expect(store.loadError()).toBe(false);
        expect(operationService.findOneWithTrips).not.toHaveBeenCalled();
        // 運用番号の欄の候補は出す
        expect(store.operationNumbers()).toEqual(['63', '64']);
    });

    it('ダイヤが無い日は noCalendar', async () => {
        calendarService.findManyActive.mockReturnValue(of([]));
        await byDate('past');
        expect(store.noCalendar()).toBe(true);
        expect(store.notFound()).toBe(false);
    });

    it('取得に失敗したら loadError', async () => {
        operationService.findOneWithTrips.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await byDate('past');
        expect(store.loadError()).toBe(true);
        expect(store.notFound()).toBe(false);
    });

    it('refetchSightings は過去の日とダイヤの形では何もしない', async () => {
        await byDate('past');
        sightingService.findManyBySpecificPeriod.mockClear();
        await lastValueFrom(service.refetchSightings());
        expect(sightingService.findManyBySpecificPeriod).not.toHaveBeenCalled();
    });

    it('refetchSightings は今日なら目撃だけを取り直す', async () => {
        await byDate('today');
        sightingService.findManyBySpecificPeriod.mockReturnValue(
            of([sighting('f2')]),
        );
        operationService.findOneWithTrips.mockClear();
        await lastValueFrom(service.refetchSightings());
        expect(
            sightingService.findManyBySpecificPeriod,
        ).toHaveBeenLastCalledWith(
            expect.objectContaining({ forceReload: true }),
        );
        expect(operationService.findOneWithTrips).not.toHaveBeenCalled();
        expect(store.rows().find((r) => r.kind === 'trip')).toEqual(
            expect.objectContaining({ formationNumber: '10701' }),
        );
    });

    it('古い取得の結果は捨てる（世代番号）', async () => {
        const slow = new Subject<unknown>();
        calendarService.findManyActive.mockReturnValueOnce(slow);
        const first = lastValueFrom(
            service.fetch({
                operationNumber: '63',
                date: '2026-11-15',
                calendarId: null,
                viewKind: 'past',
            }),
        );
        await byDate('past', '64');
        slow.next({ calendarId: 'old' });
        slow.complete();
        await first;
        expect(store.operationNumber()).toBe('64');
        expect(store.calendar()?.calendarId).toBe('c1');
    });

    it('fetchCurrentPosition は今日だけ取る', async () => {
        operationService.findOneWithCurrentPosition.mockReturnValue(
            of({ operationId: 'op63' }),
        );
        await byDate('past');
        await lastValueFrom(service.fetchCurrentPosition());
        expect(
            operationService.findOneWithCurrentPosition,
        ).not.toHaveBeenCalled();
        await byDate('today');
        await lastValueFrom(service.fetchCurrentPosition());
        expect(
            operationService.findOneWithCurrentPosition,
        ).toHaveBeenCalledWith(
            expect.objectContaining({ operationId: 'op63' }),
        );
        expect(store.currentPosition()).toEqual({ operationId: 'op63' });
    });
});
