import {
    HTTP_INTERCEPTORS,
    HttpClient,
    provideHttpClient,
    withInterceptorsFromDi,
} from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import { FetchError } from 'src/app/core/classes/custom-error';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { FetchErrorInterceptor } from 'src/app/core/interceptors/fetch-error.interceptor';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import {
    RevisionComparisonDto,
    RevisionGroupDto,
    RevisionGroupStatus,
    RevisionTripPair,
} from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripBlockWithTripsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { AdminRevisionComparisonStore } from '../stores/admin-revision-comparison.store';
import { RevisionRow } from '../utils/revision-rows.util';
import {
    AdminRevisionComparisonService,
    FetchResult,
} from './admin-revision-comparison.service';

function calendar(
    calendarId: string,
    dayPattern: 'weekday' | 'holiday' | 'other',
    startDate: string,
    calendarName = '平日',
): RegularTimetableDto {
    return {
        calendarId,
        calendarName,
        dayPattern,
        startDate,
    } as RegularTimetableDto;
}

const CALENDARS = [
    calendar('c0', 'weekday', '2026-03-14'),
    calendar('c1', 'weekday', '2027-03-13'),
    calendar('h1', 'holiday', '2027-03-13', '土休日'),
    calendar('o1', 'other', '2027-03-13', '臨時'),
];

function summary(
    tripId: string,
    tripBlockId: string,
    time: string,
): TripSummaryDto {
    return {
        tripId,
        tripNumber: tripId,
        tripBlockId,
        firstDays: 1,
        firstTime: time,
    } as TripSummaryDto;
}

function pair(
    previous: TripSummaryDto,
    current: TripSummaryDto | null = null,
    dismissed = false,
): RevisionTripPair {
    return {
        previous,
        current,
        isSame: current === null ? null : true,
        dismissed,
    };
}

function group(
    tripBlockId: string,
    status: RevisionGroupStatus,
    trips: RevisionTripPair[],
): RevisionGroupDto {
    return { tripBlockId, status, trips };
}

const ADDED = summary('t-z', 'cur-z', '09:00:00');

/** 並びは gA(6:00) gB(6:30) gC(7:00) gD(8:00) added-t-z(9:00)。既定の絞り込みで見えるのは gA gB gC */
function comparison(
    overrides: Partial<Record<string, RevisionGroupDto>> = {},
): RevisionComparisonDto {
    const base: Record<string, RevisionGroupDto> = {
        gA: group('gA', 'remaining', [pair(summary('t-gA', 'gA', '06:00:00'))]),
        gB: group('gB', 'remaining', [pair(summary('t-gB', 'gB', '06:30:00'))]),
        gC: group('gC', 'partial', [
            pair(
                summary('t-gC1', 'gC', '07:00:00'),
                summary('n-gC1', 'cur-1', '07:00:00'),
            ),
            pair(summary('t-gC2', 'gC', '07:10:00')),
            pair(
                summary('t-gC3', 'gC', '07:20:00'),
                summary('n-gC3', 'cur-1', '07:20:00'),
            ),
        ]),
        gD: group('gD', 'dismissed', [
            pair(summary('t-gD', 'gD', '08:00:00'), null, true),
        ]),
    };
    const merged = { ...base, ...overrides };
    return {
        calendarId: 'c1',
        previousCalendar: { calendarId: 'c0', startDate: '2026-03-14' },
        groups: ['gA', 'gB', 'gC', 'gD']
            .map((id) => merged[id])
            .filter((g): g is RevisionGroupDto => g !== undefined),
        addedTrips: [ADDED],
    };
}

const BEFORE = comparison();

function entered(id: string, time: string): RevisionGroupDto {
    return group(id, 'same', [
        pair(
            summary(`t-${id}`, id, time),
            summary(`n-${id}`, `cur-${id}`, time),
        ),
    ]);
}

function block(id: string): TripBlockWithTripsDto {
    return { tripBlockId: id, trips: [] };
}

function operation(
    operationId: string,
    operationNumber: string,
    calendarId: string,
): { operationId: string; operationNumber: string; calendarId: string } {
    return { operationId, operationNumber, calendarId };
}

