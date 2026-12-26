import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, Subject, throwError } from 'rxjs';
import { setRouteStations } from 'src/app/global-states/testing/set-route-stations';
import { ServiceListState } from 'src/app/global-states/service-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { ServiceService } from 'src/app/libs/service/usecase/service.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { TRIP_BLOCK_TIMELINE_FIELDS } from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { stationToY } from 'src/app/shared/diagram-scale';
import { TrainDiagramStore } from '../stores/train-diagram.store';
import { TrainDiagramService } from './train-diagram.service';

const representativeTrip = {
    tripBlockId: 'b1',
    trips: [
        {
            tripId: 't1',
            tripClass: { tripClassName: '各停' },
            times: [
                {
                    stationId: 's1',
                    stopSequence: 1,
                    departureTime: '07:00:00',
                    departureDays: 0,
                },
                {
                    stationId: 's2',
                    stopSequence: 2,
                    arrivalTime: '07:10:00',
                    arrivalDays: 0,
                },
            ],
        },
    ],
};

describe('Service: TrainDiagram', () => {
    let service: TrainDiagramService;
    let store: InstanceType<typeof TrainDiagramStore>;
    let serviceServiceMock: { findOneWithStations: jest.Mock };
    let tripBlockServiceMock: {
        findManyByCalendarId: jest.Mock;
        findManyByCalendarIds: jest.Mock;
    };
    let calendarServiceMock: { findOne: jest.Mock; findManyActive: jest.Mock };
    let addCacheTags: jest.Mock;
    const specialList = signal<SpecialCalendarDetailsDto[]>([]);
    const specialListLoaded = signal(false);
    let operationServiceMock: {
        findManyItineraryLinks: jest.Mock;
        findManyByCalendarId: jest.Mock;
        findManyActive: jest.Mock;
    };

    beforeEach(() => {
        serviceServiceMock = {
            findOneWithStations: jest.fn().mockReturnValue(
                of({
                    stations: [
                        { stationId: 's1', stationName: '横浜' },
                        { stationId: 's2', stationName: '星川' },
                    ],
                }),
            ),
        };
        tripBlockServiceMock = {
            findManyByCalendarId: jest
                .fn()
                .mockReturnValue(of({ 0: [representativeTrip], 1: [] })),
            findManyByCalendarIds: jest.fn().mockReturnValue(of([])),
        };

        calendarServiceMock = {
            findOne: jest.fn(),
            findManyActive: jest.fn(),
        };
        addCacheTags = jest.fn();
        operationServiceMock = {
            findManyItineraryLinks: jest.fn().mockReturnValue(of([])),
            findManyByCalendarId: jest.fn().mockReturnValue(of([])),
            findManyActive: jest.fn().mockReturnValue(of([])),
        };

        specialList.set([]);
        specialListLoaded.set(false);
        TestBed.configureTestingModule({
            providers: [
                TrainDiagramService,
                {
                    provide: SpecialCalendarListState,
                    useValue: {
                        specials: specialList,
                        loaded: specialListLoaded,
                    },
                },
                { provide: CalendarService, useValue: calendarServiceMock },
                { provide: OperationService, useValue: operationServiceMock },
                { provide: ServiceService, useValue: serviceServiceMock },
                {
                    provide: ServiceListState,
                    useValue: { serviceId: signal('service-1') },
                },
                {
                    provide: TripClassService,
                    useValue: { findMany: () => of([]) },
                },
                { provide: TripBlockService, useValue: tripBlockServiceMock },
                { provide: SsrResponse, useValue: { addCacheTags } },
                {
                    provide: OperationSightingService,
                    useValue: {
                        findOneTimeCrossSectionByOperationNumber: () => of({}),
                    },
                },
            ],
        });

        store = TestBed.inject(TrainDiagramStore);
        service = TestBed.inject(TrainDiagramService);
    });

    it('fetchCalendar: calendarId 未設定なら取りに行かず、あるとする', async () => {
        store.setCalendarId(null);

        expect(await firstValueFrom(service.fetchCalendar())).toBe(true);
        expect(calendarServiceMock.findOne).not.toHaveBeenCalled();
    });

    it('fetchCalendar: あれば true・api が null を返したら false・失敗はエラーのまま', async () => {
        store.setCalendarId('cal-1');
        calendarServiceMock.findOne.mockReturnValueOnce(
            of({ calendarId: 'cal-1' }),
        );
        expect(await firstValueFrom(service.fetchCalendar())).toBe(true);

        calendarServiceMock.findOne.mockReturnValueOnce(of(null));
        expect(await firstValueFrom(service.fetchCalendar())).toBe(false);

        calendarServiceMock.findOne.mockReturnValueOnce(
            throwError(() => new Error('500')),
        );
        await expect(firstValueFrom(service.fetchCalendar())).rejects.toThrow(
            '500',
        );
    });

    it('fetchTripBlocks: calendarId 未設定なら空をセットする', (done) => {
        store.setCalendarId(null);

        service.fetchTripBlocks().subscribe(() => {
            expect(store.tripBlocksByDirection()).toEqual({});
            done();
        });
    });

    it('fetchTripBlocks: 項目を絞って取り、種別の一覧から種別を補ってストアへ設定する', (done) => {
        store.setCalendarId('cal-1');
        store.setTripClasses([
            {
                tripClassId: 'tc-1',
                tripClassName: '快速',
                tripClassColor: '#3f51b5',
            } as any,
        ]);
        tripBlockServiceMock.findManyByCalendarId.mockReturnValueOnce(
            of({
                0: [
                    {
                        tripBlockId: 'b1',
                        trips: [{ tripId: 't1', tripClassId: 'tc-1' }],
                    },
                ],
                1: [],
            }),
        );

        service.fetchTripBlocks().subscribe(() => {
            expect(
                tripBlockServiceMock.findManyByCalendarId,
            ).toHaveBeenCalledWith({
                calendarId: 'cal-1',
                fields: TRIP_BLOCK_TIMELINE_FIELDS,
            });
            expect(
                store.tripBlocksByDirection()[0][0].trips?.[0].tripClass
                    ?.tripClassName,
            ).toBe('快速');
            done();
        });
    });

    describe('日付モード', () => {
        const regular = { calendarId: 'CAL-R', kind: 'regular' };
        const special = { calendarId: 'cal-s', kind: 'special' };

        beforeEach(() => {
            store.setCalendarId(null);
            store.setDate('2027-03-19');
            calendarServiceMock.findManyActive.mockReturnValue(
                of([regular, special]),
            );
        });

        it('fetchCalendar: ダイヤを探さず、あるとする', async () => {
            expect(await firstValueFrom(service.fetchCalendar())).toBe(true);
            expect(calendarServiceMock.findOne).not.toHaveBeenCalled();
        });

        it('fetchTripBlocks: その日に有効なダイヤ全部の列車を、calendarId つきの項目で取る', async () => {
            await firstValueFrom(service.fetchTripBlocks());

            expect(calendarServiceMock.findManyActive).toHaveBeenCalledWith({
                date: '2027-03-19',
            });
            expect(
                tripBlockServiceMock.findManyByCalendarIds,
            ).toHaveBeenCalledWith({
                calendarIds: ['CAL-R', 'cal-s'],
                fields: {
                    ...TRIP_BLOCK_TIMELINE_FIELDS,
                    trip: [...TRIP_BLOCK_TIMELINE_FIELDS['trip'], 'calendarId'],
                },
            });
            expect(
                tripBlockServiceMock.findManyByCalendarId,
            ).not.toHaveBeenCalled();
            expect(store.activeCalendars()).toEqual([regular, special]);
        });

        it('fetchTripBlocks: 取った運行ブロックを tripDirection ごとに分け、種別を補う', async () => {
            store.setTripClasses([
                { tripClassId: 'tc-1', tripClassName: '快速' } as any,
            ]);
            tripBlockServiceMock.findManyByCalendarIds.mockReturnValue(
                of([
                    {
                        tripBlockId: 'b0',
                        trips: [
                            {
                                tripId: 't0',
                                tripDirection: 0,
                                tripClassId: 'tc-1',
                            },
                        ],
                    },
                    {
                        tripBlockId: 'b1',
                        trips: [{ tripId: 't1', tripDirection: 1 }],
                    },
                ]),
            );

            await firstValueFrom(service.fetchTripBlocks());

            const byDirection = store.tripBlocksByDirection();
            expect(byDirection[0].map((b) => b.tripBlockId)).toEqual(['b0']);
            expect(byDirection[1].map((b) => b.tripBlockId)).toEqual(['b1']);
            expect(byDirection[0][0].trips?.[0].tripClass?.tripClassName).toBe(
                '快速',
            );
        });

        it('fetchTripBlocks: CDN のタグは、その日に有効なダイヤ全部の calendar:<id>', async () => {
            await firstValueFrom(service.fetchTripBlocks());

            expect(addCacheTags).toHaveBeenCalledWith([
                'calendar:cal-r',
                'calendar:cal-s',
            ]);
        });

        it('fetchTripBlocks: その日に有効なダイヤが無ければ、空の図にする', async () => {
            calendarServiceMock.findManyActive.mockReturnValue(of([]));

            await firstValueFrom(service.fetchTripBlocks());

            expect(
                tripBlockServiceMock.findManyByCalendarIds,
            ).toHaveBeenCalledWith(
                expect.objectContaining({ calendarIds: [] }),
            );
            expect(Object.values(store.tripBlocksByDirection()).flat()).toEqual(
                [],
            );
        });

        it('日付を素早く変えて古い応答が最後に届いても、新しい図を上書きしない', async () => {
            const oldActive$ = new Subject<any[]>();
            const newActive$ = new Subject<any[]>();
            calendarServiceMock.findManyActive
                .mockReturnValueOnce(oldActive$)
                .mockReturnValueOnce(newActive$);
            tripBlockServiceMock.findManyByCalendarIds.mockImplementation(
                ({ calendarIds }: { calendarIds: string[] }) =>
                    of([
                        {
                            tripBlockId: `b-${calendarIds[0]}`,
                            trips: [{ tripId: 't', tripDirection: 0 }],
                        },
                    ]),
            );

            store.setDate('2027-03-19');
            const oldFetch = firstValueFrom(
                service.fetchTripBlocks(store.nextFetchSeq()),
            );
            store.setDate('2027-03-20');
            const newFetch = firstValueFrom(
                service.fetchTripBlocks(store.nextFetchSeq()),
            );

            newActive$.next([{ calendarId: 'NEW', kind: 'regular' }]);
            await newFetch;
            oldActive$.next([{ calendarId: 'OLD', kind: 'special' }]);
            await oldFetch;

            expect(store.activeCalendars().map((c) => c.calendarId)).toEqual([
                'NEW',
            ]);
            expect(store.tripBlocksByDirection()[0][0].tripBlockId).toBe(
                'b-NEW',
            );
            expect(addCacheTags).toHaveBeenCalledTimes(1);
            expect(addCacheTags).toHaveBeenCalledWith(['calendar:new']);
        });

        it('ダイヤの一覧だけ届いて列車がまだのときは、ダイヤもストアに書かない', async () => {
            const blocks$ = new Subject<any[]>();
            tripBlockServiceMock.findManyByCalendarIds.mockReturnValue(blocks$);
            const pending = firstValueFrom(
                service.fetchTripBlocks(store.nextFetchSeq()),
            );

            expect(store.activeCalendars()).toEqual([]);
            blocks$.next([]);
            await pending;
            expect(store.activeCalendars().length).toBe(2);
        });

        it('fetchOperationIds: その日に有効な運用の id をストアへ入れる', async () => {
            operationServiceMock.findManyActive.mockReturnValue(
                of([{ operationId: 'op-1' }, { operationId: 'op-copy' }]),
            );

            await firstValueFrom(service.fetchOperationIds());

            expect(operationServiceMock.findManyActive).toHaveBeenCalledWith({
                date: '2027-03-19',
            });
            expect(store.operationIds()).toEqual(['op-1', 'op-copy']);
        });

        it('fetchOperationIds: 取れなくても空として扱い、投げない', async () => {
            operationServiceMock.findManyActive.mockReturnValue(
                throwError(() => new Error('500')),
            );

            await firstValueFrom(service.fetchOperationIds());

            expect(store.operationIds()).toEqual([]);
        });

        it('古い日の運用・つながりの応答は、新しい日の分を上書きしない', async () => {
            const oldOps$ = new Subject<any[]>();
            const newOps$ = new Subject<any[]>();
            const oldLinks$ = new Subject<any[]>();
            const newLinks$ = new Subject<any[]>();
            operationServiceMock.findManyActive
                .mockReturnValueOnce(oldOps$)
                .mockReturnValueOnce(newOps$);
            operationServiceMock.findManyItineraryLinks
                .mockReturnValueOnce(oldLinks$)
                .mockReturnValueOnce(newLinks$);

            store.setDate('2027-03-19');
            const oldSeq = store.nextFetchSeq();
            const oldOps = firstValueFrom(service.fetchOperationIds(oldSeq));
            const oldLinks = firstValueFrom(
                service.fetchItineraryLinks(oldSeq),
            );
            store.setDate('2027-03-20');
            const newSeq = store.nextFetchSeq();
            const newOps = firstValueFrom(service.fetchOperationIds(newSeq));
            const newLinks = firstValueFrom(
                service.fetchItineraryLinks(newSeq),
            );

            newOps$.next([{ operationId: 'new-op' }]);
            newLinks$.next([{ tag: 'new' }]);
            await newOps;
            await newLinks;
            oldOps$.next([{ operationId: 'old-op' }]);
            oldLinks$.next([{ tag: 'old' }]);
            await oldOps;
            await oldLinks;

            expect(store.operationIds()).toEqual(['new-op']);
            expect(store.itineraryLinks()).toEqual([{ tag: 'new' }]);
        });

        it('fetchItineraryLinks: 日付で取る', async () => {
            await firstValueFrom(service.fetchItineraryLinks());

            expect(
                operationServiceMock.findManyItineraryLinks,
            ).toHaveBeenCalledWith({ date: '2027-03-19' });
        });
    });

    it('ダイヤで開くときの運用の範囲は、そのダイヤの運用', async () => {
        store.setCalendarId('cal-1');
        operationServiceMock.findManyByCalendarId.mockReturnValue(
            of([{ operationId: 'op-1' }]),
        );

        await firstValueFrom(service.fetchOperationIds());

        expect(operationServiceMock.findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: 'cal-1',
        });
        expect(store.operationIds()).toEqual(['op-1']);
    });

    it('ダイヤで開くときは、今までどおり calendarId で取り、タグはサービスでは付けない', async () => {
        store.setCalendarId('cal-1');

        await firstValueFrom(service.fetchTripBlocks());
        await firstValueFrom(service.fetchItineraryLinks());

        expect(
            tripBlockServiceMock.findManyByCalendarIds,
        ).not.toHaveBeenCalled();
        expect(
            operationServiceMock.findManyItineraryLinks,
        ).toHaveBeenCalledWith({ calendarId: 'cal-1' });
        expect(addCacheTags).not.toHaveBeenCalled();
    });

    describe('臨時ダイヤ S を選んだとき', () => {
        const special = (
            calendarId: string,
            replacedTripIds: string[] = [],
        ): SpecialCalendarDetailsDto =>
            ({
                calendarId,
                calendarName: calendarId,
                parentCalendarIds: ['cal-1'],
                replacedTripIds,
            }) as unknown as SpecialCalendarDetailsDto;

        beforeEach(() => {
            store.setCalendarId('cal-1');
            store.setSpecialId('s1');
            specialList.set([special('s1', ['rep']), special('s2')]);
            specialListLoaded.set(true);
        });

        it('fetchTripBlocks: 臨時込みで取り、S が置き換える列車と別の臨時の列車を外す', async () => {
            tripBlockServiceMock.findManyByCalendarId.mockReturnValueOnce(
                of({
                    0: [
                        {
                            tripBlockId: 'b1',
                            trips: [
                                { tripId: 'keep', calendarId: 'cal-1' },
                                { tripId: 'rep', calendarId: 'cal-1' },
                                { tripId: 'mine', calendarId: 's1' },
                                { tripId: 'other', calendarId: 's2' },
                            ],
                        },
                        {
                            tripBlockId: 'b2',
                            trips: [{ tripId: 'other2', calendarId: 's2' }],
                        },
                    ],
                    1: [],
                }),
            );

            await firstValueFrom(service.fetchTripBlocks());

            const call =
                tripBlockServiceMock.findManyByCalendarId.mock.calls[0][0];
            expect(call.calendarId).toBe('cal-1');
            expect(call.includeSpecials).toBe(true);
            expect(call.fields.trip).toContain('calendarId');
            const blocks = store.tripBlocksByDirection()[0];
            expect(blocks).toHaveLength(1);
            expect(blocks[0].trips?.map((t) => t.tripId)).toEqual([
                'keep',
                'mine',
            ]);
        });

        it('fetchTripBlocks: 一覧が取れていなければ、親の定期の姿で取る', async () => {
            specialListLoaded.set(false);
            specialList.set([]);

            await firstValueFrom(service.fetchTripBlocks());

            expect(
                tripBlockServiceMock.findManyByCalendarId,
            ).toHaveBeenCalledWith({
                calendarId: 'cal-1',
                fields: TRIP_BLOCK_TIMELINE_FIELDS,
            });
        });

        it('fetchItineraryLinks・fetchOperationIds: asSpecial を付けて取る', async () => {
            await firstValueFrom(service.fetchItineraryLinks());
            await firstValueFrom(service.fetchOperationIds());

            expect(
                operationServiceMock.findManyItineraryLinks,
            ).toHaveBeenCalledWith({ calendarId: 'cal-1', asSpecial: 's1' });
            expect(
                operationServiceMock.findManyByCalendarId,
            ).toHaveBeenCalledWith({ calendarId: 'cal-1', asSpecial: 's1' });
        });

        it('fetchCalendar: S が一覧に無ければ false', async () => {
            calendarServiceMock.findOne.mockReturnValue(
                of({ calendarId: 'cal-1' }),
            );
            expect(await firstValueFrom(service.fetchCalendar())).toBe(true);

            specialList.set([special('s2')]);
            expect(await firstValueFrom(service.fetchCalendar())).toBe(false);
        });

        it('fetchCalendar: S の親に calendar_id が無ければ false', async () => {
            calendarServiceMock.findOne.mockReturnValue(
                of({ calendarId: 'cal-1' }),
            );
            specialList.set([
                {
                    ...special('s1'),
                    parentCalendarIds: ['cal-other'],
                } as SpecialCalendarDetailsDto,
            ]);

            expect(await firstValueFrom(service.fetchCalendar())).toBe(false);
        });

        it('fetchCalendar: 一覧が取れていなければ S の有無は問わない', async () => {
            specialListLoaded.set(false);
            specialList.set([]);
            calendarServiceMock.findOne.mockReturnValue(
                of({ calendarId: 'cal-1' }),
            );

            expect(await firstValueFrom(service.fetchCalendar())).toBe(true);
        });
    });

    it('fetchNetworkStations: serviceId で網羅駅を取得してストアへ設定する', (done) => {
        service.fetchNetworkStations().subscribe(() => {
            expect(serviceServiceMock.findOneWithStations).toHaveBeenCalledWith(
                {
                    serviceId: 'service-1',
                },
            );
            expect(store.networkStations().map((s) => s.stationId)).toEqual([
                's1',
                's2',
            ]);
            done();
        });
    });

    it('fetchNetworkStations 後、駅軸（stationAxis）は取得済み tripBlocks から比例配分で算出される', (done) => {
        store.setTripBlocksByDirection({
            0: [representativeTrip as any],
            1: [],
        });
        // 本来は train-diagram.component.ts が RouteStationListState.routeStations から
        // 別途設定する（選択路線フィルタと buildStationAxis の接続駅複製判定に必要）。
        setRouteStations([
            {
                routeId: 'r1',
                routeStationLists: [
                    {
                        routeStationListId: 'r1-s1',
                        routeId: 'r1',
                        stationId: 's1',
                    },
                    {
                        routeStationListId: 'r1-s2',
                        routeId: 'r1',
                        stationId: 's2',
                    },
                ],
            } as any,
        ]);
        store.setSelectedRouteIds(['r1']);

        service.fetchNetworkStations().subscribe(() => {
            const axis = store.stationAxis();
            // 代表各停 1 本の times から駅間 10 分が導出され、駅軸に反映される
            expect(axis && stationToY('s1', axis)).toBe(0);
            expect(axis && stationToY('s2', axis)).toBe(10);
            done();
        });
    });

    it('fetchItineraryLinks: 取れたら failed: false を返し、ストアへ設定する', async () => {
        store.setCalendarId('cal-1');
        const links = [{ operationId: 'op-1' }];
        operationServiceMock.findManyItineraryLinks.mockReturnValueOnce(
            of(links),
        );

        await expect(
            firstValueFrom(service.fetchItineraryLinks()),
        ).resolves.toEqual({ failed: false });
        expect(store.itineraryLinks()).toEqual(links);
    });

    it('fetchItineraryLinks: 取れなくても空として扱い、failed: true を返す', async () => {
        store.setCalendarId('cal-1');
        store.setItineraryLinks([{ operationId: 'old' } as any]);
        operationServiceMock.findManyItineraryLinks.mockReturnValueOnce(
            throwError(() => new Error('offline')),
        );

        await expect(
            firstValueFrom(service.fetchItineraryLinks()),
        ).resolves.toEqual({ failed: true });
        expect(store.itineraryLinks()).toEqual([]);
    });

    describe('fetchData', () => {
        const hooks = (): {
            firstLoad: boolean;
            onLoaded: jest.Mock;
            onCalendarMissing: jest.Mock;
        } => ({
            firstLoad: true,
            onLoaded: jest.fn(),
            onCalendarMissing: jest.fn(),
        });

        it('列車を取り直す取得が成功したら、onLoaded を呼び、骨組みを消し、読み込み中を戻す', async () => {
            store.setCalendarId('cal-1');
            calendarServiceMock.findOne.mockReturnValue(
                of({ calendarId: 'cal-1' }),
            );
            const flags = hooks();

            await service.fetchData({ refetchTripBlocks: true, ...flags });

            expect(flags.onLoaded).toHaveBeenCalledTimes(1);
            expect(flags.onCalendarMissing).not.toHaveBeenCalled();
            expect(store.hasFetchedTrainDiagram()).toBe(true);
            expect(store.isLoading()).toBe(false);
            expect(serviceServiceMock.findOneWithStations).toHaveBeenCalled();
        });

        it('初回でなければ、路線網の駅は取り直さない', async () => {
            store.setCalendarId('cal-1');
            calendarServiceMock.findOne.mockReturnValue(
                of({ calendarId: 'cal-1' }),
            );

            await service.fetchData({
                refetchTripBlocks: true,
                ...hooks(),
                firstLoad: false,
            });

            expect(
                serviceServiceMock.findOneWithStations,
            ).not.toHaveBeenCalled();
        });

        it('ダイヤが無いと分かったら、onCalendarMissing を呼ぶ', async () => {
            store.setCalendarId('cal-1');
            calendarServiceMock.findOne.mockReturnValue(of(null));
            const flags = hooks();

            await service.fetchData({ refetchTripBlocks: true, ...flags });

            expect(flags.onCalendarMissing).toHaveBeenCalledTimes(1);
            expect(flags.onLoaded).toHaveBeenCalledTimes(1);
        });

        it('列車の取得が失敗したら投げ、onLoaded は呼ばず、読み込み中は戻す', async () => {
            store.setCalendarId('cal-1');
            calendarServiceMock.findOne.mockReturnValue(
                of({ calendarId: 'cal-1' }),
            );
            tripBlockServiceMock.findManyByCalendarId.mockReturnValue(
                throwError(() => new Error('500')),
            );
            const flags = hooks();

            await expect(
                service.fetchData({ refetchTripBlocks: true, ...flags }),
            ).rejects.toThrow('500');

            expect(flags.onLoaded).not.toHaveBeenCalled();
            expect(store.isLoading()).toBe(false);
            expect(store.hasFetchedTrainDiagram()).toBe(true);
        });
    });
});
