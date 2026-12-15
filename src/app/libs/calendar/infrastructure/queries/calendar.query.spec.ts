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
});