describe('AdminRevisionComparisonService', () => {
    let service: AdminRevisionComparisonService;
    let store: InstanceType<typeof AdminRevisionComparisonStore>;

    const tripBlockService = {
        findRevisionComparison: jest.fn(),
        findOneByIdFresh: jest.fn(),
        copyToRevision: jest.fn(),
    };
    const calendarService = {
        findManyRegular: jest.fn(),
        updateDismissedTrips: jest.fn(),
    };
    const operationService = {
        findManyByCalendarId: jest.fn(),
        findManyByCalendarIdFresh: jest.fn(),
    };

    function row(key: string): RevisionRow {
        const found = store.rows().find((r) => r.key === key);
        if (!found) throw new Error(`row ${key} not found`);
        return found;
    }

    /** 条件を置いて fetch し、行を開く */
    function load(openKey?: string): void {
        store.setCondition({ calendarId: 'c1', tripDirection: 0 });
        service.fetch('c1', 0).subscribe();
        if (openKey) service.open(openKey).subscribe();
        tripBlockService.findRevisionComparison.mockClear();
        tripBlockService.findOneByIdFresh.mockClear();
        calendarService.findManyRegular.mockClear();
        operationService.findManyByCalendarId.mockClear();
        operationService.findManyByCalendarIdFresh.mockClear();
    }

    beforeEach(() => {
        jest.resetAllMocks();
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        tripBlockService.findRevisionComparison.mockReturnValue(of(BEFORE));
        tripBlockService.findOneByIdFresh.mockImplementation((id: string) =>
            of(block(id)),
        );
        tripBlockService.copyToRevision.mockReturnValue(of(undefined));
        calendarService.findManyRegular.mockReturnValue(of(CALENDARS));
        calendarService.updateDismissedTrips.mockReturnValue(of(undefined));
        const operationsOf = (calendarId: string) =>
            of(
                calendarId === 'c1'
                    ? [
                          operation('op-b', '12K', 'c1'),
                          operation('op-a', '11K', 'c1'),
                      ]
                    : calendarId === 'c0'
                      ? [operation('old-1', '11K', 'c0')]
                      : [],
            );
        operationService.findManyByCalendarId.mockImplementation(
            ({ calendarId }: { calendarId: string }) =>
                operationsOf(calendarId),
        );
        operationService.findManyByCalendarIdFresh.mockImplementation(
            (calendarId: string) => operationsOf(calendarId),
        );
        TestBed.configureTestingModule({
            providers: [
                AdminRevisionComparisonService,
                { provide: TripBlockService, useValue: tripBlockService },
                { provide: CalendarService, useValue: calendarService },
                { provide: OperationService, useValue: operationService },
            ],
        });
        service = TestBed.inject(AdminRevisionComparisonService);
        store = TestBed.inject(AdminRevisionComparisonStore);
    });

    describe('fetch', () => {
        it('照合・運用・ダイヤの一覧をストアに置いて loaded を返す', () => {
            store.setCondition({ calendarId: 'c1', tripDirection: 1 });
            let result: FetchResult | undefined;
            service.fetch('c1', 1).subscribe((r) => (result = r));

            expect(result).toBe('loaded');
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledWith({ calendarId: 'c1', tripDirection: 1 });
            expect(store.comparison()).toEqual(BEFORE);
            // 平日・土休日だけ、始まりの日の新しい順（同じ日は一覧の順）
            expect(store.calendars().map((c) => c.calendarId)).toEqual([
                'c1',
                'h1',
                'c0',
            ]);
            expect(store.operations().map((o) => o.operationNumber)).toEqual([
                '11K',
                '12K',
            ]);
            expect(store.previousOperationNumbers()).toEqual({
                'old-1': '11K',
            });
            expect(store.isLoading()).toBe(false);
        });

        it('照合の previousCalendar があれば、そのダイヤの運用も取る。null なら新しいダイヤの運用だけ', () => {
            service.fetch('c1', 0).subscribe();
            // 新しいダイヤの運用は、1 時間残るキャッシュを通さずに取る
            expect(
                operationService.findManyByCalendarIdFresh,
            ).toHaveBeenCalledWith('c1');
            expect(
                operationService.findManyByCalendarId,
            ).not.toHaveBeenCalledWith(
                expect.objectContaining({ calendarId: 'c1' }),
            );
            expect(operationService.findManyByCalendarId).toHaveBeenCalledWith({
                calendarId: 'c0',
                forceReload: true,
            });

            operationService.findManyByCalendarId.mockClear();
            operationService.findManyByCalendarIdFresh.mockClear();
            tripBlockService.findRevisionComparison.mockReturnValue(
                of({ ...BEFORE, previousCalendar: null }),
            );
            service.fetch('c1', 0).subscribe();
            expect(
                operationService.findManyByCalendarId,
            ).not.toHaveBeenCalled();
            expect(
                operationService.findManyByCalendarIdFresh,
            ).toHaveBeenCalledTimes(1);
            expect(
                operationService.findManyByCalendarIdFresh,
            ).toHaveBeenCalledWith('c1');
            expect(store.previousOperationNumbers()).toEqual({});
        });

        it('前の運用は、名前で選んだダイヤでなく、API が返した previousCalendar から取る。照合が届いてから取る', () => {
            // 名前（平日）が同じ前のダイヤは c0b だが、API は c0 を選んだ
            calendarService.findManyRegular.mockReturnValue(
                of([
                    calendar('c1', 'weekday', '2027-03-13'),
                    calendar('c0', 'weekday', '2026-03-14', '別の名前'),
                    calendar('c0b', 'weekday', '2025-03-15'),
                ]),
            );
            const arriving = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(arriving);
            service.fetch('c1', 0).subscribe();

            // 照合を待つ間に、新しいダイヤの運用は取る。前の運用はまだ
            expect(
                operationService.findManyByCalendarIdFresh,
            ).toHaveBeenCalledWith('c1');
            expect(
                operationService.findManyByCalendarId,
            ).not.toHaveBeenCalled();

            arriving.next(BEFORE);
            arriving.complete();
            expect(operationService.findManyByCalendarId).toHaveBeenCalledTimes(
                1,
            );
            expect(operationService.findManyByCalendarId).toHaveBeenCalledWith({
                calendarId: 'c0',
                forceReload: true,
            });
            expect(store.previousOperationNumbers()).toEqual({
                'old-1': '11K',
            });
        });

        it('前の運用だけが取れなくても、照合は loaded で、新しい運用は残る', () => {
            operationService.findManyByCalendarId.mockReturnValue(
                throwError(() => new Error('ops')),
            );
            operationService.findManyByCalendarIdFresh.mockReturnValue(
                of([operation('op-a', '11K', 'c1')]),
            );
            let result: FetchResult | undefined;
            service.fetch('c1', 0).subscribe((r) => (result = r));
            expect(result).toBe('loaded');
            expect(store.comparison()).toEqual(BEFORE);
            expect(store.operations().map((o) => o.operationId)).toEqual([
                'op-a',
            ]);
            expect(store.previousOperationNumbers()).toEqual({});
        });

        it('一覧に無い id は notFound で、照合を呼ばない', () => {
            let result: FetchResult | undefined;
            service.fetch('nope', 0).subscribe((r) => (result = r));
            expect(result).toBe('notFound');
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
            expect(store.isLoading()).toBe(false);
        });

        it("dayPattern が 'other' のダイヤは notFound で、照合を呼ばない", () => {
            let result: FetchResult | undefined;
            service.fetch('o1', 0).subscribe((r) => (result = r));
            expect(result).toBe('notFound');
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
        });

        it('運用の取得だけが失敗したら、照合は loaded で、運用は空', () => {
            operationService.findManyByCalendarIdFresh.mockReturnValue(
                throwError(() => new Error('ops')),
            );
            operationService.findManyByCalendarId.mockReturnValue(
                throwError(() => new Error('ops')),
            );
            let result: FetchResult | undefined;
            service.fetch('c1', 0).subscribe((r) => (result = r));
            expect(result).toBe('loaded');
            expect(store.comparison()).toEqual(BEFORE);
            expect(store.operations()).toEqual([]);
            expect(store.previousOperationNumbers()).toEqual({});
        });

        it('照合の取得が失敗したら failed で、ストアの照合は変えない', () => {
            load();
            tripBlockService.findRevisionComparison.mockReturnValue(
                throwError(() => new Error('boom')),
            );
            let result: FetchResult | undefined;
            service.fetch('c1', 0).subscribe((r) => (result = r));
            expect(result).toBe('failed');
            expect(store.comparison()).toEqual(BEFORE);
            expect(store.isLoading()).toBe(false);
        });

        it('照合が出ている間に fetch が失敗したら、失敗を返し、一覧が古いかもしれないので stale にする', () => {
            load();
            tripBlockService.findRevisionComparison.mockReturnValue(
                throwError(() => new Error('boom')),
            );
            let result: FetchResult | undefined;
            service.fetch('c1', 0).subscribe((r) => (result = r));
            expect(result).toBe('failed');
            expect(store.stale()).toBe(true);
            expect(store.comparison()).toEqual(BEFORE);
        });

        it('照合がまだ出ていない fetch の失敗では、stale にしない', () => {
            tripBlockService.findRevisionComparison.mockReturnValue(
                throwError(() => new Error('boom')),
            );
            service.fetch('c1', 0).subscribe();
            expect(store.stale()).toBe(false);
        });

        it('fetch が失敗しても、もっと新しい照合の取得（取り直し）が始まっていれば、stale にしない', () => {
            load('gA');
            const failing = new Subject<RevisionComparisonDto>();
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(failing)
                .mockReturnValueOnce(refetch);
            let result: FetchResult | undefined;
            service.fetch('c1', 0).subscribe((r) => (result = r));
            service.copyAsSame(row('gA'), new Map()).subscribe();
            failing.error(new Error('boom'));
            expect(result).toBe('failed');
            expect(store.stale()).toBe(false);
        });

        it('古い応答は stale で、ストアを変えない', () => {
            const slow = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(slow)
                .mockReturnValueOnce(of(BEFORE));
            const results: FetchResult[] = [];
            service.fetch('c1', 0).subscribe((r) => results.push(r));
            service.fetch('c1', 0).subscribe((r) => results.push(r));
            slow.next(comparison({ gA: entered('gA', '06:00:00') }));
            slow.complete();
            expect(results).toEqual(['loaded', 'stale']);
            expect(store.comparison()).toEqual(BEFORE);
            expect(store.isLoading()).toBe(false);
        });

        it('取っている間にダイヤや向きが変わったら stale で、ストアを変えない', () => {
            const slow = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(slow);
            store.setCondition({ calendarId: 'c1', tripDirection: 0 });
            let result: FetchResult | undefined;
            service.fetch('c1', 0).subscribe((r) => (result = r));
            store.setCondition({ calendarId: 'c1', tripDirection: 1 });
            slow.next(BEFORE);
            slow.complete();
            expect(result).toBe('stale');
            expect(store.comparison()).toBeNull();
        });

        it('取り直しの失敗で立てた stale は、次の fetch が成功すると false に戻る', () => {
            load();
            store.setStale(true);
            service.fetch('c1', 0).subscribe();
            expect(store.stale()).toBe(false);
        });

        it('開いている行が無くなっていたら閉じる', () => {
            load('gD');
            tripBlockService.findRevisionComparison.mockReturnValue(
                of({ ...BEFORE, groups: BEFORE.groups.slice(0, 3) }),
            );
            service.fetch('c1', 0).subscribe();
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
        });

        it('開いている行の相手のグループが変わっていたら、時刻を取り直し、届くまで書き込めない', () => {
            load('gC');
            expect(tripBlockService.findOneByIdFresh).not.toHaveBeenCalled();
            const reloaded = new Subject<TripBlockWithTripsDto | null>();
            tripBlockService.findOneByIdFresh.mockReturnValue(reloaded);
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(
                    comparison({
                        gC: group('gC', 'partial', [
                            pair(
                                summary('t-gC1', 'gC', '07:00:00'),
                                summary('n-gC1', 'cur-2', '07:00:00'),
                            ),
                            pair(summary('t-gC2', 'gC', '07:10:00')),
                        ]),
                    }),
                ),
            );
            service.fetch('c1', 0).subscribe();

            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'gC',
            );
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'cur-2',
            );
            expect(store.openKey()).toBe('gC');
            expect(store.detail()).toBeNull();
            let error: unknown;
            service
                .copyAsSame(row('gC'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);
            expect(tripBlockService.copyToRevision).not.toHaveBeenCalled();
        });

        it('相手のグループが同じなら、時刻を取り直さない', () => {
            load('gC');
            service.fetch('c1', 0).subscribe();
            expect(tripBlockService.findOneByIdFresh).not.toHaveBeenCalled();
            expect(store.detail()?.key).toBe('gC');
        });
    });

    describe('open', () => {
        it('前のグループと、相手の列車のグループ（重なりを除く）を取って detail に置く', () => {
            load();
            let result: FetchResult | undefined;
            service.open('gC').subscribe((r) => (result = r));
            expect(result).toBe('loaded');
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledTimes(2);
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'gC',
            );
            // cur-1 は 2 本の相手の列車に重なるが、1 回だけ取る
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'cur-1',
            );
            expect(store.openKey()).toBe('gC');
            expect(store.detail()).toEqual({
                key: 'gC',
                previous: block('gC'),
                current: [block('cur-1')],
            });
            expect(store.detailError()).toBe(false);
        });

        it('待っている間も openKey は置かれ、detail は空', () => {
            load();
            tripBlockService.findOneByIdFresh.mockReturnValue(
                new Subject<TripBlockWithTripsDto | null>(),
            );
            service.open('gA').subscribe();
            expect(store.openKey()).toBe('gA');
            expect(store.detail()).toBeNull();
        });

        it('added の行は新しいグループだけを取る', () => {
            load();
            let result: FetchResult | undefined;
            service.open('added-t-z').subscribe((r) => (result = r));
            expect(result).toBe('loaded');
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledTimes(1);
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'cur-z',
            );
            expect(store.detail()).toEqual({
                key: 'added-t-z',
                previous: null,
                current: [block('cur-z')],
            });
            expect(store.detailError()).toBe(false);
        });

        it('待つ間に別の行を開いたら、前の応答を捨てる', () => {
            load();
            const slow = new Subject<TripBlockWithTripsDto | null>();
            tripBlockService.findOneByIdFresh
                .mockReturnValueOnce(slow)
                .mockImplementation((id: string) => of(block(id)));
            const results: FetchResult[] = [];
            service.open('gA').subscribe((r) => results.push(r));
            service.open('gB').subscribe((r) => results.push(r));
            slow.next(block('gA'));
            slow.complete();
            expect(results).toEqual(['loaded', 'stale']);
            expect(store.openKey()).toBe('gB');
            expect(store.detail()?.key).toBe('gB');
        });

        it('前のグループが null なら detailError', () => {
            load();
            tripBlockService.findOneByIdFresh.mockImplementation((id: string) =>
                of(id === 'gA' ? null : block(id)),
            );
            let result: FetchResult | undefined;
            service.open('gA').subscribe((r) => (result = r));
            expect(result).toBe('notFound');
            expect(store.detailError()).toBe(true);
            expect(store.detail()?.previous).toBeNull();
        });

        it('相手の列車のグループが null なら detailError で、同じは押せない', () => {
            load();
            tripBlockService.findOneByIdFresh.mockImplementation((id: string) =>
                of(id === 'cur-1' ? null : block(id)),
            );
            let result: FetchResult | undefined;
            service.open('gC').subscribe((r) => (result = r));
            expect(result).toBe('notFound');
            expect(store.detailError()).toBe(true);
            expect(store.detail()?.previous).toEqual(block('gC'));
            let error: unknown;
            service
                .copyAsSame(row('gC'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);
            expect(tripBlockService.copyToRevision).not.toHaveBeenCalled();
        });

        it('取得が失敗したら failed で detailError。detail は空', () => {
            load();
            tripBlockService.findOneByIdFresh.mockReturnValue(
                throwError(() => new Error('boom')),
            );
            let result: FetchResult | undefined;
            service.open('gA').subscribe((r) => (result = r));
            expect(result).toBe('failed');
            expect(store.openKey()).toBe('gA');
            expect(store.detail()).toBeNull();
            expect(store.detailError()).toBe(true);
        });

        it('一覧に無い key は notFound で、何も変えない', () => {
            load('gA');
            let result: FetchResult | undefined;
            service.open('nope').subscribe((r) => (result = r));
            expect(result).toBe('notFound');
            expect(store.openKey()).toBe('gA');
            expect(store.detail()?.key).toBe('gA');
        });

        it('取っている間にダイヤや向きが変わったら stale で、新しい条件の行は開かない', () => {
            load();
            const slow = new Subject<TripBlockWithTripsDto | null>();
            tripBlockService.findOneByIdFresh.mockReturnValue(slow);
            let result: FetchResult | undefined;
            service.open('gA').subscribe((r) => (result = r));
            store.setCondition({ calendarId: 'c2', tripDirection: 0 });
            slow.next(block('gA'));
            slow.complete();
            expect(result).toBe('stale');
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
            expect(store.detailError()).toBe(false);
        });

        it('close は行を閉じ、取っている最中の応答を捨てる', () => {
            load();
            const slow = new Subject<TripBlockWithTripsDto | null>();
            tripBlockService.findOneByIdFresh.mockReturnValue(slow);
            let result: FetchResult | undefined;
            service.open('gA').subscribe((r) => (result = r));
            service.close();
            slow.next(block('gA'));
            slow.complete();
            expect(result).toBe('stale');
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
        });
    });

    describe('copyAsSame', () => {
        const AFTER = comparison({ gA: entered('gA', '06:00:00') });

        it('未入力の列車だけを送り、選んでいない運用は null にする', () => {
            load('gC');
            service
                .copyAsSame(row('gC'), new Map([['t-gC2', 'op-a']]))
                .subscribe();
            expect(tripBlockService.copyToRevision).toHaveBeenCalledWith('gC', {
                calendarId: 'c1',
                trips: [{ tripId: 't-gC2', operationId: 'op-a' }],
            });

            load('gA');
            tripBlockService.copyToRevision.mockClear();
            service.copyAsSame(row('gA'), new Map()).subscribe();
            expect(tripBlockService.copyToRevision).toHaveBeenCalledWith('gA', {
                calendarId: 'c1',
                trips: [{ tripId: 't-gA', operationId: null }],
            });
        });

        it('書き込みの間は saving が true で、応答が届けば false に戻る', () => {
            load('gA');
            const request = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(request);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            expect(store.saving()).toBe(true);
            request.next();
            request.complete();
            expect(store.saving()).toBe(false);
        });

        it('応答の直後に次の「未入力」を開き、取り直しは照合だけを取り、終わってから返す', () => {
            load('gA');
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            const emitted: unknown[] = [];
            let completed = false;
            service.copyAsSame(row('gA'), new Map()).subscribe({
                next: (v) => emitted.push(v),
                complete: () => (completed = true),
            });

            // 取り直しの応答を待つ間
            expect(store.saving()).toBe(false);
            expect(store.openKey()).toBe('gB');
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'gB',
            );
            expect(store.detail()?.key).toBe('gB');
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledWith({ calendarId: 'c1', tripDirection: 0 });
            expect(calendarService.findManyRegular).not.toHaveBeenCalled();
            expect(
                operationService.findManyByCalendarIdFresh,
            ).not.toHaveBeenCalled();
            expect(completed).toBe(false);
            expect(store.comparison()).toEqual(BEFORE);

            refetch.next(AFTER);
            refetch.complete();
            expect(store.comparison()).toEqual(AFTER);
            expect(emitted).toEqual([undefined]);
            expect(completed).toBe(true);
        });

        it('次の「未入力」が無ければ、行を閉じる', () => {
            load('gB');
            service.copyAsSame(row('gB'), new Map()).subscribe();
            // gB の後ろに残りは無い（gC は一部）
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
        });

        it('時刻が出ていない・前のグループが無い・取得に失敗したときは、API を呼ばずにエラー', () => {
            const prepares: Array<() => void> = [
                // detail が無い
                () => store.closeOpen(),
                // 別の行の detail
                () => {
                    service.open('gB').subscribe();
                },
                // previous が null
                () => {
                    tripBlockService.findOneByIdFresh.mockImplementation(
                        (id: string) => of(id === 'gA' ? null : block(id)),
                    );
                    service.open('gA').subscribe();
                },
                // 取得の失敗
                () => {
                    tripBlockService.findOneByIdFresh.mockReturnValue(
                        throwError(() => new Error('x')),
                    );
                    service.open('gA').subscribe();
                },
            ];
            for (const prepare of prepares) {
                load('gA');
                const target = row('gA');
                prepare();
                let error: unknown;
                service
                    .copyAsSame(target, new Map())
                    .subscribe({ error: (e: unknown) => (error = e) });
                expect(error).toBeInstanceOf(Error);
                expect(tripBlockService.copyToRevision).not.toHaveBeenCalled();
                expect(
                    tripBlockService.findRevisionComparison,
                ).not.toHaveBeenCalled();
            }
        });

        it('previous があっても detailError が立っていれば、エラー', () => {
            load('gA');
            store.setDetail(
                { key: 'gA', previous: block('gA'), current: [] },
                true,
            );
            let error: unknown;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);
            expect(tripBlockService.copyToRevision).not.toHaveBeenCalled();
        });

        it('added の行・未入力の列車が無い行は、エラー', () => {
            load('added-t-z');
            let error: unknown;
            service
                .copyAsSame(row('added-t-z'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);

            load('gD');
            error = undefined;
            service
                .copyAsSame(row('gD'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);
            expect(tripBlockService.copyToRevision).not.toHaveBeenCalled();
        });

        it('書き込み中・取り直しに失敗した後は、API を呼ばずにエラー', () => {
            load('gA');
            store.setSaving(true);
            let error: unknown;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);

            store.setSaving(false);
            store.setStale(true);
            error = undefined;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);
            expect(tripBlockService.copyToRevision).not.toHaveBeenCalled();
        });

        it('取り直しが 2 つ重なり、先の応答が後に届いても、後の一覧が残る', () => {
            load('gA');
            const first = new Subject<RevisionComparisonDto>();
            const second = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(first)
                .mockReturnValueOnce(second);
            const afterFirst = comparison({ gA: entered('gA', '06:00:00') });
            const afterSecond = comparison({
                gA: entered('gA', '06:00:00'),
                gB: entered('gB', '06:30:00'),
            });

            service.copyAsSame(row('gA'), new Map()).subscribe();
            // 取り直しの応答を待つ間に、次の行（gB）に進んで書き込む
            expect(store.openKey()).toBe('gB');
            expect(store.saving()).toBe(false);
            let secondDone = false;
            service
                .copyAsSame(row('gB'), new Map())
                .subscribe({ complete: () => (secondDone = true) });
            expect(tripBlockService.copyToRevision).toHaveBeenCalledTimes(2);

            second.next(afterSecond);
            second.complete();
            first.next(afterFirst);
            first.complete();
            expect(secondDone).toBe(true);
            expect(store.comparison()).toEqual(afterSecond);
        });

        it('先の取り直しが後の取り直しの後に失敗しても、stale は立たない', () => {
            load('gA');
            const first = new Subject<RevisionComparisonDto>();
            const second = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(first)
                .mockReturnValueOnce(second);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            service.copyAsSame(row('gB'), new Map()).subscribe();
            const latest = comparison({ gA: entered('gA', '06:00:00') });
            second.next(latest);
            second.complete();
            first.error(new Error('late'));
            expect(store.stale()).toBe(false);
            expect(store.comparison()).toEqual(latest);
        });

        it('後の取り直しが失敗したら、先の取り直しが成功しても stale のまま', () => {
            load('gA');
            const first = new Subject<RevisionComparisonDto>();
            const second = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(first)
                .mockReturnValueOnce(second);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            service.copyAsSame(row('gB'), new Map()).subscribe();
            second.error(new Error('boom'));
            first.next(comparison({ gA: entered('gA', '06:00:00') }));
            first.complete();
            expect(store.stale()).toBe(true);
            expect(store.comparison()).toEqual(BEFORE);
        });

        it('書き込みは成功し、取り直しだけが失敗 → 成功として返し、stale: true。次の fetch が成功すると false', () => {
            load('gA');
            tripBlockService.findRevisionComparison.mockReturnValue(
                throwError(() => new Error('boom')),
            );
            let completed = false;
            let error: unknown;
            service.copyAsSame(row('gA'), new Map()).subscribe({
                complete: () => (completed = true),
                error: (e: unknown) => (error = e),
            });
            expect(completed).toBe(true);
            expect(error).toBeUndefined();
            expect(store.stale()).toBe(true);
            expect(store.writeLocked()).toBe(true);

            tripBlockService.findRevisionComparison.mockReturnValue(of(BEFORE));
            service.fetch('c1', 0).subscribe();
            expect(store.stale()).toBe(false);
        });

        it('後の取り直しが成功したら、先の取り直しの失敗で立てた stale は下がり、書き込めるようになる', () => {
            load('gA');
            const first = new Subject<RevisionComparisonDto>();
            const second = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(first)
                .mockReturnValueOnce(second);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            // 先の取り直しを待つ間に、次の行（gB）の書き込みが始まる
            const request = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(request);
            service.copyAsSame(row('gB'), new Map()).subscribe();
            // 後の書き込みの応答の前に、先の取り直しが（そのときの最新として）失敗する
            first.error(new Error('boom'));
            expect(store.stale()).toBe(true);

            request.next();
            request.complete();
            const latest = comparison({
                gA: entered('gA', '06:00:00'),
                gB: entered('gB', '06:30:00'),
            });
            second.next(latest);
            second.complete();

            expect(store.comparison()).toEqual(latest);
            expect(store.stale()).toBe(false);
            expect(store.writeLocked()).toBe(false);
        });

        it('copy の応答までに別の行を開いていたら、次の行を開かず、その行のままにする', () => {
            load('gA');
            const request = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(request);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            service.open('gC').subscribe();
            tripBlockService.findOneByIdFresh.mockClear();

            request.next();
            request.complete();
            expect(store.openKey()).toBe('gC');
            expect(store.detail()?.key).toBe('gC');
            expect(tripBlockService.findOneByIdFresh).not.toHaveBeenCalled();
        });

        it('呼び出し側が購読をやめても、応答のあとの次の行と取り直しは続く', () => {
            load('gA');
            const request = new Subject<void>();
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.copyToRevision.mockReturnValue(request);
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            const subscription = service
                .copyAsSame(row('gA'), new Map())
                .subscribe();
            subscription.unsubscribe();

            request.next();
            request.complete();
            expect(store.saving()).toBe(false);
            expect(store.openKey()).toBe('gB');
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);

            const after = comparison({ gA: entered('gA', '06:00:00') });
            refetch.next(after);
            refetch.complete();
            expect(store.comparison()).toEqual(after);
        });

        it('先の書き込みの購読をやめたあとで次の書き込みが始まっても、後の一覧が残る', () => {
            load('gA');
            const first = new Subject<RevisionComparisonDto>();
            const second = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(first)
                .mockReturnValueOnce(second);
            service.copyAsSame(row('gA'), new Map()).subscribe().unsubscribe();
            service.copyAsSame(row('gB'), new Map()).subscribe();
            const latest = comparison({
                gA: entered('gA', '06:00:00'),
                gB: entered('gB', '06:30:00'),
            });
            second.next(latest);
            second.complete();
            first.next(BEFORE);
            first.complete();
            expect(store.comparison()).toEqual(latest);
            expect(store.saving()).toBe(false);
        });

        it('待つ間にダイヤや向きが変わったら、新しい条件の openKey・照合には触れず、saving は終わる', () => {
            load('gA');
            const request = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(request);
            let completed = false;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ complete: () => (completed = true) });
            store.setCondition({ calendarId: 'c2', tripDirection: 0 });
            request.next();
            request.complete();

            expect(store.saving()).toBe(false);
            expect(completed).toBe(true);
            expect(store.openKey()).toBeNull();
            expect(store.detail()).toBeNull();
            expect(store.comparison()).toBeNull();
            expect(store.stale()).toBe(false);
            expect(tripBlockService.findOneByIdFresh).not.toHaveBeenCalled();
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
        });

        it('取り直しを待つ間に条件が変わったら、その結果で新しい条件の照合・stale を変えない', () => {
            load('gA');
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            store.setCondition({ calendarId: 'c2', tripDirection: 0 });
            refetch.next(BEFORE);
            refetch.complete();
            expect(store.comparison()).toBeNull();
            expect(store.openKey()).toBeNull();

            tripBlockService.findRevisionComparison.mockReturnValue(of(BEFORE));
            load('gA');
            const failing = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(failing);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            store.setCondition({ calendarId: 'c3', tripDirection: 0 });
            failing.error(new Error('boom'));
            expect(store.stale()).toBe(false);
        });

        it('取り直した後に相手のグループが変わった行を開いていたら、時刻を取り直す', () => {
            load('gA');
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            service.copyAsSame(row('gA'), new Map()).subscribe();
            tripBlockService.findOneByIdFresh.mockClear();

            // 開いている gB に、ほかの人が相手の列車を入れた
            refetch.next(
                comparison({
                    gA: entered('gA', '06:00:00'),
                    gB: group('gB', 'partial', [
                        pair(
                            summary('t-gB', 'gB', '06:30:00'),
                            summary('n-gB', 'cur-gB', '06:30:00'),
                        ),
                    ]),
                }),
            );
            refetch.complete();
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'gB',
            );
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'cur-gB',
            );
        });

        it('次の行の時刻を待つ間に相手が変わったと分かったら、その相手も含めて取り直す', () => {
            load('gA');
            const pendingDetail = new Subject<TripBlockWithTripsDto | null>();
            tripBlockService.findOneByIdFresh.mockReturnValueOnce(
                pendingDetail,
            );
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(
                    comparison({
                        gA: entered('gA', '06:00:00'),
                        gB: group('gB', 'partial', [
                            pair(
                                summary('t-gB', 'gB', '06:30:00'),
                                summary('n-gB', 'cur-gB', '06:30:00'),
                            ),
                        ]),
                    }),
                ),
            );
            service.copyAsSame(row('gA'), new Map()).subscribe();
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'cur-gB',
            );
            // 先に出した（相手を含まない）要求の応答は、後から届いても捨てる
            pendingDetail.next(block('gB'));
            pendingDetail.complete();
            expect(store.detail()?.current.map((g) => g.tripBlockId)).toEqual([
                'cur-gB',
            ]);
        });

        it('失敗した書き込みは、エラーをそのまま流し、行を開いたままにする。取り直しはしない', () => {
            load('gA');
            const failure = new FetchError(422, 'x');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => failure),
            );
            let error: unknown;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBe(failure);
            expect(store.saving()).toBe(false);
            expect(store.openKey()).toBe('gA');
            expect(store.detail()?.key).toBe('gA');
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
        });

        it('409 は、照合を取り直してからエラーをそのまま流す', () => {
            load('gA');
            const conflict = new FetchError(409, 'x');
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => conflict),
            );
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            let error: unknown;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });

            expect(store.saving()).toBe(false);
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);
            expect(error).toBeUndefined();
            expect(store.openKey()).toBe('gA');

            const after = comparison({ gA: entered('gA', '06:00:00') });
            refetch.next(after);
            refetch.complete();
            expect(error).toBe(conflict);
            expect(store.comparison()).toEqual(after);
        });

        it('409 でも、待つ間に条件が変わっていたら、照合は取り直さずエラーだけ流す', () => {
            load('gA');
            const conflict = new FetchError(409, 'x');
            const request = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(request);
            let error: unknown;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            store.setCondition({ calendarId: 'c2', tripDirection: 0 });
            request.error(conflict);
            expect(error).toBe(conflict);
            expect(store.saving()).toBe(false);
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
        });
    });

    describe('dismiss', () => {
        it('add に未入力の列車の id を送り（remove は空）、次の「未入力」を開き、照合を取り直す', () => {
            load('gA');
            let completed = false;
            service
                .dismiss(row('gA'))
                .subscribe({ complete: () => (completed = true) });
            expect(calendarService.updateDismissedTrips).toHaveBeenCalledWith(
                'c1',
                { add: ['t-gA'], remove: [] },
            );
            expect(store.openKey()).toBe('gB');
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);
            expect(completed).toBe(true);
        });

        it('応答までに別の行を開いていたら、次の行を開かず、その行のままにする', () => {
            load('gA');
            const request = new Subject<void>();
            calendarService.updateDismissedTrips.mockReturnValue(request);
            service.dismiss(row('gA')).subscribe();
            service.open('gC').subscribe();
            tripBlockService.findOneByIdFresh.mockClear();

            request.next();
            request.complete();
            expect(store.openKey()).toBe('gC');
            expect(tripBlockService.findOneByIdFresh).not.toHaveBeenCalled();
        });

        it('未入力の列車が無い行・added の行・書き込み中は、API を呼ばずにエラー', () => {
            load('gD');
            const errors: unknown[] = [];
            service
                .dismiss(row('gD'))
                .subscribe({ error: (e: unknown) => errors.push(e) });
            service
                .dismiss(row('added-t-z'))
                .subscribe({ error: (e: unknown) => errors.push(e) });
            store.setSaving(true);
            service
                .dismiss(row('gA'))
                .subscribe({ error: (e: unknown) => errors.push(e) });
            expect(errors).toHaveLength(3);
            expect(calendarService.updateDismissedTrips).not.toHaveBeenCalled();
        });

        it('失敗したらエラーをそのまま流し、行を開いたままにする', () => {
            load('gA');
            const failure = new FetchError(422, 'x');
            calendarService.updateDismissedTrips.mockReturnValue(
                throwError(() => failure),
            );
            let error: unknown;
            service
                .dismiss(row('gA'))
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBe(failure);
            expect(store.openKey()).toBe('gA');
        });
    });

    describe('応答が届かなかったかもしれない失敗（通信が切れた・5xx）', () => {
        let invalidate: jest.SpyInstance;
        beforeEach(() => {
            invalidate = jest.spyOn(
                TestBed.inject(QueryInvalidator),
                'invalidate',
            );
        });

        it.each([0, 500, 503])(
            'コピーが %i で失敗したら、照合を取り直し、時刻表のキャッシュも捨てる。まだ「未入力」なら失敗のまま流す',
            (statusCode) => {
                load('gA');
                const failure = new FetchError(statusCode, 'x');
                tripBlockService.copyToRevision.mockReturnValue(
                    throwError(() => failure),
                );
                let error: unknown;
                service
                    .copyAsSame(row('gA'), new Map())
                    .subscribe({ error: (e: unknown) => (error = e) });

                expect(
                    tripBlockService.findRevisionComparison,
                ).toHaveBeenCalledTimes(1);
                expect(invalidate).toHaveBeenCalledWith('timetable');
                expect(error).toBe(failure);
                expect(store.saving()).toBe(false);
                expect(store.openKey()).toBe('gA');
            },
        );

        it('取り直した行が入力済みになっていたら、成功として扱い、次の「未入力」を開く', () => {
            load('gA');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => new FetchError(0, 'x')),
            );
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(comparison({ gA: entered('gA', '06:00:00') })),
            );
            let error: unknown;
            let done = false;
            service.copyAsSame(row('gA'), new Map()).subscribe({
                complete: () => (done = true),
                error: (e: unknown) => (error = e),
            });

            expect(error).toBeUndefined();
            expect(done).toBe(true);
            expect(invalidate).toHaveBeenCalledWith('timetable');
            expect(store.rows().find((r) => r.key === 'gA')?.status).toBe(
                'same',
            );
            expect(store.openKey()).toBe('gB');
        });

        it('取り直す間は書き込みを止めたままにする', () => {
            load('gA');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => new FetchError(503, 'x')),
            );
            tripBlockService.findRevisionComparison.mockReturnValue(
                new Subject<RevisionComparisonDto>(),
            );
            service.copyAsSame(row('gA'), new Map()).subscribe({
                error: () => undefined,
            });
            expect(store.saving()).toBe(true);
        });

        it('取り直しも失敗したら、失敗のまま流し、一覧が古いと印を付ける', () => {
            load('gA');
            const failure = new FetchError(0, 'x');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => failure),
            );
            tripBlockService.findRevisionComparison.mockReturnValue(
                throwError(() => new FetchError(0, 'y')),
            );
            let error: unknown;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBe(failure);
            expect(store.stale()).toBe(true);
            expect(store.saving()).toBe(false);
        });

        it('対象外にするが 503 で、取り直した行の列車が対象外になっていたら成功として扱う', () => {
            load('gA');
            calendarService.updateDismissedTrips.mockReturnValue(
                throwError(() => new FetchError(503, 'x')),
            );
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(
                    comparison({
                        gA: group('gA', 'dismissed', [
                            pair(summary('t-gA', 'gA', '06:00:00'), null, true),
                        ]),
                    }),
                ),
            );
            let error: unknown;
            service
                .dismiss(row('gA'))
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeUndefined();
            expect(invalidate).toHaveBeenCalledWith('timetable');
        });

        it('残りに戻すが 0 で、取り直してもまだ対象外なら、失敗のまま流す', () => {
            load('gD');
            const failure = new FetchError(0, 'x');
            calendarService.updateDismissedTrips.mockReturnValue(
                throwError(() => failure),
            );
            let error: unknown;
            service
                .restore(row('gD'))
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBe(failure);
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);
        });

        it('待つ間にダイヤが変わっていても、時刻表のキャッシュは捨てる。照合は取り直さず、失敗を流す', () => {
            load('gA');
            const request = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(request);
            const failure = new FetchError(0, 'x');
            let error: unknown;
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: (e: unknown) => (error = e) });
            store.setCondition({ calendarId: 'c2', tripDirection: 0 });
            request.error(failure);

            expect(invalidate).toHaveBeenCalledWith('timetable');
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
            expect(error).toBe(failure);
            expect(store.saving()).toBe(false);
        });

        it('422 など、書かれていないと分かる失敗では取り直さない', () => {
            load('gA');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => new FetchError(422, 'x')),
            );
            service
                .copyAsSame(row('gA'), new Map())
                .subscribe({ error: () => undefined });
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
            expect(invalidate).not.toHaveBeenCalled();
        });
    });

    describe('restore', () => {
        it('remove に対象外の列車の id を送り（add は空）、行は開いたまま、照合を取り直す', () => {
            load('gD');
            service.restore(row('gD')).subscribe();
            expect(calendarService.updateDismissedTrips).toHaveBeenCalledWith(
                'c1',
                { add: [], remove: ['t-gD'] },
            );
            expect(store.openKey()).toBe('gD');
            expect(tripBlockService.findOneByIdFresh).not.toHaveBeenCalled();
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);
        });

        it('対象外の列車が無い行・added の行は、API を呼ばずにエラー', () => {
            load('gA');
            const errors: unknown[] = [];
            service
                .restore(row('gA'))
                .subscribe({ error: (e: unknown) => errors.push(e) });
            service
                .restore(row('added-t-z'))
                .subscribe({ error: (e: unknown) => errors.push(e) });
            expect(errors).toHaveLength(2);
            expect(calendarService.updateDismissedTrips).not.toHaveBeenCalled();
        });

        it('開いた行の時刻を取り直している間は、書き込めない', () => {
            load('gD');
            const reloaded = new Subject<TripBlockWithTripsDto | null>();
            tripBlockService.findOneByIdFresh.mockReturnValue(reloaded);
            service.open('gD').subscribe();
            let error: unknown;
            service
                .restore(row('gD'))
                .subscribe({ error: (e: unknown) => (error = e) });
            expect(error).toBeInstanceOf(Error);
            expect(calendarService.updateDismissedTrips).not.toHaveBeenCalled();
        });

        it('取り直しで相手のグループが変わったら、開いた行の時刻を取り直す', () => {
            load('gD');
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(
                    comparison({
                        gD: group('gD', 'remaining', [
                            pair(
                                summary('t-gD', 'gD', '08:00:00'),
                                summary('n-gD', 'cur-gD', '08:00:00'),
                            ),
                        ]),
                    }),
                ),
            );
            service.restore(row('gD')).subscribe();
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'cur-gD',
            );
        });
    });

    describe('列車を入れる画面へ進む前の確かめ', () => {
        function partialGC(unresolved: string[]): RevisionGroupDto {
            const ids = ['t-gC1', 't-gC2', 't-gC3'];
            return group(
                'gC',
                unresolved.length === 0 ? 'same' : 'partial',
                ids.map((id, i) =>
                    unresolved.includes(id)
                        ? pair(summary(id, 'gC', `07:${i}0:00`))
                        : pair(
                              summary(id, 'gC', `07:${i}0:00`),
                              summary(`n-${id}`, 'cur-1', `07:${i}0:00`),
                          ),
                ),
            );
        }

        it('直して入力: 照合を取り直し、まだ「未入力」なら go を流す。書き込みは止めておく', () => {
            load('gA');
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (result = r));

            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);
            expect(store.saving()).toBe(true);
            expect(result).toBeUndefined();

            refetch.next(BEFORE);
            refetch.complete();
            expect(result).toBe('go');
            expect(store.saving()).toBe(false);
            expect(store.comparison()).toEqual(BEFORE);
        });

        it('取り直す間に、もう一度押しても何もしない', () => {
            load('gA');
            tripBlockService.findRevisionComparison.mockReturnValue(
                new Subject<RevisionComparisonDto>(),
            );
            service.checkBeforeEntering(row('gA'), 'copy').subscribe();
            let second: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (second = r));

            expect(second).toBe('ignored');
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledTimes(1);
        });

        it('直して入力: 取り直した行が入力済みなら changed を流し、画面の行は取り直した一覧のものにする', () => {
            load('gA');
            const after = comparison({ gA: entered('gA', '06:00:00') });
            tripBlockService.findRevisionComparison.mockReturnValue(of(after));
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (result = r));

            expect(result).toBe('changed');
            expect(store.comparison()).toEqual(after);
            expect(store.openKey()).toBe('gA');
            expect(store.saving()).toBe(false);
        });

        it('直して入力: 取り直した行が無くなっていても changed', () => {
            load('gA');
            const after = comparison();
            after.groups = after.groups.filter((g) => g.tripBlockId !== 'gA');
            tripBlockService.findRevisionComparison.mockReturnValue(of(after));
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (result = r));
            expect(result).toBe('changed');
        });

        it('取り直しに失敗したら failed を流し、一覧は古いままだと印を付ける', () => {
            load('gA');
            tripBlockService.findRevisionComparison.mockReturnValue(
                throwError(() => new FetchError(500, 'x')),
            );
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (result = r));

            expect(result).toBe('failed');
            expect(store.stale()).toBe(true);
            expect(store.saving()).toBe(false);
        });

        it('一覧が古いと印が付いている間は、何もしない', () => {
            load('gA');
            store.setStale(true);
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (result = r));
            expect(result).toBe('ignored');
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
        });

        it('取り直す間にダイヤか向きが変わったら、結果は捨てて何も反映しない', () => {
            load('gA');
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (result = r));
            store.setCondition({ calendarId: 'c2', tripDirection: 0 });
            refetch.next(BEFORE);
            refetch.complete();

            expect(result).toBe('dropped');
            expect(store.comparison()).toBeNull();
            expect(store.saving()).toBe(false);
        });

        it('取り直す間に別の行を開いたら、go を流さない', () => {
            load('gA');
            const refetch = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValue(refetch);
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gA'), 'copy')
                .subscribe((r) => (result = r));
            service.open('gB').subscribe();
            refetch.next(BEFORE);
            refetch.complete();

            expect(result).toBe('dropped');
            expect(store.openKey()).toBe('gB');
        });

        it('列車を追加: 一部の行の、足りない列車が同じなら go', () => {
            load('gC');
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gC'), 'add')
                .subscribe((r) => (result = r));
            expect(result).toBe('go');
        });

        it('列車を追加: 足りない列車がほかの人に入れられていたら changed', () => {
            load('gC');
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(comparison({ gC: partialGC([]) })),
            );
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gC'), 'add')
                .subscribe((r) => (result = r));
            expect(result).toBe('changed');
        });

        it('列車を追加: まだ一部でも、足りない列車の組が変わっていたら changed', () => {
            load('gC');
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(comparison({ gC: partialGC(['t-gC1', 't-gC2']) })),
            );
            let result: string | undefined;
            service
                .checkBeforeEntering(row('gC'), 'add')
                .subscribe((r) => (result = r));
            expect(result).toBe('changed');
        });
    });

    it('購読するまで、書き込みを始めない', () => {
        load('gA');
        const result: Observable<void> = service.dismiss(row('gA'));
        expect(result).toBeDefined();
        expect(calendarService.updateDismissedTrips).not.toHaveBeenCalled();
        expect(store.saving()).toBe(false);
    });
});

