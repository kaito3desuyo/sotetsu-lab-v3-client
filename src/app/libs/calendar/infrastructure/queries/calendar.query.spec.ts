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
});
