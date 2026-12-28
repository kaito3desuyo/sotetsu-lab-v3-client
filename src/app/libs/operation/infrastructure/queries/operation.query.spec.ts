import {
    HTTP_INTERCEPTORS,
    provideHttpClient,
    withInterceptorsFromDi,
    withXhr,
} from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { FetchError } from 'src/app/core/classes/custom-error';
import { FetchErrorInterceptor } from 'src/app/core/interceptors/fetch-error.interceptor';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { environment } from 'src/environments/environment';
import { OperationQuery } from './operation.query';

const url = environment.apiUrl + '/v3/operations';

describe('OperationQuery', () => {
    const setup = () => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withXhr(), withInterceptorsFromDi()),
                provideHttpClientTesting(),
                // app.config.ts と同じく、失敗を FetchError に直して流す
                {
                    provide: HTTP_INTERCEPTORS,
                    useClass: FetchErrorInterceptor,
                    multi: true,
                },
            ],
        });
        return {
            query: TestBed.inject(OperationQuery),
            controller: TestBed.inject(HttpTestingController),
            invalidator: TestBed.inject(QueryInvalidator),
        };
    };

    /** 時刻表系 4 本と現在位置 1 本を一度ずつ取って返答する */
    const loadAll = (
        query: OperationQuery,
        controller: HttpTestingController,
    ) => {
        query.findManyByCalendarId({ calendarId: 'cal-1' }).subscribe();
        query.findManyWithTrips({ calendarId: 'cal-1' }).subscribe();
        query.findOneWithTrips({ operationId: 'op-1' }).subscribe();
        query
            .findManyBySpecificPeriod({ from: '2026-10-07', to: '2026-10-07' })
            .subscribe();
        query
            .findManyWithCurrentPosition({ operationIds: ['op-1'] })
            .subscribe();
        controller
            .match(() => true)
            .forEach((r) => {
                r.flush(
                    r.request.url.endsWith('/op-1/trips')
                        ? { operation: {}, trips: [] }
                        : [],
                );
            });
    };

    beforeEach(() => {
        localStorage.clear();
        jest.useFakeTimers();
        jest.setSystemTime(new Date('2026-10-07T12:00:00+09:00'));
    });

    afterEach(() => {
        jest.useRealTimers();
        TestBed.resetTestingModule();
    });

    it('定期でも臨時でも、fields[trip] に calendarId を含める（列車番号からの編集の URL に使う）', () => {
        const { query, controller } = setup();

        query
            .findManyWithTrips({ calendarId: 'cal-1', asSpecial: 'sp-1' })
            .subscribe();
        const req = controller.expectOne(
            (r) => r.url === `${url}/calendar/cal-1/trips`,
        );

        expect(req.request.params.get('fields[trip]')).toBe(
            'tripNumber,tripDirection,tripBlockId,tripClassId,depotIn,depotOut,calendarId',
        );
    });

    it('全運用を列車つきで取るときは、運用表が読む include と fields を送る', () => {
        const { query, controller } = setup();

        query.findManyWithTrips({ calendarId: 'cal-1' }).subscribe();
        const req = controller.expectOne(
            (r) => r.url === `${url}/calendar/cal-1/trips`,
        );
        const params = req.request.params;

        expect(params.get('include')).toBe(
            'trips.trip,trips.startTime,trips.endTime',
        );
        expect(params.get('fields[operation]')).toBe('operationNumber');
        expect(params.get('fields[trip]')).toBe(
            'tripNumber,tripDirection,tripBlockId,tripClassId,depotIn,depotOut,calendarId',
        );
        expect(params.get('fields[time]')).toBe(
            'stationId,arrivalTime,departureTime',
        );
        // 空で送ると API は id だけを返す
        expect(params.has('fields[tripOperationList]')).toBe(true);
        expect(params.get('fields[tripOperationList]')).toBe('');
        req.flush([]);
    });

    it('2 回目はキャッシュから返す', () => {
        const { query, controller } = setup();
        loadAll(query, controller);

        loadAll(query, controller);

        controller.verify();
    });

    it("'timetable' では時刻表系 4 本だけを reload で取り直し、現在位置は捨てない", () => {
        const { query, controller, invalidator } = setup();
        loadAll(query, controller);

        invalidator.invalidate('timetable');
        query.findManyByCalendarId({ calendarId: 'cal-1' }).subscribe();
        query.findManyWithTrips({ calendarId: 'cal-1' }).subscribe();
        query.findOneWithTrips({ operationId: 'op-1' }).subscribe();
        query
            .findManyBySpecificPeriod({ from: '2026-10-07', to: '2026-10-07' })
            .subscribe();
        query
            .findManyWithCurrentPosition({ operationIds: ['op-1'] })
            .subscribe();

        const reqs = controller.match(() => true);
        expect(reqs.map((r) => r.request.url).sort()).toEqual(
            [
                `${url}/calendar/cal-1`,
                `${url}/calendar/cal-1/trips`,
                `${url}/op-1/trips`,
                `${url}/from/2026-10-07/to/2026-10-07`,
            ].sort(),
        );
        expect(reqs.every((r) => r.request.cache === 'reload')).toBe(true);
        reqs.forEach((r) =>
            r.flush(
                r.request.url.endsWith('/op-1/trips')
                    ? { operation: {}, trips: [] }
                    : [],
            ),
        );
        controller.verify();
    });

    it('findManyActive は日付で /operations/active を呼ぶ', () => {
        const { query, controller } = setup();

        query.findManyActive({ date: '2026-03-19' }).subscribe();
        const req = controller.expectOne(
            (r) =>
                r.url === `${url}/active` &&
                r.params.get('date') === '2026-03-19',
        );
        expect(req.request.urlWithParams).toBe(`${url}/active?date=2026-03-19`);
        req.flush([]);
        controller.verify();
    });

    it('findManyItineraryLinks は date で ?date= を呼び、calendarId とは別のキャッシュ', () => {
        const { query, controller } = setup();

        query.findManyItineraryLinks({ date: '2026-03-19' }).subscribe();
        query.findManyItineraryLinks({ date: '2026-03-19' }).subscribe();
        query.findManyItineraryLinks({ calendarId: 'cal-1' }).subscribe();
        const reqs = controller.match(() => true);
        expect(reqs.map((r) => r.request.urlWithParams).sort()).toEqual([
            `${url}/itinerary-links?calendarId=cal-1`,
            `${url}/itinerary-links?date=2026-03-19`,
        ]);
        reqs.forEach((r) => r.flush([]));
        controller.verify();
    });

    it("'timetable' では findManyActive と date のつながりも reload で取り直す", () => {
        const { query, controller, invalidator } = setup();
        query.findManyActive({ date: '2026-03-19' }).subscribe();
        query.findManyItineraryLinks({ date: '2026-03-19' }).subscribe();
        controller.match(() => true).forEach((r) => r.flush([]));

        invalidator.invalidate('timetable');
        query.findManyActive({ date: '2026-03-19' }).subscribe();
        query.findManyItineraryLinks({ date: '2026-03-19' }).subscribe();

        const reqs = controller.match(() => true);
        expect(reqs.map((r) => r.request.url).sort()).toEqual([
            `${url}/active`,
            `${url}/itinerary-links`,
        ]);
        expect(reqs.every((r) => r.request.cache === 'reload')).toBe(true);
        reqs.forEach((r) => r.flush([]));
        controller.verify();
    });

    it("'sighting' では現在位置だけを取り直し、時刻表系は捨てない", () => {
        const { query, controller, invalidator } = setup();
        loadAll(query, controller);

        invalidator.invalidate('sighting');
        query.findManyWithTrips({ calendarId: 'cal-1' }).subscribe();
        query
            .findManyWithCurrentPosition({ operationIds: ['op-1'] })
            .subscribe();

        const req = controller.expectOne(
            (r) => r.url === `${url}/current-positions`,
        );
        expect(req.request.cache).toBe('default');
        req.flush([]);
        controller.verify();
    });

    it("'formation' では時刻表系も現在位置も捨てない", () => {
        const { query, controller, invalidator } = setup();
        loadAll(query, controller);

        invalidator.invalidate('formation');
        query.findManyByCalendarId({ calendarId: 'cal-1' }).subscribe();
        query.findManyWithTrips({ calendarId: 'cal-1' }).subscribe();
        query.findOneWithTrips({ operationId: 'op-1' }).subscribe();
        query
            .findManyBySpecificPeriod({ from: '2026-10-07', to: '2026-10-07' })
            .subscribe();
        query
            .findManyWithCurrentPosition({ operationIds: ['op-1'] })
            .subscribe();

        expect(controller.match(() => true)).toHaveLength(0);
    });

    it("現在位置は目撃の窓（requestCache('sighting')）で取り、列車情報を書いても reload にしない", () => {
        const { query, controller, invalidator } = setup();
        invalidator.invalidate('timetable');

        query.findOneWithCurrentPosition({ operationId: 'op-1' }).subscribe();

        const reqs = controller.match(() => true);
        expect(reqs.map((r) => r.request.cache)).toEqual(['default']);
        reqs.forEach((r) => r.flush({}));
    });

    it('現在位置の応答の本文が null のときは、builder に通さず null を返す', () => {
        const { query, controller } = setup();
        let result: unknown = undefined;

        query
            .findOneWithCurrentPosition({ operationId: 'op-1' })
            .subscribe((v) => (result = v));
        controller
            .expectOne((r) => r.url.endsWith('/op-1/current-position'))
            .flush(null);

        expect(result).toBeNull();
    });

    it('書き込み前の読み直しは、毎回 reload で取り、画面内のキャッシュも使わない', () => {
        const { query, controller } = setup();

        query.findManyByCalendarIdFresh('cal-1').subscribe();
        const first = controller.expectOne(`${url}/calendar/cal-1`);
        expect(first.request.cache).toBe('reload');
        first.flush([]);
        query.findManyByCalendarIdFresh('cal-1').subscribe();
        controller.expectOne(`${url}/calendar/cal-1`).flush([]);
        controller.verify();
    });

    it('calendarId が無ければ取得せず空配列を返す', () => {
        const { query, controller } = setup();
        let result: unknown;

        query
            .findManyByCalendarId({ calendarId: '' })
            .subscribe((r) => (result = r));

        expect(result).toEqual([]);
        controller.verify();
    });

    it("次の運用の候補は 'timetable' が書かれたら reload で取り直す", () => {
        const { query, controller, invalidator } = setup();
        const params = {
            calendarId: 'cal-1',
            stationId: 's1',
            afterSeconds: 30000,
        };
        const candidatesUrl = `${url}/next-operation-candidates`;

        query.findManyNextSegmentCandidates(params).subscribe();
        const first = controller.expectOne((r) => r.url === candidatesUrl);
        expect(first.request.params.get('calendarId')).toBe('cal-1');
        expect(first.request.params.get('stationId')).toBe('s1');
        expect(first.request.params.get('afterSeconds')).toBe('30000');
        first.flush([]);

        query.findManyNextSegmentCandidates(params).subscribe();
        controller.expectNone(candidatesUrl);

        invalidator.invalidate('timetable');
        query.findManyNextSegmentCandidates(params).subscribe();
        const again = controller.expectOne((r) => r.url === candidatesUrl);
        expect(again.request.cache).toBe('reload');
        again.flush([]);
    });

    it('運用の行路: api が無い ID に空の本文（null）を返したら null にする', () => {
        const { query, controller } = setup();
        let result: unknown = 'unset';

        query
            .findOneWithTrips({ operationId: 'op-x' })
            .subscribe((value) => (result = value));
        controller.expectOne(`${url}/op-x/trips`).flush(null);

        expect(result).toBeNull();
        controller.verify();
    });

    it('運用の行路: date を付けて 422（その日に走らないダイヤの運用）が返ったら null にする', () => {
        const { query, controller } = setup();
        let result: unknown = 'unset';
        let failed = false;

        query
            .findOneWithTrips({ operationId: 'op-x', date: '2026-04-04' })
            .subscribe({
                next: (value) => (result = value),
                error: () => (failed = true),
            });
        controller.expectOne(`${url}/op-x/trips?date=2026-04-04`).flush(
            {
                message: '運用がその日の運用ではありません',
                statusCode: 422,
            },
            { status: 422, statusText: 'Unprocessable' },
        );

        expect(failed).toBe(false);
        expect(result).toBeNull();
        controller.verify();
    });

    it('運用の行路: 422 の reason が operation_not_on_date なら、文言が変わっても null にする', () => {
        const { query, controller } = setup();
        let result: unknown = 'unset';

        query
            .findOneWithTrips({ operationId: 'op-x', date: '2026-04-04' })
            .subscribe({ next: (value) => (result = value) });
        controller.expectOne(`${url}/op-x/trips?date=2026-04-04`).flush(
            {
                message: '別の言い方',
                statusCode: 422,
                reason: 'operation_not_on_date',
            },
            { status: 422, statusText: 'Unprocessable' },
        );

        expect(result).toBeNull();
        controller.verify();
    });

    it('運用の行路: date を付けた 422 でも、理由が「その日の運用ではない」以外ならエラーにする', () => {
        const { query, controller } = setup();
        let failed = false;

        query
            .findOneWithTrips({ operationId: 'op-x', date: 'bad' })
            .subscribe({ error: () => (failed = true) });
        controller.expectOne(`${url}/op-x/trips?date=bad`).flush(
            {
                message: ['date must be a valid ISO 8601 date string'],
                statusCode: 422,
            },
            { status: 422, statusText: 'Unprocessable' },
        );

        expect(failed).toBe(true);
        controller.verify();
    });

    it('運用の行路: date が無い 422 と、date を付けても 422 以外の失敗は、そのままエラーにする', () => {
        const { query, controller } = setup();
        const errors: number[] = [];
        const record = (e: FetchError) => errors.push(e.statusCode);

        query
            .findOneWithTrips({ operationId: 'op-a', asSpecial: 'sp-1' })
            .subscribe({ error: record });
        controller
            .expectOne((r) => r.url === `${url}/op-a/trips`)
            .flush('x', { status: 422, statusText: 'Unprocessable' });
        query
            .findOneWithTrips({ operationId: 'op-b', date: '2026-04-04' })
            .subscribe({ error: record });
        controller
            .expectOne(`${url}/op-b/trips?date=2026-04-04`)
            .flush('x', { status: 500, statusText: 'Server' });

        expect(errors).toEqual([422, 500]);
        controller.verify();
    });

    describe('asSpecial（臨時ダイヤの日を指定する）', () => {
        const urlsOf = (controller: HttpTestingController) => {
            const reqs = controller.match(() => true);
            reqs.forEach((r) =>
                r.flush(r.request.url.endsWith('/op-1/trips') ? null : []),
            );
            return reqs.map((r) => r.request.urlWithParams);
        };

        it('findManyByCalendarId は asSpecial を付け、無ければ付けず、違えば別の要求にする', () => {
            const { query, controller } = setup();

            query.findManyByCalendarId({ calendarId: 'cal-1' }).subscribe();
            query
                .findManyByCalendarId({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();
            query
                .findManyByCalendarId({ calendarId: 'cal-1', asSpecial: 'T' })
                .subscribe();
            query
                .findManyByCalendarId({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();

            expect(urlsOf(controller).sort()).toEqual([
                `${url}/calendar/cal-1`,
                `${url}/calendar/cal-1?asSpecial=S`,
                `${url}/calendar/cal-1?asSpecial=T`,
            ]);
        });

        it('findManyWithTrips は asSpecial を付け、違えば別の要求にする', () => {
            const { query, controller } = setup();

            query.findManyWithTrips({ calendarId: 'cal-1' }).subscribe();
            query
                .findManyWithTrips({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();
            query
                .findManyWithTrips({ calendarId: 'cal-1', asSpecial: 'T' })
                .subscribe();
            query
                .findManyWithTrips({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();

            const reqs = controller.match(() => true);
            expect(reqs.map((r) => r.request.params.get('asSpecial'))).toEqual([
                null,
                'S',
                'T',
            ]);
            reqs.forEach((r) => r.flush([]));
        });

        it('findOneWithTrips は asSpecial を付け、違えば別の要求にする', () => {
            const { query, controller } = setup();

            query.findOneWithTrips({ operationId: 'op-1' }).subscribe();
            query
                .findOneWithTrips({ operationId: 'op-1', asSpecial: 'S' })
                .subscribe();
            query
                .findOneWithTrips({ operationId: 'op-1', asSpecial: 'T' })
                .subscribe();
            query
                .findOneWithTrips({ operationId: 'op-1', asSpecial: 'S' })
                .subscribe();

            expect(urlsOf(controller).sort()).toEqual([
                `${url}/op-1/trips`,
                `${url}/op-1/trips?asSpecial=S`,
                `${url}/op-1/trips?asSpecial=T`,
            ]);
        });

        it('findOneWithTrips は date を付け、無ければ付けず、違えば別の要求にする', () => {
            const { query, controller } = setup();

            query.findOneWithTrips({ operationId: 'op-1' }).subscribe();
            query
                .findOneWithTrips({ operationId: 'op-1', date: '2026-04-04' })
                .subscribe();
            query
                .findOneWithTrips({ operationId: 'op-1', date: '2026-04-11' })
                .subscribe();
            query
                .findOneWithTrips({ operationId: 'op-1', date: '2026-04-04' })
                .subscribe();

            expect(urlsOf(controller).sort()).toEqual([
                `${url}/op-1/trips`,
                `${url}/op-1/trips?date=2026-04-04`,
                `${url}/op-1/trips?date=2026-04-11`,
            ]);
        });

        it('findManyItineraryLinks は calendarId と一緒に asSpecial を付け、違えば別の要求にする', () => {
            const { query, controller } = setup();

            query.findManyItineraryLinks({ calendarId: 'cal-1' }).subscribe();
            query
                .findManyItineraryLinks({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();
            query
                .findManyItineraryLinks({ calendarId: 'cal-1', asSpecial: 'T' })
                .subscribe();
            query
                .findManyItineraryLinks({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();

            expect(urlsOf(controller).sort()).toEqual([
                `${url}/itinerary-links?calendarId=cal-1`,
                `${url}/itinerary-links?calendarId=cal-1&asSpecial=S`,
                `${url}/itinerary-links?calendarId=cal-1&asSpecial=T`,
            ]);
        });

        it('findManyNextSegmentCandidates は asSpecial を付け、無ければ付けず、違えば別の要求にする', () => {
            const { query, controller } = setup();
            const p = {
                calendarId: 'cal-1',
                stationId: 'st',
                afterSeconds: 60,
            };

            query.findManyNextSegmentCandidates(p).subscribe();
            query
                .findManyNextSegmentCandidates({ ...p, asSpecial: 'S' })
                .subscribe();
            query
                .findManyNextSegmentCandidates({ ...p, asSpecial: 'T' })
                .subscribe();
            query
                .findManyNextSegmentCandidates({ ...p, asSpecial: 'S' })
                .subscribe();

            const reqs = controller.match(() => true);
            reqs.forEach((r) => r.flush([]));
            expect(reqs.map((r) => r.request.params.get('asSpecial'))).toEqual([
                null,
                'S',
                'T',
            ]);
        });

        it("asSpecial つきの取得も 'timetable' で reload で取り直す", () => {
            const { query, controller, invalidator } = setup();
            query
                .findManyWithTrips({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();
            controller.match(() => true).forEach((r) => r.flush([]));

            invalidator.invalidate('timetable');
            query
                .findManyWithTrips({ calendarId: 'cal-1', asSpecial: 'S' })
                .subscribe();

            const reqs = controller.match(() => true);
            expect(reqs).toHaveLength(1);
            expect(reqs[0].request.cache).toBe('reload');
            reqs[0].flush([]);
        });
    });
});
