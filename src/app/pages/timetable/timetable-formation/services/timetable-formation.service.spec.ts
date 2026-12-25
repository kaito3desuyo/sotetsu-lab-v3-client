import { TestBed } from '@angular/core/testing';
import { from, lastValueFrom, of, throwError } from 'rxjs';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { FormationService } from 'src/app/libs/formation/usecase/formation.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TimetableFormationStore } from '../stores/timetable-formation.store';
import { TimetableFormationService } from './timetable-formation.service';

const formation = {
    formationId: 'f1',
    formationNumber: '10708',
    startDate: '2020-01-01',
    endDate: null,
} as never;

const tripsOf = (operationId: string, tol: string[] = []) =>
    ({
        operation: { operationId, operationNumber: operationId },
        trips: tol.map((id) => ({
            tripOperationListId: id,
            startTime: { departureDays: 1, departureTime: '06:00:00' },
            endTime: { arrivalDays: 1, arrivalTime: '07:00:00' },
        })),
    }) as never;

describe('Service: TimetableFormation', () => {
    let service: TimetableFormationService;
    let store: InstanceType<typeof TimetableFormationStore>;
    const calendarService = { findManyActive: jest.fn() };
    const formationService = { findManyBySpecificDate: jest.fn() };
    const operationService = {
        findOneWithTrips: jest.fn(),
        findManyItineraryLinks: jest.fn(),
        findOneWithCurrentPosition: jest.fn(),
    };
    const tripBlockService = { findManyByCalendarIds: jest.fn() };
    const sightingService = {
        findManyBySpecificPeriod: jest.fn(),
        findOneTimeCrossSectionByFormationNumber: jest.fn(),
    };

    afterEach(() => {
        jest.restoreAllMocks();
    });

    beforeEach(() => {
        jest.resetAllMocks();
        calendarService.findManyActive.mockReturnValue(
            of([{ calendarId: 'c1', kind: 'regular' }]),
        );
        formationService.findManyBySpecificDate.mockReturnValue(
            of([formation]),
        );
        operationService.findManyItineraryLinks.mockReturnValue(of([]));
        operationService.findOneWithTrips.mockImplementation(
            ({ operationId }: { operationId: string }) =>
                of(tripsOf(operationId)),
        );
        tripBlockService.findManyByCalendarIds.mockReturnValue(of([]));
        sightingService.findManyBySpecificPeriod.mockReturnValue(of([]));
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: null }),
        );
        TestBed.configureTestingModule({
            providers: [
                TimetableFormationService,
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
        service = TestBed.inject(TimetableFormationService);
        store = TestBed.inject(TimetableFormationStore);
    });

    const run = (
        date: string,
        dateKind: 'past' | 'today' | 'tomorrow',
        formationNumber = '10708',
    ) => lastValueFrom(service.fetchDay({ formationNumber, date, dateKind }));

    it('ダイヤが無い日は noCalendar', async () => {
        calendarService.findManyActive.mockReturnValue(of([]));
        await run('2026-11-11', 'today');
        expect(store.noCalendar()).toBe(true);
        expect(store.rows()).toEqual([]);
    });

    it('日付で開くと、つながりを date で、時刻をその日のダイヤの組で取る', async () => {
        calendarService.findManyActive.mockReturnValue(
            of([
                { calendarId: 'c1', kind: 'regular' },
                { calendarId: 'sp1', kind: 'special' },
            ]),
        );
        await run('2026-11-11', 'past');
        expect(calendarService.findManyActive).toHaveBeenCalledWith(
            expect.objectContaining({ date: '2026-11-11' }),
        );
        expect(operationService.findManyItineraryLinks).toHaveBeenCalledWith(
            expect.objectContaining({ date: '2026-11-11' }),
        );
        const linkArgs = operationService.findManyItineraryLinks.mock
            .calls[0][0] as Record<string, unknown>;
        expect(linkArgs).not.toHaveProperty('calendarId');
        expect(tripBlockService.findManyByCalendarIds).toHaveBeenCalledWith(
            expect.objectContaining({ calendarIds: ['c1', 'sp1'] }),
        );
        expect(store.calendar()?.calendarId).toBe('c1');
    });

    it('運用の列車をその日の date で取り、その日の臨時のダイヤの id をストアに入れる', async () => {
        calendarService.findManyActive.mockReturnValue(
            of([
                { calendarId: 'c1', kind: 'regular' },
                { calendarId: 'sp1', kind: 'special' },
            ]),
        );
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-a' } } }),
        );
        await run('2026-11-12', 'tomorrow');
        expect(operationService.findOneWithTrips).toHaveBeenCalledWith(
            expect.objectContaining({
                operationId: 'op-a',
                date: '2026-11-12',
            }),
        );
        expect(store.specialCalendarIds()).toEqual(['sp1']);
    });

    it('その日に定期が無ければ noCalendar', async () => {
        calendarService.findManyActive.mockReturnValue(
            of([{ calendarId: 'sp1', kind: 'special' }]),
        );
        await run('2026-11-11', 'past');
        expect(store.noCalendar()).toBe(true);
    });

    it('その日に有効な編成が無ければ notFound', async () => {
        formationService.findManyBySpecificDate.mockReturnValue(of([]));
        await run('2026-11-11', 'today');
        expect(store.notFound()).toBe(true);
        expect(store.noCalendar()).toBe(false);
    });

    it('過去の日は includeCarriedOver=true でその日の 4 時から翌日の 4 時を取る', async () => {
        await run('2026-11-01', 'past');
        expect(sightingService.findManyBySpecificPeriod).toHaveBeenCalledWith(
            expect.objectContaining({
                from: '2026-11-01',
                to: '2026-11-01',
                includeCarriedOver: true,
            }),
        );
        expect(
            sightingService.findOneTimeCrossSectionByFormationNumber,
        ).not.toHaveBeenCalled();
    });

    it('明日は searchTime に明日 12:00 を渡す', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-9' } } }),
        );
        await run('2026-11-12', 'tomorrow');
        expect(
            sightingService.findOneTimeCrossSectionByFormationNumber,
        ).toHaveBeenCalledWith(
            expect.objectContaining({
                formationNumber: '10708',
                searchTime: '2026-11-12T12:00:00+09:00',
            }),
        );
        expect(store.firstOperationId()).toBe('op-9');
        // 明日は 12:00（鉄道日の 0 時からの秒）
        expect(store.firstOperationAtSeconds()).toBe(12 * 3600);
        expect(sightingService.findManyBySpecificPeriod).not.toHaveBeenCalled();
    });

    it('今日で目撃が無ければ time-cross-section の運用を最初の運用にする', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockImplementation(
            ({ searchTime }: { searchTime?: string }) =>
                of({
                    expectedSighting: {
                        operation: {
                            operationId: searchTime ? 'op-tomorrow' : 'op-now',
                            operationNumber: searchTime ? '56' : '55',
                        },
                    },
                }),
        );
        jest.spyOn(Date, 'now').mockReturnValue(
            Date.parse('2026-11-11T10:30:00+09:00'),
        );
        await run('2026-11-11', 'today');
        expect(store.firstOperationId()).toBe('op-now');
        // 今日は今の時刻（2026-11-11 の JST 0 時からの秒。10:30 → 37800）
        expect(store.firstOperationAtSeconds()).toBe(10 * 3600 + 30 * 60);
        expect(store.tomorrowOperationId()).toBe('op-tomorrow');
        expect(store.tomorrowOperationNumber()).toBe('56');
        expect(store.canSelectTomorrow()).toBe(true);
    });

    it('運番変更した先の運用の列車を取り終えるまで findOneWithTrips を呼ぶ', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-a' } } }),
        );
        operationService.findManyItineraryLinks.mockReturnValue(
            of([
                {
                    tripOperationListId: 'a1',
                    tripId: 't',
                    operationId: 'op-a',
                    previous: null,
                    next: {
                        tripOperationListId: 'b1',
                        tripId: 't2',
                        operationId: 'op-b',
                        operationNumber: 'op-b',
                        stationId: 's',
                        rule: 1,
                    },
                },
            ]),
        );
        operationService.findOneWithTrips.mockImplementation(
            ({ operationId }: { operationId: string }) =>
                of(
                    operationId === 'op-a'
                        ? tripsOf('op-a', ['a1'])
                        : tripsOf('op-b', ['b1']),
                ),
        );
        await run('2026-11-12', 'tomorrow');
        const ids = operationService.findOneWithTrips.mock.calls.map(
            (c) => c[0].operationId,
        );
        expect(ids).toEqual(['op-a', 'op-b']);
        expect(store.rows().filter((r) => r.kind === 'trip').length).toBe(2);
    });

    it('API が返さない運用を同じ id で二度取りに行かない', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-x' } } }),
        );
        operationService.findOneWithTrips.mockReturnValue(of(null));
        await run('2026-11-12', 'tomorrow');
        expect(operationService.findOneWithTrips).toHaveBeenCalledTimes(1);
    });

    it('API が運用に null を返しても（無い運用）、loadError にしない', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-x' } } }),
        );
        operationService.findOneWithTrips.mockReturnValue(of(null));
        await run('2026-11-12', 'tomorrow');
        expect(store.loadError()).toBe(false);
    });

    it('明日の運用が休車の 100 なら明日は選べない', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockImplementation(
            ({ searchTime }: { searchTime?: string }) =>
                of({
                    expectedSighting: {
                        operation: searchTime
                            ? { operationId: 'op-100', operationNumber: '100' }
                            : { operationId: 'op-now', operationNumber: '55' },
                    },
                }),
        );
        await run('2026-11-11', 'today');
        expect(store.tomorrowOperationId()).toBeNull();
        expect(store.tomorrowOperationNumber()).toBeNull();
        expect(store.canSelectTomorrow()).toBe(false);
    });

    it('明日の運用が返らなければ canSelectTomorrow は false', async () => {
        await run('2026-11-11', 'today');
        expect(store.tomorrowOperationId()).toBeNull();
        expect(store.canSelectTomorrow()).toBe(false);
    });

    it('古い取得の結果は捨てる', async () => {
        let release!: (v: unknown) => void;
        const slow = new Promise((r) => (release = r));
        formationService.findManyBySpecificDate.mockReturnValueOnce(from(slow));
        const first = run('2026-11-10', 'past');
        formationService.findManyBySpecificDate.mockReturnValue(
            of([formation]),
        );
        await run('2026-11-11', 'today');
        release([]);
        await first;
        expect(store.date()).toBe('2026-11-11');
        expect(store.formation()).not.toBeNull();
        expect(store.notFound()).toBe(false);
    });

    it('refetchSightings は今日の目撃だけを取り直す', async () => {
        await run('2026-11-11', 'today');
        sightingService.findManyBySpecificPeriod.mockClear();
        await lastValueFrom(service.refetchSightings());
        expect(sightingService.findManyBySpecificPeriod).toHaveBeenCalledWith(
            expect.objectContaining({ forceReload: true }),
        );
    });

    it('refetchSightings は列車の時刻を表示中のダイヤのキャッシュから取る（取り直さない）', async () => {
        await run('2026-11-11', 'today');
        tripBlockService.findManyByCalendarIds.mockClear();
        await lastValueFrom(service.refetchSightings());
        expect(tripBlockService.findManyByCalendarIds).toHaveBeenCalledWith(
            expect.objectContaining({
                calendarIds: ['c1'],
                forceReload: undefined,
            }),
        );
    });

    it('refetchSightings で最初の自分の目撃が届いたら firstBasis を sighting にする', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-a' } } }),
        );
        await run('2026-11-11', 'today');
        expect(store.firstBasis()).toBe('circulated');
        sightingService.findManyBySpecificPeriod.mockReturnValue(
            of([
                {
                    operationSightingId: 's1',
                    formationId: 'f1',
                    operationId: 'op-a',
                    sightingTime: '2026-11-11T09:06:00+09:00',
                },
            ]),
        );
        await lastValueFrom(service.refetchSightings());
        expect(store.firstBasis()).toBe('sighting');
    });

    it('fetchCurrentPosition は運用の id で位置を取る', async () => {
        await run('2026-11-11', 'today');
        operationService.findOneWithCurrentPosition.mockReturnValue(
            of({ operation: { operationId: 'op-1' } }),
        );
        await lastValueFrom(service.fetchCurrentPosition('op-1'));
        expect(
            operationService.findOneWithCurrentPosition,
        ).toHaveBeenCalledWith(
            expect.objectContaining({ operationId: 'op-1' }),
        );
        expect(store.currentPosition()).not.toBeNull();
    });

    it('fetchCurrentPosition は失敗しても null にしてエラーにしない', async () => {
        await run('2026-11-11', 'today');
        operationService.findOneWithCurrentPosition.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await lastValueFrom(service.fetchCurrentPosition('op-1'));
        expect(store.currentPosition()).toBeNull();
    });

    it('ダイヤの取得に失敗したら loadError で noCalendar にしない', async () => {
        calendarService.findManyActive.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await run('2026-11-11', 'today');
        expect(store.loadError()).toBe(true);
        expect(store.noCalendar()).toBe(false);
        expect(store.notFound()).toBe(false);
    });

    it('今日の最初の運用（time-cross-section）の取得に失敗したら loadError で「不明」にしない', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockImplementation(
            ({ searchTime }: { searchTime?: string }) =>
                searchTime
                    ? of({ expectedSighting: null })
                    : throwError(() => new Error('x')),
        );
        await run('2026-11-11', 'today');
        expect(store.loadError()).toBe(true);
    });

    it('明日の運用の取得に失敗したら loadError', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await run('2026-11-12', 'tomorrow');
        expect(store.loadError()).toBe(true);
    });

    it('今日の画面で明日を選べるかの取得だけが失敗しても、loadError にせず明日を出さない', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockImplementation(
            ({ searchTime }: { searchTime?: string }) =>
                searchTime
                    ? throwError(() => new Error('x'))
                    : of({
                          expectedSighting: {
                              operation: { operationId: 'op-now' },
                          },
                      }),
        );
        await run('2026-11-11', 'today');
        expect(store.loadError()).toBe(false);
        expect(store.canSelectTomorrow()).toBe(false);
        expect(store.firstOperationId()).toBe('op-now');
    });

    it('目撃の取得に失敗したら loadError', async () => {
        sightingService.findManyBySpecificPeriod.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await run('2026-11-11', 'today');
        expect(store.loadError()).toBe(true);
    });

    it('編成・運番変更・運用の列車の取得に失敗しても loadError', async () => {
        formationService.findManyBySpecificDate.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await run('2026-11-11', 'today');
        expect(store.loadError()).toBe(true);
        expect(store.notFound()).toBe(false);

        formationService.findManyBySpecificDate.mockReturnValue(
            of([formation]),
        );
        operationService.findManyItineraryLinks.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await run('2026-11-11', 'today');
        expect(store.loadError()).toBe(true);

        operationService.findManyItineraryLinks.mockReturnValue(of([]));
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-a' } } }),
        );
        operationService.findOneWithTrips.mockReturnValue(
            throwError(() => new Error('x')),
        );
        await run('2026-11-12', 'tomorrow');
        expect(store.loadError()).toBe(true);
    });

    it('取得に成功すれば loadError は false', async () => {
        await run('2026-11-11', 'today');
        expect(store.loadError()).toBe(false);
    });

    it('firstBasis: 目撃があれば sighting', async () => {
        sightingService.findManyBySpecificPeriod.mockReturnValue(
            of([
                {
                    formationId: 'f1',
                    operationId: 'o',
                    sightingTime: '2026-11-11T06:00:00+09:00',
                },
            ]),
        );
        await run('2026-11-11', 'today');
        expect(store.firstBasis()).toBe('sighting');
    });

    it('firstBasis: 目撃が無く引き継ぎなら carried-over、運用だけなら circulated、無ければ unknown', async () => {
        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({
                expectedSighting: { operation: { operationId: 'op-a' } },
                sightedAsOperation: { operationId: 'x', operationNumber: '1' },
            }),
        );
        await run('2026-11-11', 'today');
        expect(store.firstBasis()).toBe('carried-over');

        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: { operation: { operationId: 'op-a' } } }),
        );
        await run('2026-11-11', 'today');
        expect(store.firstBasis()).toBe('circulated');

        sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
            of({ expectedSighting: null }),
        );
        await run('2026-11-11', 'today');
        expect(store.firstBasis()).toBe('unknown');
    });
    describe('各駅の時刻', () => {
        const setupFirstOperation = () => {
            sightingService.findOneTimeCrossSectionByFormationNumber.mockReturnValue(
                of({
                    expectedSighting: { operation: { operationId: 'op-a' } },
                }),
            );
            operationService.findOneWithTrips.mockReturnValue(
                of({
                    operation: { operationId: 'op-a', operationNumber: '1' },
                    trips: [
                        {
                            tripOperationListId: 'a1',
                            tripId: 't1',
                            trip: { tripId: 't1' },
                            startTime: {
                                departureDays: 1,
                                departureTime: '06:00:00',
                            },
                            endTime: {
                                arrivalDays: 1,
                                arrivalTime: '07:00:00',
                            },
                        },
                    ],
                }),
            );
        };

        it('各駅の時刻は trip-block から列車ごとに付ける', async () => {
            setupFirstOperation();
            const time = (stopSequence: number, stationId: string) => ({
                stopSequence,
                stationId,
                arrivalDays: 1,
                arrivalTime: '06:00:00',
                departureDays: 1,
                departureTime: '06:00:00',
            });
            tripBlockService.findManyByCalendarIds.mockReturnValue(
                of([
                    {
                        tripBlockId: 'b1',
                        trips: [
                            {
                                tripId: 't1',
                                times: [time(2, 's2'), time(1, 's1')],
                            },
                            { tripId: 'other', times: [time(1, 'x')] },
                        ],
                    },
                ]),
            );
            await run('2026-11-12', 'tomorrow');
            const row = store
                .rows()
                .find((r) => r.kind === 'trip') as never as {
                trip: { trip: { times: { stopSequence: number }[] } };
            };
            expect(row.trip.trip.times.map((t) => t.stopSequence)).toEqual([
                1, 2,
            ]);
            expect(tripBlockService.findManyByCalendarIds).toHaveBeenCalledWith(
                expect.objectContaining({ calendarIds: ['c1'] }),
            );
        });

        it('trip-block の取得に失敗したら loadError', async () => {
            setupFirstOperation();
            tripBlockService.findManyByCalendarIds.mockReturnValue(
                throwError(() => new Error('x')),
            );
            await run('2026-11-12', 'tomorrow');
            expect(store.loadError()).toBe(true);
        });
    });
});
