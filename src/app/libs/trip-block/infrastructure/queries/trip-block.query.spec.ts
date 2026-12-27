import {
    provideHttpClient,
    withInterceptorsFromDi,
    withXhr,
} from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { environment } from 'src/environments/environment';
import { TripBlockQuery } from './trip-block.query';

const v3ApiUrl = environment.apiUrl + '/v3/trip-blocks';

function setup() {
    TestBed.configureTestingModule({
        providers: [
            provideHttpClient(withXhr(), withInterceptorsFromDi()),
            provideHttpClientTesting(),
        ],
    });
    const controller = TestBed.inject(HttpTestingController);
    return {
        query: TestBed.inject(TripBlockQuery),
        controller,
        invalidator: TestBed.inject(QueryInvalidator),
    };
}

describe('TripBlockQuery', () => {
    beforeEach(() => {
        localStorage.clear();
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-10-07T12:00:00+09:00'));
    });

    afterEach(() => {
        jest.useRealTimers();
        TestBed.resetTestingModule();
    });

    it('caches findManyByFilter by calendarId+tripDirection: calling twice fires only one HTTP request', () => {
        const { query, controller } = setup();

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        const req = controller.expectOne(
            (r) =>
                r.url === v3ApiUrl &&
                r.params.get('calendarId') === 'cal-1' &&
                r.params.get('tripDirection') === '0',
        );
        req.flush([{ tripBlockId: 't1', trips: [] }]);

        // 2回目の呼び出し（キャッシュヒットのはず）
        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();

        controller.verify(); // 追加リクエストが無いことを確認
    });

    it('does not share cache across different tripDirection values', () => {
        const { query, controller } = setup();

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 1 })
            .subscribe();

        const reqs = controller.match(() => true);
        expect(reqs.length).toBe(2);
        reqs.forEach((r) => r.flush([]));
        controller.verify();
    });

    it('forceReload bypasses the cache and issues a new request', () => {
        const { query, controller } = setup();

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        controller.expectOne((r) => r.url === v3ApiUrl).flush([]);

        query
            .findManyByFilter({
                calendarId: 'cal-1',
                tripDirection: 0,
                forceReload: true,
            })
            .subscribe();
        controller.expectOne((r) => r.url === v3ApiUrl).flush([]);

        controller.verify();
    });

    it('findManyByCalendarId forkJoins tripDirection 0/1 in parallel and caches the combined result: second call fires no new request', () => {
        const { query, controller } = setup();

        let result: Record<number, unknown> | undefined;
        query
            .findManyByCalendarId({ calendarId: 'cal-1' })
            .subscribe((r) => (result = r));

        const upReq = controller.expectOne(
            (r) => r.url === v3ApiUrl && r.params.get('tripDirection') === '0',
        );
        const downReq = controller.expectOne(
            (r) => r.url === v3ApiUrl && r.params.get('tripDirection') === '1',
        );
        upReq.flush([{ tripBlockId: 'up-1', trips: [] }]);
        downReq.flush([{ tripBlockId: 'down-1', trips: [] }]);

        expect(result).toBeDefined();
        expect(Array.isArray(result?.[0])).toBe(true);
        expect(Array.isArray(result?.[1])).toBe(true);

        // 2回目の呼び出し（上下とも既にキャッシュ済みのはず）
        query.findManyByCalendarId({ calendarId: 'cal-1' }).subscribe();

        controller.verify(); // 追加のHTTPリクエストが無いことを確認（キャッシュヒット）
    });

    it("'timetable' を受けたら、findManyByFilter と findOneById を取り直す", () => {
        const { query, controller, invalidator } = setup();

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        query.findOneById({ id: 'b1' }).subscribe();
        controller
            .match(() => true)
            .forEach((r) =>
                r.flush(r.request.url.endsWith('/b1') ? { trips: [] } : []),
            );

        invalidator.invalidate('timetable');

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        query.findOneById({ id: 'b1' }).subscribe();
        const again = controller.match(() => true);
        expect(again).toHaveLength(2);
        again.forEach((r) =>
            r.flush(r.request.url.endsWith('/b1') ? { trips: [] } : []),
        );
        controller.verify();
    });

    it("'sighting' では捨てない", () => {
        const { query, controller, invalidator } = setup();

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        controller.expectOne((r) => r.url === v3ApiUrl).flush([]);

        invalidator.invalidate('sighting');
        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();

        controller.verify();
    });

    it('書き込みが無ければ cache は default', () => {
        const { query, controller } = setup();

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        const req = controller.expectOne((r) => r.url === v3ApiUrl);

        expect(req.request.cache).toBe('default');
        req.flush([]);
    });

    it("'timetable' の後の findManyByCalendarId は、上下 2 本とも reload で取り直す", () => {
        const { query, controller, invalidator } = setup();
        query.findManyByCalendarId({ calendarId: 'cal-1' }).subscribe();
        controller.match(() => true).forEach((r) => r.flush([]));

        invalidator.invalidate('timetable');
        query.findManyByCalendarId({ calendarId: 'cal-1' }).subscribe();

        const reqs = controller.match((r) => r.url === v3ApiUrl);
        expect(reqs.map((r) => r.request.cache)).toEqual(['reload', 'reload']);
        reqs.forEach((r) => r.flush([]));
        controller.verify();
    });

    it('書き込みから 1 時間を過ぎたら、取り直しても cache は default に戻る', () => {
        const { query, controller, invalidator } = setup();

        invalidator.invalidate('timetable');
        jest.advanceTimersByTime(60 * 60 * 1000);
        query.findOneById({ id: 'b1' }).subscribe();
        const req = controller.expectOne(`${v3ApiUrl}/b1`);

        expect(req.request.cache).toBe('default');
        req.flush({ trips: [] });
    });

    it('fields を指定すると fields[資源]=項目,項目 をクエリに載せ、キャッシュも fields ごとに分ける', () => {
        const { query, controller } = setup();
        const fields = {
            trip: ['tripNumber', 'tripDirection'],
            time: ['stationId', 'arrivalTime'],
        };

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0, fields })
            .subscribe();
        const req = controller.expectOne(
            (r) =>
                r.url === v3ApiUrl &&
                r.params.get('fields[trip]') === 'tripNumber,tripDirection' &&
                r.params.get('fields[time]') === 'stationId,arrivalTime',
        );
        req.flush([{ id: 'b1', trips: [] }]);

        // fields の無い呼び出しは別のキャッシュ（全項目を取り直す）
        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        const plain = controller.expectOne(
            (r) => r.url === v3ApiUrl && !r.params.has('fields[trip]'),
        );
        plain.flush([]);

        controller.verify();
    });

    it('findManyByCalendarId も fields を上下の取得に渡す', () => {
        const { query, controller } = setup();

        query
            .findManyByCalendarId({
                calendarId: 'cal-1',
                fields: { trip: ['tripNumber'] },
            })
            .subscribe();

        const reqs = controller.match(
            (r) =>
                r.url === v3ApiUrl &&
                r.params.get('fields[trip]') === 'tripNumber',
        );
        expect(
            reqs.map((r) => r.request.params.get('tripDirection')).sort(),
        ).toEqual(['0', '1']);
        reqs.forEach((r) => r.flush([]));
        controller.verify();
    });

    it('includeSpecials を指定したときだけクエリに載せ、キャッシュも分ける', () => {
        const { query, controller } = setup();

        query
            .findManyByFilter({ calendarId: 'cal-1', tripDirection: 0 })
            .subscribe();
        query
            .findManyByFilter({
                calendarId: 'cal-1',
                tripDirection: 0,
                includeSpecials: true,
            })
            .subscribe();

        const reqs = controller.match(() => true);
        expect(reqs.length).toBe(2);
        expect(reqs[0].request.params.has('includeSpecials')).toBe(false);
        expect(reqs[1].request.params.get('includeSpecials')).toBe('true');
        reqs.forEach((r) => r.flush([]));
        controller.verify();
    });

    it('findManyByCalendarId も includeSpecials を上下の取得に渡す', () => {
        const { query, controller } = setup();

        query
            .findManyByCalendarId({
                calendarId: 'cal-1',
                includeSpecials: true,
            })
            .subscribe();

        const reqs = controller.match(() => true);
        expect(reqs.length).toBe(2);
        reqs.forEach((r) => {
            expect(r.request.params.get('includeSpecials')).toBe('true');
            r.flush([]);
        });
        controller.verify();
    });

    it('findOneById の応答の本文が null のときは、builder に通さず null を返す', () => {
        const { query, controller } = setup();
        let result: unknown = undefined;

        query.findOneById({ id: 'b1' }).subscribe((v) => (result = v));
        controller.expectOne(`${v3ApiUrl}/b1`).flush(null);

        expect(result).toBeNull();
    });

    describe('findManyByCalendarIds', () => {
        const isCalendarIdsReq =
            (direction: string, ids = 'a,b') =>
            (r: {
                url: string;
                params: {
                    get(k: string): string | null;
                    has(k: string): boolean;
                };
            }) =>
                r.url === v3ApiUrl &&
                r.params.get('calendarIds') === ids &&
                r.params.get('tripDirection') === direction &&
                !r.params.has('calendarId');

        it('id を昇順にして上下 2 本を送り、calendarId は送らない', () => {
            const { query, controller } = setup();
            let result: unknown;

            query
                .findManyByCalendarIds({ calendarIds: ['b', 'a'] })
                .subscribe((v) => (result = v));

            controller
                .expectOne(isCalendarIdsReq('0'))
                .flush([{ tripBlockId: 't0' }]);
            controller
                .expectOne(isCalendarIdsReq('1'))
                .flush([{ tripBlockId: 't1' }]);
            controller.verify();
            expect(result).toHaveLength(2);
        });

        it('空配列なら HTTP を呼ばず [] を返す', () => {
            const { query, controller } = setup();
            let result: unknown;

            query
                .findManyByCalendarIds({ calendarIds: [] })
                .subscribe((v) => (result = v));

            controller.verify();
            expect(result).toEqual([]);
        });

        it("['a','b'] と ['b','a'] は同じキャッシュに当たる", () => {
            const { query, controller } = setup();

            query
                .findManyByCalendarIds({ calendarIds: ['a', 'b'] })
                .subscribe();
            controller.expectOne(isCalendarIdsReq('0')).flush([]);
            controller.expectOne(isCalendarIdsReq('1')).flush([]);

            query
                .findManyByCalendarIds({ calendarIds: ['b', 'a'] })
                .subscribe();
            controller.verify();
        });

        it('timetable の失効で取り直す', () => {
            const { query, controller, invalidator } = setup();

            query
                .findManyByCalendarIds({ calendarIds: ['a', 'b'] })
                .subscribe();
            controller.expectOne(isCalendarIdsReq('0')).flush([]);
            controller.expectOne(isCalendarIdsReq('1')).flush([]);

            invalidator.invalidate('timetable');
            query
                .findManyByCalendarIds({ calendarIds: ['a', 'b'] })
                .subscribe();

            controller.expectOne(isCalendarIdsReq('0')).flush([]);
            controller.expectOne(isCalendarIdsReq('1')).flush([]);
            controller.verify();
        });
    });

    describe('trip-summaries', () => {
        const row = { tripId: 't1', tripNumber: '6000', groupSize: 1 };

        it('findTripSummaries は calendarId と tripDirection を付けて取り、素通しで返す', () => {
            const { query, controller } = setup();
            let result: unknown;
            query
                .findTripSummaries({ calendarId: 'cal-1', tripDirection: 1 })
                .subscribe((r) => (result = r));

            const req = controller.expectOne(
                (r) =>
                    r.url === `${v3ApiUrl}/trip-summaries` &&
                    r.params.get('calendarId') === 'cal-1' &&
                    r.params.get('tripDirection') === '1',
            );
            req.flush([row]);

            expect(result).toEqual([row]);
        });

        it('findTripSummaries は tripDirection を省くと、パラメータに入れずに両方向を頼む', () => {
            const { query, controller } = setup();
            query.findTripSummaries({ calendarId: 'cal-1' }).subscribe();

            const req = controller.expectOne(
                (r) => r.url === `${v3ApiUrl}/trip-summaries`,
            );
            expect(req.request.params.has('tripDirection')).toBe(false);
            expect(req.request.params.get('calendarId')).toBe('cal-1');
            req.flush([]);
            controller.verify();
        });

        it('findTripSummaries は stationId があれば付け、無ければ付けない。新しい項目は素通しで出る', () => {
            const { query, controller } = setup();
            const withStation = {
                ...row,
                operationIds: ['o1', 'o2'],
                stationDays: 2,
                stationTime: '00:10:00',
            };
            let result: unknown;
            query
                .findTripSummaries({
                    calendarId: 'cal-1',
                    tripDirection: 1,
                    stationId: 's5',
                })
                .subscribe((r) => (result = r));
            controller
                .expectOne(
                    (r) =>
                        r.url === `${v3ApiUrl}/trip-summaries` &&
                        r.params.get('stationId') === 's5',
                )
                .flush([withStation]);
            expect(result).toEqual([withStation]);

            query
                .findTripSummaries({ calendarId: 'cal-1', tripDirection: 1 })
                .subscribe();
            const req = controller.expectOne(
                (r) => r.url === `${v3ApiUrl}/trip-summaries`,
            );
            expect(req.request.params.has('stationId')).toBe(false);
            req.flush([]);
            controller.verify();
        });

        it('findTripSummaries は同じ条件ならキャッシュし、forceReload で取り直す', () => {
            const { query, controller } = setup();
            const params = { calendarId: 'cal-1', tripDirection: 0 };
            query.findTripSummaries(params).subscribe();
            controller
                .expectOne(
                    `${v3ApiUrl}/trip-summaries?calendarId=cal-1&tripDirection=0`,
                )
                .flush([]);

            query.findTripSummaries(params).subscribe();
            controller.verify();

            query
                .findTripSummaries({ ...params, forceReload: true })
                .subscribe();
            controller
                .expectOne((r) => r.url === `${v3ApiUrl}/trip-summaries`)
                .flush([]);
            controller.verify();
        });

        it('findTripSummariesByTripBlockId は /:id/trip-summaries を取り、キャッシュし、forceReload で取り直す', () => {
            const { query, controller } = setup();
            let result: unknown;
            query
                .findTripSummariesByTripBlockId('b1')
                .subscribe((r) => (result = r));
            controller.expectOne(`${v3ApiUrl}/b1/trip-summaries`).flush([row]);
            expect(result).toEqual([row]);

            query.findTripSummariesByTripBlockId('b1').subscribe();
            controller.verify();

            query
                .findTripSummariesByTripBlockId('b1', { forceReload: true })
                .subscribe();
            controller.expectOne(`${v3ApiUrl}/b1/trip-summaries`).flush([]);
            controller.verify();
        });

        it("'timetable' を受けたら 2 つとも取り直し、cache は reload", () => {
            const { query, controller, invalidator } = setup();
            const params = { calendarId: 'cal-1', tripDirection: 0 };
            query.findTripSummaries(params).subscribe();
            query.findTripSummariesByTripBlockId('b1').subscribe();
            controller.match(() => true).forEach((r) => r.flush([]));

            invalidator.invalidate('timetable');
            query.findTripSummaries(params).subscribe();
            query.findTripSummariesByTripBlockId('b1').subscribe();

            const reqs = controller.match(() => true);
            expect(reqs.map((r) => r.request.cache)).toEqual([
                'reload',
                'reload',
            ]);
            reqs.forEach((r) => r.flush([]));
            controller.verify();
        });

        it("'sighting' では捨てない", () => {
            const { query, controller, invalidator } = setup();
            query.findTripSummariesByTripBlockId('b1').subscribe();
            controller.expectOne(`${v3ApiUrl}/b1/trip-summaries`).flush([]);

            invalidator.invalidate('sighting');
            query.findTripSummariesByTripBlockId('b1').subscribe();
            controller.verify();
        });
    });
});

