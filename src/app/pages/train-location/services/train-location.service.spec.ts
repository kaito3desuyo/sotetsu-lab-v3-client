import { TestBed } from '@angular/core/testing';
import { lastValueFrom, of, throwError } from 'rxjs';
import { signal } from '@angular/core';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TRIP_BLOCK_TIMELINE_FIELDS } from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { RouteService } from 'src/app/libs/route/usecase/route.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { TrainLocationStore } from '../stores/train-location.store';
import { TrainLocationService } from './train-location.service';

describe('TrainLocationService（時刻断面をまとめて取る）', () => {
    const findMany = jest.fn();
    const findOneCalendar = jest.fn();
    const findManyByCalendarId = jest.fn();
    const findManyByCalendarIds = jest.fn();
    const findManyItineraryLinks = jest.fn();
    const findManyActive = jest.fn();
    const findManyOperationsByCalendarId = jest.fn();
    const activeCalendarIds = signal<string[]>(['reg', 'sp']);
    let service: TrainLocationService;
    let store: InstanceType<typeof TrainLocationStore>;

    beforeEach(() => {
        findMany.mockReset();
        findOneCalendar.mockReset();
        findManyByCalendarId.mockReset().mockReturnValue(of({ 0: [], 1: [] }));
        findManyByCalendarIds.mockReset().mockReturnValue(of([]));
        findManyItineraryLinks.mockReset().mockReturnValue(of([]));
        findManyActive.mockReset().mockReturnValue(of([]));
        findManyOperationsByCalendarId.mockReset().mockReturnValue(of([]));
        activeCalendarIds.set(['reg', 'sp']);
        TestBed.configureTestingModule({
            providers: [
                TrainLocationService,
                {
                    provide: OperationSightingService,
                    useValue: {
                        findManyTimeCrossSectionsByOperationNumbers: findMany,
                    },
                },
                {
                    provide: CalendarService,
                    useValue: { findOne: findOneCalendar },
                },
                { provide: RouteService, useValue: {} },
                { provide: TripClassService, useValue: {} },
                {
                    provide: TripBlockService,
                    useValue: { findManyByCalendarId, findManyByCalendarIds },
                },
                {
                    provide: OperationService,
                    useValue: {
                        findManyItineraryLinks,
                        findManyActive,
                        findManyByCalendarId: findManyOperationsByCalendarId,
                    },
                },
                {
                    provide: TodaysCalendarListState,
                    useValue: { activeCalendarIds },
                },
            ],
        });
        service = TestBed.inject(TrainLocationService);
        store = TestBed.inject(TrainLocationStore);
    });

    it('現在時刻モードは、列車を組で・つながりを日付で取る', async () => {
        store.setMode('now');
        store.setCalendarId('reg');

        await lastValueFrom(service.fetchTripBlocks());
        await lastValueFrom(service.fetchItineraryLinks());

        expect(findManyByCalendarIds).toHaveBeenCalledWith({
            calendarIds: ['reg', 'sp'],
            fields: TRIP_BLOCK_TIMELINE_FIELDS,
        });
        expect(findManyByCalendarId).not.toHaveBeenCalled();
        expect(findManyItineraryLinks).toHaveBeenCalledWith({
            date: railwayDateKey(),
        });
    });

    it('時刻指定モードは今までどおり calendar_id で取る', async () => {
        store.setMode('specified');
        store.setCalendarId('cal-x');

        await lastValueFrom(service.fetchTripBlocks());
        await lastValueFrom(service.fetchItineraryLinks());

        expect(findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: 'cal-x',
            fields: TRIP_BLOCK_TIMELINE_FIELDS,
        });
        expect(findManyByCalendarIds).not.toHaveBeenCalled();
        expect(findManyItineraryLinks).toHaveBeenCalledWith({
            calendarId: 'cal-x',
        });
    });

    it('現在時刻モードで組が空なら取りに行かない', async () => {
        activeCalendarIds.set([]);
        store.setMode('now');

        await lastValueFrom(service.fetchTripBlocks());
        await lastValueFrom(service.fetchItineraryLinks());

        expect(findManyByCalendarIds).not.toHaveBeenCalled();
        expect(findManyItineraryLinks).not.toHaveBeenCalled();
    });

    it('fetchCalendar: calendarId 未設定なら取りに行かず、あるとする', async () => {
        store.setCalendarId(null);

        expect(await lastValueFrom(service.fetchCalendar())).toBe(true);
        expect(findOneCalendar).not.toHaveBeenCalled();
    });

    it('fetchCalendar: あれば true・api が null を返したら false・失敗はエラーのまま', async () => {
        store.setCalendarId('cal-1');
        findOneCalendar.mockReturnValueOnce(of({ calendarId: 'cal-1' }));
        expect(await lastValueFrom(service.fetchCalendar())).toBe(true);

        findOneCalendar.mockReturnValueOnce(of(null));
        expect(await lastValueFrom(service.fetchCalendar())).toBe(false);

        findOneCalendar.mockReturnValueOnce(throwError(() => new Error('500')));
        await expect(lastValueFrom(service.fetchCalendar())).rejects.toThrow(
            '500',
        );
    });

    it('まだ持っていない運用番号だけを 1 回で取り、番号ごとに store へ入れる', async () => {
        const cached = { latestSighting: null } as never;
        store.setOperationSightingTimeCrossSection('11', cached);
        const crossSection = {
            latestSighting: null,
        } as unknown as OperationSightingTimeCrossSectionDto;
        findMany.mockReturnValue(of({ '12': crossSection }));

        const fetched = await lastValueFrom(
            service.fetchMissingOperationSightingTimeCrossSections([
                '11',
                '12',
                '12',
            ]),
        );

        expect(fetched).toBe(true);

        expect(findMany).toHaveBeenCalledTimes(1);
        expect(findMany).toHaveBeenCalledWith({ operationNumbers: ['12'] });
        expect(store.operationSightingTimeCrossSections()['12']).toBe(
            crossSection,
        );
        expect(store.operationSightingTimeCrossSections()['11']).toBe(cached);
    });

    it('全部持っていれば取りに行かない', async () => {
        store.setOperationSightingTimeCrossSection('13', {
            latestSighting: null,
        } as never);

        const fetched = await lastValueFrom(
            service.fetchMissingOperationSightingTimeCrossSections(['13']),
        );

        expect(fetched).toBe(false);
        expect(findMany).not.toHaveBeenCalled();
    });
    describe('fetchOperationIds', () => {
        it('現在時刻モードは、その日に有効な運用の id をストアへ入れる', async () => {
            store.setMode('now');
            store.setCalendarId('reg');
            findManyActive.mockReturnValue(
                of([{ operationId: 'op-1' }, { operationId: 'op-2' }]),
            );

            await lastValueFrom(service.fetchOperationIds());

            expect(findManyActive).toHaveBeenCalledWith({
                date: railwayDateKey(),
            });
            expect(store.operationIds()).toEqual(['op-1', 'op-2']);
        });

        it('時刻指定モードは、URL のダイヤの運用の id を入れる', async () => {
            store.setMode('specified');
            store.setCalendarId('reg');
            findManyOperationsByCalendarId.mockReturnValue(
                of([{ operationId: 'op-9' }]),
            );

            await lastValueFrom(service.fetchOperationIds());

            expect(findManyOperationsByCalendarId).toHaveBeenCalledWith({
                calendarId: 'reg',
            });
            expect(store.operationIds()).toEqual(['op-9']);
        });

        it('取れなくても空として扱い、投げない', async () => {
            store.setMode('now');
            store.setCalendarId('reg');
            store.setOperationIds(['stale']);
            findManyActive.mockReturnValue(throwError(() => new Error('500')));

            await lastValueFrom(service.fetchOperationIds());

            expect(store.operationIds()).toEqual([]);
        });

        it('取るものが無い（時刻指定でダイヤ未選択）ときは空にする', async () => {
            store.setMode('specified');
            store.setCalendarId(null);
            store.setOperationIds(['stale']);

            await lastValueFrom(service.fetchOperationIds());

            expect(store.operationIds()).toEqual([]);
            expect(findManyOperationsByCalendarId).not.toHaveBeenCalled();
        });
    });
});
