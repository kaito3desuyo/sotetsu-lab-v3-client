import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { lastValueFrom, of } from 'rxjs';

import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { ServiceListState } from 'src/app/global-states/service-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { ServiceService } from 'src/app/libs/service/usecase/service.service';
import { TripBlockDetailsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { EAdminTimetableEditFormMode } from '../enums/admin-timetable-edit-form.enum';
import { AdminTimetableEditFormStore } from '../stores/admin-timetable-edit-form.store';
import { AdminTimetableEditFormService } from './admin-timetable-edit-form.service';

describe('AdminTimetableEditFormService', () => {
    let service: AdminTimetableEditFormService;
    let store: InstanceType<typeof AdminTimetableEditFormStore>;
    let tripBlockService: {
        findOneById: jest.Mock;
        findManyByFilter: jest.Mock;
        createMany: jest.Mock;
        replaceOne: jest.Mock;
    };
    let operationService: { findManyByCalendarId: jest.Mock };
    let tripClassService: { findMany: jest.Mock };

    beforeEach(() => {
        tripBlockService = {
            findOneById: jest.fn(() =>
                of({ tripBlockId: 'block-1', trips: [] }),
            ),
            findManyByFilter: jest.fn(() => of([])),
            createMany: jest.fn(() => of([])),
            replaceOne: jest.fn(() => of({})),
        };
        operationService = { findManyByCalendarId: jest.fn(() => of([])) };
        tripClassService = { findMany: jest.fn(() => of([])) };

        TestBed.configureTestingModule({
            providers: [
                AdminTimetableEditFormService,
                {
                    provide: DeviceStorage,
                    useValue: {
                        getItem: jest.fn().mockResolvedValue(null),
                        setItem: jest.fn().mockResolvedValue(undefined),
                    },
                },
                { provide: ServiceService, useValue: {} },
                {
                    provide: CalendarService,
                    useValue: {
                        findOne: jest.fn(() => of(null)),
                        findManySpecial: jest.fn(() => of([])),
                    },
                },
                { provide: OperationService, useValue: operationService },
                { provide: TripClassService, useValue: tripClassService },
                { provide: TripBlockService, useValue: tripBlockService },
                {
                    provide: ServiceListState,
                    useValue: { serviceId: signal('service-1') },
                },
            ],
        });
        service = TestBed.inject(AdminTimetableEditFormService);
        store = TestBed.inject(AdminTimetableEditFormStore);

        store.setMode(EAdminTimetableEditFormMode.COPY);
        store.setCalendarId('calendar-1');
        store.setTripDirection(ETripDirection.OUTBOUND);
        store.setTripBlockId(null);
        store.setTargetTripBlock(null);
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    it('B8-3: selectCopySource はコピー元 trip-block を取得しストアへ反映する', (done) => {
        service.selectCopySource('block-1').subscribe(() => {
            expect(tripBlockService.findOneById).toHaveBeenCalledWith({
                id: 'block-1',
            });
            expect(store.tripBlockId()).toBe('block-1');
            done();
        });
    });

    describe('api が「無い」と返す（200 と空の本文）とき', () => {
        it('fetchCalendar は、ダイヤが null なら false を返してストアを触らない', async () => {
            const calendarService = TestBed.inject(
                CalendarService,
            ) as unknown as {
                findOne: jest.Mock;
            };
            calendarService.findOne = jest.fn(() => of(null));

            await expect(lastValueFrom(service.fetchCalendar())).resolves.toBe(
                false,
            );
            expect(store.calendar()).toBeNull();
        });

        it('fetchCalendar は、ダイヤがあれば true を返す', async () => {
            const calendarService = TestBed.inject(
                CalendarService,
            ) as unknown as {
                findOne: jest.Mock;
            };
            calendarService.findOne = jest.fn(() => of({ calendarId: 'c' }));

            await expect(lastValueFrom(service.fetchCalendar())).resolves.toBe(
                true,
            );
            expect(store.calendar()).toEqual({ calendarId: 'c' });
        });

        it('fetchCalendar は、ダイヤの指定が無いなら取らずに true を返す', async () => {
            store.setCalendarId(null);

            await expect(lastValueFrom(service.fetchCalendar())).resolves.toBe(
                true,
            );
        });

        it('fetchTargetTripBlock は、列車が null なら false を返してストアを触らない', async () => {
            store.setTripBlockId('block-1');
            tripBlockService.findOneById.mockReturnValue(of(null));

            await expect(
                lastValueFrom(service.fetchTargetTripBlock()),
            ).resolves.toBe(false);
            expect(store.targetTripBlock()).toBeNull();
        });

        it('fetchTargetTripBlock は、列車があれば true を返してストアへ入れる', async () => {
            store.setTripBlockId('block-1');

            await expect(
                lastValueFrom(service.fetchTargetTripBlock()),
            ).resolves.toBe(true);
            expect(store.targetTripBlock()).not.toBeNull();
        });

        it('fetchTargetTripBlock は、ID が無いなら今までどおり空にして true を返す', async () => {
            await expect(
                lastValueFrom(service.fetchTargetTripBlock()),
            ).resolves.toBe(true);
            expect(tripBlockService.findOneById).not.toHaveBeenCalled();
        });
    });

    describe('読み込んだ列車の通る路線を絞り込みに足す', () => {
        const station = (stationId: string, routeIds: string[]) => ({
            stationId,
            routeStationLists: routeIds.map((routeId) => ({ routeId })),
        });
        const block = {
            tripBlockId: 'block-1',
            trips: [
                {
                    times: [
                        { stationId: '湘南台' },
                        { stationId: '二俣川' },
                        { stationId: '横浜' },
                    ],
                },
            ],
        };

        beforeEach(() => {
            store.setStations([
                station('湘南台', ['izumino']),
                station('二俣川', ['main', 'izumino']),
                station('横浜', ['main']),
                station('厚木', ['atsugi']),
            ] as any);
            store.setSelectedRouteIds(['shinyoko']);
            tripBlockService.findOneById.mockReturnValue(of(block));
        });

        it('コピー元を選んだら、選択中の路線は外さずに足す', (done) => {
            service.selectCopySource('block-1').subscribe(() => {
                expect([...store.selectedRouteIds()].sort()).toEqual([
                    'izumino',
                    'main',
                    'shinyoko',
                ]);
                done();
            });
        });

        it('更新する列車を読み込んだときも足す', (done) => {
            store.setTripBlockId('block-1');
            service.fetchTargetTripBlock().subscribe(() => {
                expect([...store.selectedRouteIds()].sort()).toEqual([
                    'izumino',
                    'main',
                    'shinyoko',
                ]);
                done();
            });
        });
    });

    it('候補は一覧に使う項目だけなので、ID で読んだコピー元を候補で上書きしない', (done) => {
        const target = { tripBlockId: 'block-1', trips: [{ times: [] }] };
        store.setTripBlockId('block-1');
        store.setTargetTripBlock(target as any);
        tripBlockService.findManyByFilter.mockReturnValue(
            of([{ tripBlockId: 'block-1', trips: [] }]),
        );

        service.fetchCopySourceCandidates().subscribe(() => {
            expect(store.targetTripBlock()).toBe(target);
            done();
        });
    });

    it('selectCopySource(null) はコピー元選択を解除する', (done) => {
        service.selectCopySource(null).subscribe(() => {
            expect(tripBlockService.findOneById).not.toHaveBeenCalled();
            expect(store.tripBlockId()).toBeNull();
            done();
        });
    });

    it('fetchCopySourceCandidates は calendarId + tripDirection で、一覧に使う項目だけを取得する（全項目は Lambda の 6MB を超えて 502）', (done) => {
        service.fetchCopySourceCandidates().subscribe(() => {
            expect(tripBlockService.findManyByFilter).toHaveBeenCalledWith({
                calendarId: 'calendar-1',
                tripDirection: ETripDirection.OUTBOUND,
                fields: {
                    trip: ['tripNumber', 'tripClassId'],
                    time: [
                        'stationId',
                        'stopSequence',
                        'arrivalTime',
                        'departureTime',
                    ],
                },
            });
            done();
        });
    });

    it('編集する列車の ID が無ければ、PUT /trip-blocks/null を送らずに失敗させる', (done) => {
        store.setTripBlockId(null);

        service.replaceTripBlock([]).subscribe({
            error: (e: Error) => {
                expect(tripBlockService.replaceOne).not.toHaveBeenCalled();
                expect(e.message).toBe('編集する列車が決まっていません');
                done();
            },
        });
    });

    it('向きが決まっていなければ、候補を取りに行かず空にする（tripDirection=null で 422 になるため）', (done) => {
        store.resetForNewSession();
        store.setCalendarId('calendar-1');
        store.setCopySourceCandidates([
            { tripBlockId: 'stale' },
        ] as TripBlockDetailsDto[]);

        service.fetchCopySourceCandidates().subscribe(() => {
            expect(tripBlockService.findManyByFilter).not.toHaveBeenCalled();
            expect(store.copySourceCandidates()).toEqual([]);
            done();
        });
    });

    it('fetchOperations はリアルタイム運用と同じ順（数字 → G → K）に並べ、100 を除く', (done) => {
        operationService.findManyByCalendarId.mockReturnValue(
            of(
                ['10K', '100', '51', '10G', '9', '10'].map(
                    (operationNumber) => ({ operationNumber }),
                ),
            ),
        );
        service.fetchOperations().subscribe(() => {
            expect(store.operations().map((o) => o.operationNumber)).toEqual([
                '9',
                '10',
                '51',
                '10G',
                '10K',
            ]);
            done();
        });
    });

    it('fetchTripClasses は種別を sequence の順に並べ、sequence の無い種別は最後にする', (done) => {
        tripClassService.findMany.mockReturnValue(
            of([
                { tripClassName: '回送' },
                { tripClassName: '各停', sequence: 3 },
                { tripClassName: '特急', sequence: 1 },
                { tripClassName: '快速', sequence: 2 },
            ]),
        );
        service.fetchTripClasses().subscribe(() => {
            expect(store.tripClasses().map((c) => c.tripClassName)).toEqual([
                '特急',
                '快速',
                '各停',
                '回送',
            ]);
            done();
        });
    });

    it('下書き: getMatchingDraft はコンテキスト不一致なら null を返す', () => {
        expect(service.getMatchingDraft()).toBeNull();
    });

    it('下書き: saveDraft → getMatchingDraft で往復できる', () => {
        service.saveDraft([{ tripNumber: '123' }]);
        const draft = service.getMatchingDraft();
        expect(draft).not.toBeNull();
        expect(draft?.trips).toEqual([{ tripNumber: '123' }]);
        service.clearDraft();
        expect(service.getMatchingDraft()).toBeNull();
    });

    describe('臨時のダイヤ', () => {
        const special = {
            calendarId: 'special-1',
            kind: 'special',
            parentCalendarIds: ['parent-weekday', 'parent-holiday'],
            operationMode: 'append',
        };
        let calendarService: { findOne: jest.Mock };

        beforeEach(() => {
            calendarService = TestBed.inject(CalendarService) as never;
            calendarService.findOne = jest.fn(({ calendarId }) =>
                of(
                    calendarId === 'special-1'
                        ? special
                        : { calendarId, calendarName: calendarId },
                ),
            );
            store.setCalendarId('special-1');
        });

        it('fetchCalendar は親の定期ダイヤを取り、コピー元は先頭の親にする', async () => {
            await lastValueFrom(service.fetchCalendar());

            expect(store.specialCalendar()).toEqual(
                expect.objectContaining({
                    calendarId: 'special-1',
                    parentCalendarIds: ['parent-weekday', 'parent-holiday'],
                }),
            );
            // 臨時のダイヤ 1 つと親 2 つで、同じダイヤを 2 回取らない
            expect(calendarService.findOne).toHaveBeenCalledTimes(3);
            expect(store.parentCalendars().map((c) => c.calendarId)).toEqual([
                'parent-weekday',
                'parent-holiday',
            ]);
            expect(store.copySourceCalendarId()).toBe('parent-weekday');
        });

        it('コピー元の候補は、臨時でなく親のダイヤから引く', async () => {
            await lastValueFrom(service.fetchCalendar());
            await lastValueFrom(service.fetchCopySourceCandidates());

            expect(tripBlockService.findManyByFilter).toHaveBeenCalledWith(
                expect.objectContaining({ calendarId: 'parent-weekday' }),
            );

            await lastValueFrom(
                service.selectCopySourceCalendar('parent-holiday'),
            );

            expect(tripBlockService.findManyByFilter).toHaveBeenLastCalledWith(
                expect.objectContaining({ calendarId: 'parent-holiday' }),
            );
        });

        it('コピー元の親を選び直すと、前の親の列車をフォームから外す', async () => {
            await lastValueFrom(service.fetchCalendar());
            store.setTripBlockId('block-1');
            store.setTargetTripBlock({
                tripBlockId: 'block-1',
                trips: [],
            } as TripBlockDetailsDto);

            await lastValueFrom(
                service.selectCopySourceCalendar('parent-holiday'),
            );

            expect(store.tripBlockId()).toBeNull();
            expect(store.targetTripBlock()).toBeNull();
        });

        it('kind が special でなければ、親があっても臨時にしない', async () => {
            calendarService.findOne.mockReturnValue(
                of({ ...special, kind: 'regular' }),
            );

            await lastValueFrom(service.fetchCalendar());

            expect(store.specialCalendar()).toBeNull();
        });
    });

    describe('運用の選択肢のまとまり（fetchOperations）', () => {
        let calendarService: { findOne: jest.Mock; findManySpecial: jest.Mock };

        const calendars: Record<string, Record<string, unknown>> = {
            'regular-1': {
                calendarId: 'regular-1',
                calendarName: '平日ダイヤ',
                kind: 'regular',
            },
            'regular-2': {
                calendarId: 'regular-2',
                calendarName: '土休日ダイヤ',
                kind: 'regular',
            },
            'cancellable-1': {
                calendarId: 'cancellable-1',
                calendarName: '運休日つき',
                kind: 'cancellable',
                parentCalendarIds: ['regular-1', 'regular-2'],
            },
            'special-1': {
                calendarId: 'special-1',
                calendarName: '臨時A',
                kind: 'special',
                parentCalendarIds: ['regular-1'],
                operationMode: 'append',
                operatingDates: ['2026-12-30', '2026-12-25'],
            },
        };
        const specialsOf: Record<string, unknown[]> = {
            'regular-1': [
                {
                    calendarId: 'special-late',
                    calendarName: '臨時遅',
                    parentCalendarIds: ['regular-1'],
                    operationMode: 'append',
                    operatingDates: ['2027-02-02', '2027-02-01'],
                },
                {
                    calendarId: 'special-1',
                    calendarName: '臨時A',
                    parentCalendarIds: ['regular-1'],
                    operationMode: 'append',
                    operatingDates: ['2026-12-30', '2026-12-25'],
                },
                {
                    calendarId: 'special-none',
                    calendarName: '臨時なし',
                    parentCalendarIds: ['regular-1'],
                    operationMode: 'none',
                    operatingDates: ['2026-12-26'],
                },
                {
                    calendarId: 'special-empty',
                    calendarName: '臨時空',
                    parentCalendarIds: ['regular-1'],
                    operationMode: 'replace',
                    operatingDates: ['2026-12-27'],
                },
            ],
            'regular-2': [],
        };
        const operationsOf: Record<string, string[]> = {
            'regular-1': ['1', '100', '54'],
            'regular-2': ['2'],
            'special-1': ['16K(変)'],
            'special-late': ['12K(変)'],
            'special-none': ['9'],
            'special-empty': [],
            'cancellable-1': [],
        };

        function groupSummary() {
            return store.operationGroups().map((g) => ({
                id: g.calendarId,
                label: g.label,
                kind: g.kind,
                ops: g.operations.map((o) => o.operationNumber),
            }));
        }

        beforeEach(() => {
            calendarService = TestBed.inject(CalendarService) as never;
            calendarService.findOne = jest.fn(({ calendarId }) =>
                of(calendars[calendarId] ?? null),
            );
            calendarService.findManySpecial = jest.fn(({ parentCalendarId }) =>
                of(specialsOf[parentCalendarId] ?? []),
            );
            operationService.findManyByCalendarId.mockImplementation(
                ({ calendarId }: { calendarId: string }) =>
                    of(
                        (operationsOf[calendarId] ?? []).map((n) => ({
                            operationId: `op-${calendarId}-${n}`,
                            calendarId,
                            operationNumber: n,
                        })),
                    ),
            );
        });

        it('定期: 先頭にその定期、続けて臨時を最初の運転日の順に。100・運用なし・持ち方 none は出さない', async () => {
            store.setCalendarId('regular-1');

            await lastValueFrom(service.fetchOperations());

            expect(groupSummary()).toEqual([
                {
                    id: 'regular-1',
                    label: '平日ダイヤ',
                    kind: 'regular',
                    ops: ['1', '54'],
                },
                {
                    id: 'special-1',
                    label: '臨時Aの日',
                    kind: 'special',
                    ops: ['16K(変)'],
                },
                {
                    id: 'special-late',
                    label: '臨時遅の日',
                    kind: 'special',
                    ops: ['12K(変)'],
                },
            ]);
            expect(
                store
                    .operationGroups()
                    .find((g) => g.calendarId === 'special-1')?.operatingDates,
            ).toEqual(['2026-12-25', '2026-12-30']);
            expect(calendarService.findManySpecial).toHaveBeenCalledWith({
                parentCalendarId: 'regular-1',
            });
        });

        it('全まとまりの運用を平らにして operations と editableOperationIds に入れる', async () => {
            store.setCalendarId('regular-1');

            await lastValueFrom(service.fetchOperations());

            const ids = store
                .operationGroups()
                .flatMap((g) => g.operations.map((o) => o.operationId));
            expect(store.operations().map((o) => o.operationId)).toEqual(ids);
            expect(store.editableOperationIds()).toEqual(ids);
            expect(ids).not.toContain('op-regular-1-100');
        });

        it('運休日つき: 親ごとに定期のまとまりとその親の臨時。自身のまとまりは作らない', async () => {
            store.setCalendarId('cancellable-1');

            await lastValueFrom(service.fetchOperations());

            expect(groupSummary().map((g) => g.id)).toEqual([
                'regular-1',
                'special-1',
                'special-late',
                'regular-2',
            ]);
        });

        it('運休日つきで親が無くても、空のまとまりを出して終わる（止まらない）', async () => {
            calendarService.findOne.mockReturnValue(
                of({ ...calendars['cancellable-1'], parentCalendarIds: [] }),
            );
            store.setCalendarId('cancellable-1');

            await lastValueFrom(service.fetchOperations());

            expect(groupSummary()).toEqual([]);
        });

        it('臨時（append）: 臨時自身、続けて親の定期。親の臨時のまとまりは作らない', async () => {
            store.setCalendarId('special-1');

            await lastValueFrom(service.fetchOperations());

            expect(groupSummary().map((g) => g.id)).toEqual([
                'special-1',
                'regular-1',
            ]);
            expect(calendarService.findManySpecial).not.toHaveBeenCalled();
        });

        it('臨時（replace）: 臨時自身だけ', async () => {
            calendarService.findOne.mockReturnValue(
                of({ ...calendars['special-1'], operationMode: 'replace' }),
            );
            store.setCalendarId('special-1');

            await lastValueFrom(service.fetchOperations());

            expect(groupSummary().map((g) => g.id)).toEqual(['special-1']);
        });

        it('同じ運用が 2 つのまとまりに出ない（先に出たほうに残す）', async () => {
            operationsOf['special-1'] = ['16K(変)'];
            operationService.findManyByCalendarId.mockImplementation(
                ({ calendarId }: { calendarId: string }) =>
                    of(
                        calendarId === 'special-1' || calendarId === 'regular-1'
                            ? [
                                  {
                                      operationId: 'shared',
                                      calendarId,
                                      operationNumber: '5',
                                  },
                              ]
                            : [],
                    ),
            );
            store.setCalendarId('special-1');

            await lastValueFrom(service.fetchOperations());

            const all = store
                .operationGroups()
                .flatMap((g) => g.operations.map((o) => o.operationId));
            expect(all).toEqual(['shared']);
            expect(store.operationGroups()[0].calendarId).toBe('special-1');
        });
    });
});
