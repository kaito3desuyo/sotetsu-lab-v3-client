import {
    HTTP_INTERCEPTORS,
    provideHttpClient,
    withInterceptorsFromDi,
} from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { lastValueFrom } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { NgswBypassInterceptor } from 'src/app/core/interceptors/ngsw-bypass.interceptor';
import { environment } from 'src/environments/environment';
import { CalendarDateQuery } from './calendar-date.query';

describe('CalendarDateQuery', () => {
    it('findAllByCalendarId は期間なしで、ブラウザと Service Worker のキャッシュを通さず毎回取る', async () => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptorsFromDi()),
                provideHttpClientTesting(),
                {
                    provide: HTTP_INTERCEPTORS,
                    useClass: NgswBypassInterceptor,
                    multi: true,
                },
            ],
        });
        const query = TestBed.inject(CalendarDateQuery);
        const controller = TestBed.inject(HttpTestingController);
        const url = environment.apiUrl + '/v3/calendar-dates';

        for (let i = 0; i < 2; i++) {
            const result = lastValueFrom(query.findAllByCalendarId('W1'));
            const req = controller.expectOne(
                (r) => r.url === url && r.params.get('calendarId') === 'W1',
            );
            expect(req.request.params.has('from')).toBe(false);
            expect(req.request.params.has('to')).toBe(false);
            expect(req.request.cache).toBe('reload');
            expect(req.request.headers.get('ngsw-bypass')).toBe('true');
            req.flush([{ id: 'd1', date: '2027-01-01', memo: '元日' }]);
            expect(await result).toEqual([
                { calendarDateId: 'd1', date: '2027-01-01', memo: '元日' },
            ]);
        }
        controller.verify();
    });

    it("findMany は 'timetable' の失効で捨て、書いたあとは reload で取り直す", () => {
        localStorage.clear();
        TestBed.configureTestingModule({
            providers: [provideHttpClient(), provideHttpClientTesting()],
        });
        const query = TestBed.inject(CalendarDateQuery);
        const controller = TestBed.inject(HttpTestingController);
        const invalidator = TestBed.inject(QueryInvalidator);
        const isList = (r: { url: string }) =>
            r.url === environment.apiUrl + '/v3/calendar-dates';
        const params = { from: '2027-01-01', to: '2027-12-31' };

        query.findMany(params).subscribe();
        const first = controller.expectOne(isList);
        expect(first.request.cache).toBe('default');
        first.flush([]);
        query.findMany(params).subscribe();
        controller.expectNone(isList);

        invalidator.invalidate('sighting');
        query.findMany(params).subscribe();
        controller.expectNone(isList);

        invalidator.invalidate('timetable');
        query.findMany(params).subscribe();
        const again = controller.expectOne(isList);
        expect(again.request.cache).toBe('reload');
        again.flush([]);
        controller.verify();
    });
});