describe('AdminRevisionComparisonService（HttpClient と FetchErrorInterceptor を通す）', () => {
    it('409 は FetchError で届き、照合を取り直してからそのエラーを流す', () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                provideHttpClientTesting(),
                // app.config.ts と同じく、FetchErrorInterceptor を登録する
                {
                    provide: HTTP_INTERCEPTORS,
                    useClass: FetchErrorInterceptor,
                    multi: true,
                },
                AdminRevisionComparisonService,
                {
                    provide: CalendarService,
                    useValue: { findManyRegular: jest.fn() },
                },
                {
                    provide: OperationService,
                    useValue: {
                        findManyByCalendarId: jest.fn(),
                        findManyByCalendarIdFresh: jest.fn(),
                    },
                },
            ],
        });
        const service = TestBed.inject(AdminRevisionComparisonService);
        const store = TestBed.inject(AdminRevisionComparisonStore);
        const controller = TestBed.inject(HttpTestingController);
        expect(TestBed.inject(HttpClient)).toBeDefined();
        store.setCondition({ calendarId: 'c1', tripDirection: 0 });
        store.setComparison(BEFORE);
        store.startOpen('gA', []);
        store.setDetail(
            { key: 'gA', previous: block('gA'), current: [] },
            false,
        );
        const gA = store.rows().find((r) => r.key === 'gA') as RevisionRow;
        let error: unknown;

        service
            .copyAsSame(gA, new Map())
            .subscribe({ error: (e: unknown) => (error = e) });
        controller
            .expectOne((r) => r.url.endsWith('/gA/copy-to-revision'))
            .flush(
                { message: 'ほかの利用者が入力しました', statusCode: 409 },
                { status: 409, statusText: 'Conflict' },
            );

        // 照合を取り直してから、エラーを流す
        expect(error).toBeUndefined();
        const refetch = controller.expectOne((r) =>
            r.url.endsWith('/revision-comparison'),
        );
        refetch.flush(comparison({ gA: entered('gA', '06:00:00') }));
        expect(error).toBeInstanceOf(FetchError);
        expect((error as FetchError).statusCode).toBe(409);
        expect(store.rows().find((r) => r.key === 'gA')?.status).toBe('same');
        expect(store.saving()).toBe(false);
    });
});
