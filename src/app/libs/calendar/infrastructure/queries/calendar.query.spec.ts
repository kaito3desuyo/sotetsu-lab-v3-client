import { provideHttpClient } from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { lastValueFrom } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { environment } from 'src/environments/environment';
import { ActiveCalendarModel } from '../models/active-calendar.model';
import { CalendarQuery } from './calendar.query';

describe('CalendarQuery', () => {
    it('findManyActive は /calendars/active?date= を呼び、id を calendarId に直す', async () => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        const query = TestBed.inject(CalendarQuery);
        const controller = TestBed.inject(HttpTestingController);

        const result = lastValueFrom(
            query.findManyActive({ date: '2027-03-20' }),
        );
        const req = controller.expectOne(
            (r) =>
                r.url === environment.apiUrl + '/v3/calendars/active' &&
                r.params.get('date') === '2027-03-20',
        );
        req.flush([
            {
                id: 'S',
                calendarName: '臨時',
                kind: 'special',
                parentCalendarIds: ['R'],
                operationMode: 'append',
            } as ActiveCalendarModel,
        ]);

        expect(await result).toEqual([
            {
                calendarId: 'S',
                calendarName: '臨時',
                kind: 'special',
                parentCalendarIds: ['R'],
                operationMode: 'append',
            },
        ]);
        controller.verify();
    });

    it("findManyActive は 'timetable' の失効で取り直す（'sighting' では取り直さない）", () => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        const query = TestBed.inject(CalendarQuery);
        const controller = TestBed.inject(HttpTestingController);
        const invalidator = TestBed.inject(QueryInvalidator);
        const isActive = (r: { url: string }) =>
            r.url === environment.apiUrl + '/v3/calendars/active';

        query.findManyActive({ date: '2027-03-20' }).subscribe();
        controller.expectOne(isActive).flush([]);

        query.findManyActive({ date: '2027-03-20' }).subscribe();
        controller.expectNone(isActive);

        invalidator.invalidate('sighting');
        query.findManyActive({ date: '2027-03-20' }).subscribe();
        controller.expectNone(isActive);

        invalidator.invalidate('timetable');
        query.findManyActive({ date: '2027-03-20' }).subscribe();
        controller.expectOne(isActive).flush([]);
        controller.verify();
    });

    describe('臨時ダイヤ', () => {
        const url = environment.apiUrl + '/v3/calendars';
        const model = {
            id: 'S',
            serviceId: 'sv',
            calendarName: '花博臨',
            startDate: '2027-03-01',
            endDate: null,
            parentCalendarIds: ['R'],
            operationMode: 'replace' as const,
            operatingDates: ['2027-03-19'],
            replacedTripIds: ['T1'],
        };
        const dto = {
            calendarId: 'S',
            serviceId: 'sv',
            calendarName: '花博臨',
            startDate: '2027-03-01',
            endDate: null,
            parentCalendarIds: ['R'],
            operationMode: 'replace',
            operatingDates: ['2027-03-19'],
            replacedTripIds: ['T1'],
        };

        function setup() {
            TestBed.configureTestingModule({
                providers: [provideHttpClient(), provideHttpClientTesting()],
            });
            return {
                query: TestBed.inject(CalendarQuery),
                controller: TestBed.inject(HttpTestingController),
            };
        }

        it('findManySpecial は kind=special と parentCalendarId を付け、id を calendarId に直す', async () => {
            const { query, controller } = setup();
            const result = lastValueFrom(
                query.findManySpecial({ parentCalendarId: 'R' }),
            );
            const req = controller.expectOne(
                (r) =>
                    r.url === url &&
                    r.params.get('kind') === 'special' &&
                    r.params.get('parentCalendarId') === 'R',
            );
            expect(req.request.method).toBe('GET');
            req.flush([model]);
            expect(await result).toEqual([dto]);
            controller.verify();
        });

        it('findOneSpecial は /:id を呼ぶ', async () => {
            const { query, controller } = setup();
            const result = lastValueFrom(
                query.findOneSpecial({ calendarId: 'S' }),
            );
            controller
                .expectOne(`${url}/S`)
                .flush({ ...model, kind: 'special' });
            expect(await result).toEqual(dto);
        });

        it('findOneSpecial は臨時でないダイヤなら null を返す', async () => {
            const { query, controller } = setup();
            const result = lastValueFrom(
                query.findOneSpecial({ calendarId: 'R' }),
            );
            controller.expectOne(`${url}/R`).flush({
                id: 'R',
                kind: 'regular',
                serviceId: 'svc',
                calendarName: '平日',
                startDate: '2026-01-01',
                endDate: null,
            });
            expect(await result).toBeNull();
        });

        it('findManySpecial は運転日の無い行（古い api が返す定期）を落とし、空の一覧にする', async () => {
            const { query, controller } = setup();
            const result = lastValueFrom(query.findManySpecial());
            controller
                .expectOne((r) => r.url === url)
                .flush([
                    {
                        id: 'R',
                        serviceId: 'svc',
                        calendarName: '平日',
                        startDate: '2026-01-01',
                        endDate: null,
                    },
                ]);
            expect(await result).toEqual([]);
        });

        it("findOne は 'timetable' の失効で取り直す", () => {
            const { query, controller } = setup();
            const invalidator = TestBed.inject(QueryInvalidator);
            const isOne = (r: { url: string }) => r.url === `${url}/S`;
            query.findOne({ calendarId: 'S' }).subscribe();
            controller.expectOne(isOne).flush(model);
            query.findOne({ calendarId: 'S' }).subscribe();
            controller.expectNone(isOne);
            invalidator.invalidate('sighting');
            query.findOne({ calendarId: 'S' }).subscribe();
            controller.expectNone(isOne);
            invalidator.invalidate('timetable');
            query.findOne({ calendarId: 'S' }).subscribe();
            controller.expectOne(isOne).flush(model);
        });

        it("findOneBySpecificDate は 'timetable' の失効で捨て、書いたあとは reload で取り直す", () => {
            localStorage.clear();
            const { query, controller } = setup();
            const invalidator = TestBed.inject(QueryInvalidator);
            const isAsOf = (r: { url: string }) =>
                r.url === `${url}/as/of/2027-03-20`;
            query.findOneBySpecificDate({ date: '2027-03-20' }).subscribe();
            const first = controller.expectOne(isAsOf);
            expect(first.request.cache).toBe('default');
            first.flush(model);
            query.findOneBySpecificDate({ date: '2027-03-20' }).subscribe();
            controller.expectNone(isAsOf);
            invalidator.invalidate('timetable');
            query.findOneBySpecificDate({ date: '2027-03-20' }).subscribe();
            const again = controller.expectOne(isAsOf);
            expect(again.request.cache).toBe('reload');
            again.flush(model);
        });

        it("findManySpecial は 'timetable' の失効で取り直す", () => {
            const { query, controller } = setup();
            const invalidator = TestBed.inject(QueryInvalidator);
            const isList = (r: { url: string }) => r.url === url;
            query.findManySpecial().subscribe();
            controller.expectOne(isList).flush([]);
            query.findManySpecial().subscribe();
            controller.expectNone(isList);
            invalidator.invalidate('timetable');
            query.findManySpecial().subscribe();
            controller.expectOne(isList).flush([]);
        });

        it('createSpecial は 4 項目を POST する', async () => {
            const { query, controller } = setup();
            const body = {
                calendarName: '花博臨',
                parentCalendarIds: ['R'],
                operationMode: 'replace' as const,
                operatingDates: ['2027-03-19'],
            };
            const result = lastValueFrom(query.createSpecial(body));
            const req = controller.expectOne(url);
            expect(req.request.method).toBe('POST');
            expect(req.request.body).toEqual(body);
            req.flush(model);
            expect(await result).toEqual(dto);
        });

        it('updateSpecial は PATCH、deleteSpecial は DELETE', () => {
            const { query, controller } = setup();
            query.updateSpecial('S', { calendarName: 'x' }).subscribe();
            const patch = controller.expectOne(`${url}/S`);
            expect(patch.request.method).toBe('PATCH');
            expect(patch.request.body).toEqual({ calendarName: 'x' });
            patch.flush(model);

            query.deleteSpecial('S').subscribe();
            const del = controller.expectOne(`${url}/S`);
            expect(del.request.method).toBe('DELETE');
            del.flush(null, { status: 204, statusText: 'No Content' });
        });

        it('setReplacedTrips は PUT で tripIds を送る', async () => {
            const { query, controller } = setup();
            const result = lastValueFrom(query.setReplacedTrips('S', ['T1']));
            const req = controller.expectOne(`${url}/S/replaced-trips`);
            expect(req.request.method).toBe('PUT');
            expect(req.request.body).toEqual({ tripIds: ['T1'] });
            req.flush(model);
            expect((await result).calendarId).toBe('S');
        });

        it('運用の 3 つの口', async () => {
            const { query, controller } = setup();
            const op = {
                id: 'O1',
                calendarId: 'S',
                operationNumber: '91K',
                createdAt: '',
                updatedAt: '',
            };

            const added = lastValueFrom(query.addOperations('S', ['91K']));
            const add = controller.expectOne(`${url}/S/operations`);
            expect(add.request.method).toBe('POST');
            expect(add.request.body).toEqual({ operationNumbers: ['91K'] });
            add.flush([op]);
            expect((await added)[0].operationId).toBe('O1');

            query.removeOperation('S', 'O1').subscribe();
            const del = controller.expectOne(`${url}/S/operations/O1`);
            expect(del.request.method).toBe('DELETE');
            del.flush(null, { status: 204, statusText: 'No Content' });

            const copied = lastValueFrom(query.copyOperationsFromParent('S'));
            const copy = controller.expectOne(
                `${url}/S/operations/copy-from-parent`,
            );
            expect(copy.request.method).toBe('POST');
            copy.flush([op]);
            expect(await copied).toHaveLength(1);
            controller.verify();
        });
    });

    describe('定期ダイヤ・改正・祝日・日付', () => {
        const url = environment.apiUrl + '/v3/calendars';

        function setup() {
            TestBed.configureTestingModule({
                providers: [provideHttpClient(), provideHttpClientTesting()],
            });
            return {
                query: TestBed.inject(CalendarQuery),
                controller: TestBed.inject(HttpTestingController),
            };
        }

        it('findManyRegular は kind=regular を呼び、id を calendarId に直す', async () => {
            const { query, controller } = setup();
            const result = lastValueFrom(query.findManyRegular());
            const req = controller.expectOne(
                (r) => r.url === url && r.params.get('kind') === 'regular',
            );
            expect(req.request.method).toBe('GET');
            req.flush([
                {
                    id: 'W1',
                    serviceId: 'sv',
                    calendarName: '平日',
                    startDate: '2026-01-01',
                    dayPattern: 'weekday',
                    operationCount: 105,
                    tripCount: 0,
                    childCalendarIds: [],
                },
            ]);
            const [row] = await result;
            expect(row.calendarId).toBe('W1');
            expect(row.endDate).toBeNull();
            expect(row.dayPattern).toBe('weekday');
            expect(row.operationCount).toBe(105);
            expect('id' in row).toBe(false);
            controller.verify();
        });

        it('findManyRegular は毎回取る', () => {
            const { query, controller } = setup();
            const isList = (r: { url: string }) => r.url === url;
            query.findManyRegular().subscribe();
            query.findManyRegular().subscribe();
            const reqs = controller.match(isList);
            expect(reqs).toHaveLength(2);
            reqs.forEach((r) => r.flush([]));
            controller.verify();
        });

        it('改正の 3 つの口', () => {
            const { query, controller } = setup();
            const result = {
                created: [],
                ended: [],
                copiedHolidayDates: [],
            };

            const body = {
                startDate: '2027-03-13',
                copyOperations: true,
                copyHolidays: true,
            };
            query.createRevision(body).subscribe();
            const post = controller.expectOne(`${url}/revisions`);
            expect(post.request.method).toBe('POST');
            expect(post.request.body).toEqual(body);
            post.flush(result);

            query.moveRevision('2027-03-13', '2027-03-20').subscribe();
            const patch = controller.expectOne(`${url}/revisions/2027-03-13`);
            expect(patch.request.method).toBe('PATCH');
            expect(patch.request.body).toEqual({ startDate: '2027-03-20' });
            patch.flush(result);

            query.cancelRevision('2027-03-13').subscribe();
            const del = controller.expectOne(`${url}/revisions/2027-03-13`);
            expect(del.request.method).toBe('DELETE');
            del.flush(null, { status: 204, statusText: 'No Content' });
            controller.verify();
        });

        it('findHolidays は from・to を付けて /holidays を呼ぶ', async () => {
            const { query, controller } = setup();
            const result = lastValueFrom(
                query.findHolidays({ from: '2027-01-01', to: '2027-12-31' }),
            );
            const req = controller.expectOne(
                (r) =>
                    r.url === `${url}/holidays` &&
                    r.params.get('from') === '2027-01-01' &&
                    r.params.get('to') === '2027-12-31',
            );
            expect(req.request.method).toBe('GET');
            req.flush([]);
            expect(await result).toEqual([]);
            controller.verify();
        });

        it('日付の口は PUT で dates を丸ごと送る', () => {
            const { query, controller } = setup();
            query
                .putDates('W1', [
                    { date: '2027-03-22', memo: '祝' },
                    { date: '2027-03-23', memo: null },
                ])
                .subscribe();
            const put = controller.expectOne(`${url}/W1/dates`);
            expect(put.request.method).toBe('PUT');
            expect(put.request.body).toEqual({
                dates: [
                    { date: '2027-03-22', memo: '祝' },
                    { date: '2027-03-23', memo: null },
                ],
            });
            put.flush(null, { status: 204, statusText: 'No Content' });
            controller.verify();
        });

        it('運用の口は PUT で operationNumbers を丸ごと送る', () => {
            const { query, controller } = setup();
            query.putOperations('W1', ['91K', '92K']).subscribe();
            const put = controller.expectOne(`${url}/W1/operations`);
            expect(put.request.method).toBe('PUT');
            expect(put.request.body).toEqual({
                operationNumbers: ['91K', '92K'],
            });
            put.flush(null, { status: 204, statusText: 'No Content' });
            controller.verify();
        });

        it('運用の口は読んだときの番号を渡せば expectedOperationNumbers も送る', () => {
            const { query, controller } = setup();
            query.putOperations('W1', ['91K'], ['91K', '92K']).subscribe();
            const put = controller.expectOne(`${url}/W1/operations`);
            expect(put.request.body).toEqual({
                operationNumbers: ['91K'],
                expectedOperationNumbers: ['91K', '92K'],
            });
            put.flush(null, { status: 204, statusText: 'No Content' });
            controller.verify();
        });

        it("findMany は 'timetable' の失効で取り直す", () => {
            const { query, controller } = setup();
            const invalidator = TestBed.inject(QueryInvalidator);
            const isList = (r: { url: string }) => r.url === url;
            query.findMany().subscribe();
            controller.expectOne(isList).flush([]);
            query.findMany().subscribe();
            controller.expectNone(isList);
            invalidator.invalidate('sighting');
            query.findMany().subscribe();
            controller.expectNone(isList);
            invalidator.invalidate('timetable');
            query.findMany().subscribe();
            controller.expectOne(isList).flush([]);
        });
    });
});

describe('CalendarQuery.updateDismissedTrips', () => {
    it('PATCH /calendars/c1/dismissed-trips に body をそのまま送る', () => {
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        const query = TestBed.inject(CalendarQuery);
        const controller = TestBed.inject(HttpTestingController);
        const body = { add: ['t1', 't2'], remove: [] };

        query.updateDismissedTrips('c1', body).subscribe();
        const req = controller.expectOne(
            environment.apiUrl + '/v3/calendars/c1/dismissed-trips',
        );
        req.flush(null, { status: 204, statusText: 'No Content' });

        expect(req.request.method).toBe('PATCH');
        expect(req.request.body).toEqual(body);
        controller.verify();
    });
});
