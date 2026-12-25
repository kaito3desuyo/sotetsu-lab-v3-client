import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { lastValueFrom, of, throwError } from 'rxjs';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import { HolidayDto } from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { AdminHolidaysStore } from '../stores/admin-holidays.store';
import { planHolidayAdditions } from '../utils/plan-holiday-writes.util';
import { AdminHolidaysService } from './admin-holidays.service';

function regular(
    id: string,
    dayPattern: 'weekday' | 'holiday',
    startDate: string,
    endDate: string | null,
): RegularTimetableDto {
    return {
        calendarId: id,
        dayPattern,
        startDate,
        endDate,
    } as RegularTimetableDto;
}

const regulars = [
    regular('W1', 'weekday', '2026-03-14', '2027-03-12'),
    regular('H1', 'holiday', '2026-03-14', '2027-03-12'),
    regular('W2', 'weekday', '2027-03-13', null),
    regular('H2', 'holiday', '2027-03-13', null),
];

function row(date: string, memo: string | null): CalendarDateDetailsDto {
    return { calendarDateId: `id-${date}`, date, memo };
}

describe('AdminHolidaysService', () => {
    let service: AdminHolidaysService;
    const calendarService = {
        findHolidays: jest.fn(),
        findManyRegular: jest.fn(),
        putDates: jest.fn(),
    };
    const calendarDateService = { findAllByCalendarId: jest.fn() };
    let existingRows: Record<string, CalendarDateDetailsDto[]>;

    beforeEach(() => {
        existingRows = {
            W1: [row('2026-12-31', '大晦日')],
            H1: [row('2026-12-31', '大晦日')],
            W2: [],
            H2: [row('2027-12-31', '大晦日')],
        };
        jest.resetAllMocks();
        calendarService.findHolidays.mockReturnValue(of([]));
        calendarService.findManyRegular.mockReturnValue(of(regulars));
        calendarService.putDates.mockReturnValue(of(undefined));
        calendarDateService.findAllByCalendarId.mockImplementation(
            (id: string) => of(existingRows[id] ?? []),
        );
        TestBed.configureTestingModule({
            providers: [
                AdminHolidaysService,
                { provide: CalendarService, useValue: calendarService },
                { provide: CalendarDateService, useValue: calendarDateService },
            ],
        });
        service = TestBed.inject(AdminHolidaysService);
    });

    function twoBatchPlan() {
        return planHolidayAdditions(
            [
                { date: '2027-01-01', memo: '元日' },
                { date: '2027-03-22', memo: '春分の日' },
            ],
            regulars,
            [],
        );
    }

    it('足すときは組ごとに土休日ダイヤを先に送る', async () => {
        const result = await lastValueFrom(service.addHolidays(twoBatchPlan()));

        expect(result).toEqual({ ok: true, count: 2 });
        expect(calendarService.putDates.mock.calls.map((c) => c[0])).toEqual([
            'H1',
            'W1',
            'H2',
            'W2',
        ]);
        expect(calendarService.putDates).toHaveBeenNthCalledWith(
            1,
            'H1',
            [
                { date: '2026-12-31', memo: '大晦日' },
                { date: '2027-01-01', memo: '元日' },
            ],
            expect.any(Array),
        );
        expect(calendarService.putDates).toHaveBeenNthCalledWith(
            4,
            'W2',
            [{ date: '2027-03-22', memo: '春分の日' }],
            expect.any(Array),
        );
    });

    it('書く直前にそのダイヤの日付を読む', async () => {
        const order: string[] = [];
        calendarDateService.findAllByCalendarId.mockImplementation(
            (id: string) => {
                order.push(`get ${id}`);
                return of(existingRows[id] ?? []);
            },
        );
        calendarService.putDates.mockImplementation((id: string) => {
            order.push(`put ${id}`);
            return of(undefined);
        });

        await lastValueFrom(service.addHolidays(twoBatchPlan()));

        expect(order).toEqual([
            'get H1',
            'put H1',
            'get W1',
            'put W1',
            'get H2',
            'put H2',
            'get W2',
            'put W2',
        ]);
    });

    it('読んだときの日付（memo も）を expectedDates として送る', async () => {
        await lastValueFrom(service.addHolidays(twoBatchPlan()));

        expect(calendarService.putDates).toHaveBeenNthCalledWith(
            1,
            'H1',
            expect.any(Array),
            [{ date: '2026-12-31', memo: '大晦日' }],
        );
        expect(calendarService.putDates).toHaveBeenNthCalledWith(
            3,
            'H2',
            expect.any(Array),
            [{ date: '2027-12-31', memo: '大晦日' }],
        );
    });

    it('409（読んだあとに変えられた）なら、読み直して 1 回だけ送り直す', async () => {
        let h1Puts = 0;
        calendarService.putDates.mockImplementation((id: string) => {
            if (id === 'H1' && h1Puts++ === 0) {
                existingRows['H1'] = [
                    row('2026-12-31', '大晦日'),
                    row('2027-01-02', '別の人が足した'),
                ];
                return throwError(() => new HttpErrorResponse({ status: 409 }));
            }
            return of(undefined);
        });

        const result = await lastValueFrom(service.addHolidays(twoBatchPlan()));

        const h1 = calendarService.putDates.mock.calls.filter(
            (c) => c[0] === 'H1',
        );
        expect(h1).toHaveLength(2);
        expect(h1[1][1]).toContainEqual({
            date: '2027-01-02',
            memo: '別の人が足した',
        });
        expect(h1[1][2]).toContainEqual({
            date: '2027-01-02',
            memo: '別の人が足した',
        });
        expect(result.ok).toBe(true);
    });

    it('409 が続けば、送り直しは 1 回でやめて失敗で返す', async () => {
        calendarService.putDates.mockReturnValue(
            throwError(() => new HttpErrorResponse({ status: 409 })),
        );

        const result = await lastValueFrom(service.addHolidays(twoBatchPlan()));

        expect(calendarService.putDates).toHaveBeenCalledTimes(2);
        expect(result.ok).toBe(false);
    });

    it('途中で失敗したら止め、partial で返し、一覧を読み直す', async () => {
        const error = new HttpErrorResponse({ status: 422 });
        calendarService.putDates.mockImplementation((id: string) =>
            id === 'W1' ? throwError(() => error) : of(undefined),
        );

        const result = await lastValueFrom(service.addHolidays(twoBatchPlan()));

        expect(result).toEqual({ ok: false, error, partial: true });
        expect(calendarService.putDates.mock.calls.map((c) => c[0])).toEqual([
            'H1',
            'W1',
        ]);
        expect(calendarService.findHolidays).toHaveBeenCalledTimes(1);
    });

    it('最初の 1 本で失敗したら partial ではない', async () => {
        calendarService.putDates.mockReturnValue(
            throwError(() => new Error('x')),
        );

        const result = await lastValueFrom(service.addHolidays(twoBatchPlan()));

        expect(result).toMatchObject({ ok: false, partial: false });
    });

    it('消すときは平日ダイヤを先に送り、ほかの日と memo を残す', async () => {
        const holiday: HolidayDto = {
            date: '2026-12-31',
            memo: '大晦日',
            status: 'aligned',
            weekdayCalendarId: 'W1',
            holidayCalendarId: 'H1',
            weekdayRow: { calendarDateId: 'a', exceptionType: 2, memo: null },
            holidayRow: { calendarDateId: 'b', exceptionType: 1, memo: null },
        };
        existingRows['W1'] = [
            row('2026-12-31', '大晦日'),
            row('2026-05-03', 'x'),
        ];

        const result = await lastValueFrom(service.removeHoliday(holiday));

        expect(result).toEqual({ ok: true, count: 1 });
        expect(calendarService.putDates.mock.calls.map((c) => c[0])).toEqual([
            'W1',
            'H1',
        ]);
        expect(calendarService.putDates).toHaveBeenNthCalledWith(
            1,
            'W1',
            [{ date: '2026-05-03', memo: 'x' }],
            expect.any(Array),
        );
        expect(calendarService.putDates).toHaveBeenNthCalledWith(
            2,
            'H1',
            [],
            expect.any(Array),
        );
    });

    it('そろえるは欠けている側のダイヤに足す', async () => {
        const holiday: HolidayDto = {
            date: '2027-01-01',
            memo: '元日',
            status: 'weekday-only',
            weekdayCalendarId: 'W1',
            holidayCalendarId: 'H1',
            weekdayRow: { calendarDateId: 'a', exceptionType: 2, memo: '元日' },
            holidayRow: null,
        };

        const result = await lastValueFrom(service.alignHoliday(holiday));

        expect(result).toEqual({ ok: true, count: 1 });
        expect(calendarService.putDates).toHaveBeenCalledWith(
            'H1',
            [
                { date: '2026-12-31', memo: '大晦日' },
                { date: '2027-01-01', memo: '元日' },
            ],
            expect.any(Array),
        );
    });

    it('相手のダイヤが無ければ、そろえるは何も書かずに失敗で返す', async () => {
        const holiday: HolidayDto = {
            date: '2027-01-01',
            memo: '元日',
            status: 'weekday-only',
            weekdayCalendarId: 'W1',
            holidayCalendarId: null,
            weekdayRow: { calendarDateId: 'a', exceptionType: 2, memo: '元日' },
            holidayRow: null,
        };

        const result = await lastValueFrom(service.alignHoliday(holiday));

        expect(result).toMatchObject({ ok: false, partial: false });
        expect(calendarService.putDates).not.toHaveBeenCalled();
    });

    it('幅は両端を含めて数え、1096 日までは確かめ、1097 日は取らない', async () => {
        TestBed.inject(AdminHolidaysStore).setLoaded([], regulars);
        // 2027-01-01〜2029-12-31 は両端を含めて 1096 日
        const within = await lastValueFrom(
            service.previewAdditions([
                { date: '2027-01-01', memo: null },
                { date: '2029-12-31', memo: null },
            ]),
        );
        expect(within).not.toBe('range-too-wide');
        expect(calendarService.findHolidays).toHaveBeenCalledTimes(1);

        // 2027-01-01〜2030-01-01 は 1097 日
        const over = await lastValueFrom(
            service.previewAdditions([
                { date: '2027-01-01', memo: null },
                { date: '2030-01-01', memo: null },
            ]),
        );
        expect(over).toBe('range-too-wide');
        expect(calendarService.findHolidays).toHaveBeenCalledTimes(1);
    });

    it('幅が 1096 日を超える貼り付けは確かめの取得を呼ばない', async () => {
        const result = await lastValueFrom(
            service.previewAdditions([
                { date: '2027-01-01', memo: null },
                { date: '2030-01-03', memo: null },
            ]),
        );

        expect(result).toBe('range-too-wide');
        expect(calendarService.findHolidays).not.toHaveBeenCalled();
    });

    it('確かめでは最小〜最大の日で祝日を取り、ダイヤの日付が 1000 を超えるか調べる', async () => {
        TestBed.inject(AdminHolidaysStore).setLoaded([], regulars);
        existingRows['H1'] = Array.from({ length: 1000 }, (_, i) =>
            row(`2000-01-01#${i}`, null),
        );

        const result = await lastValueFrom(
            service.previewAdditions([{ date: '2027-01-01', memo: '元日' }]),
        );

        expect(calendarService.findHolidays).toHaveBeenCalledWith({
            from: '2027-01-01',
            to: '2027-01-01',
        });
        expect(result).toMatchObject({ overLimit: true });
    });
});