describe('TripBlockQuery の照合と読み直し', () => {
    const summary = (tripId: string, tripBlockId: string) => ({
        tripId,
        tripNumber: '101K',
        tripBlockId,
        calendarId: 'c1',
        tripDirection: 0,
        tripClassId: 'k1',
        tripClassName: '各停',
        tripClassColor: '#0000ff',
        firstStationId: 's1',
        firstDays: 1,
        firstTime: '05:00:00',
        lastStationId: 's2',
        lastDays: 1,
        lastTime: '06:00:00',
        groupSize: 1,
        operationIds: [],
        stationDays: null,
        stationTime: null,
    });

    afterEach(() => TestBed.resetTestingModule());

    it('findRevisionComparison は calendarId と tripDirection を付けて GET し、応答をそのまま返す', () => {
        const { query, controller } = setup();
        const body = {
            calendarId: 'c1',
            previousCalendar: { calendarId: 'c0', startDate: '2025-03-15' },
            groups: [
                {
                    tripBlockId: 'b0',
                    status: 'changed',
                    trips: [
                        {
                            previous: summary('t0', 'b0'),
                            current: summary('t1', 'b1'),
                            isSame: false,
                            dismissed: false,
                        },
                    ],
                },
            ],
            addedTrips: [summary('t2', 'b2')],
        };
        let result: unknown;

        query
            .findRevisionComparison({ calendarId: 'c1', tripDirection: 0 })
            .subscribe((v) => (result = v));
        const req = controller.expectOne(
            (r) =>
                r.url === `${v3ApiUrl}/revision-comparison` &&
                r.params.get('calendarId') === 'c1' &&
                r.params.get('tripDirection') === '0',
        );
        req.flush(body);

        expect(req.request.method).toBe('GET');
        expect(result).toEqual(body);
        controller.verify();
    });

    it('findRevisionComparison は 2 回呼べば HTTP も 2 回飛び、キャッシュを使わない', () => {
        const { query, controller } = setup();
        const params = { calendarId: 'c1', tripDirection: 0 };

        query.findRevisionComparison(params).subscribe();
        query.findRevisionComparison(params).subscribe();

        const reqs = controller.match(
            (r) => r.url === `${v3ApiUrl}/revision-comparison`,
        );
        expect(reqs).toHaveLength(2);
        expect(reqs.map((r) => r.request.cache)).toEqual([
            'no-store',
            'no-store',
        ]);
        reqs.forEach((r) =>
            r.flush({
                calendarId: 'c1',
                previousCalendar: null,
                groups: [],
                addedTrips: [],
            }),
        );
        controller.verify();
    });

    it("findOneByIdFresh は cache: 'reload' で毎回 GET /trip-blocks/:id を呼ぶ", () => {
        const { query, controller } = setup();

        query.findOneByIdFresh('b1').subscribe();
        query.findOneByIdFresh('b1').subscribe();

        const reqs = controller.match(`${v3ApiUrl}/b1`);
        expect(reqs).toHaveLength(2);
        expect(reqs.map((r) => r.request.method)).toEqual(['GET', 'GET']);
        expect(reqs.map((r) => r.request.cache)).toEqual(['reload', 'reload']);
        reqs.forEach((r) => r.flush({ tripBlockId: 'b1', trips: [] }));
        controller.verify();
    });

    it('findOneByIdFresh は本文が null なら null を返す', () => {
        const { query, controller } = setup();
        let result: unknown = undefined;

        query.findOneByIdFresh('b1').subscribe((v) => (result = v));
        controller.expectOne(`${v3ApiUrl}/b1`).flush(null);

        expect(result).toBeNull();
        controller.verify();
    });
});
