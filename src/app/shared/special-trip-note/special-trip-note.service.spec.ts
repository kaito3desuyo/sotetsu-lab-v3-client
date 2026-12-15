import {
    PLATFORM_ID,
    Provider,
    TransferState,
    makeStateKey,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { SpecialTripNoteService } from './special-trip-note.service';

const weekdayCalendar = {
    calendarId: 'reg',
    serviceId: 's',
    calendarName: '平日',
    sunday: false,
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    startDate: '2026-03-01',
    endDate: null,
    createdAt: '',
    updatedAt: '',
};

const special = (
    partial: Partial<SpecialCalendarDetailsDto>,
): SpecialCalendarDetailsDto => ({
    calendarId: 'sp-1',
    serviceId: 's',
    calendarName: '花博臨',
    startDate: '2026-03-01',
    endDate: null,
    parentCalendarIds: ['reg'],
    operationMode: 'append',
    operatingDates: [],
    replacedTripIds: [],
    ...partial,
});

describe('SpecialTripNoteService', () => {
    const setup = (
        specials: () => ReturnType<CalendarService['findManySpecial']>,
        dates = jest.fn(() => of([] as never[])),
        extra: Provider[] = [],
    ) => {
        const findManySpecial = jest.fn(specials);
        TestBed.configureTestingModule({
            providers: [
                { provide: CalendarService, useValue: { findManySpecial } },
                { provide: CalendarDateService, useValue: { findMany: dates } },
                ...extra,
            ],
        });
        return {
            service: TestBed.inject(SpecialTripNoteService),
            findManySpecial,
            dates,
        };
    };

    afterEach(() => TestBed.resetTestingModule());

    it('開いた定期を親にした臨時を取り、定期の運行日（calendar_dates）で平日だけにして続きを見る', async () => {
        const { service, findManySpecial, dates } = setup(() =>
            of([
                // 2026-03-20 金・03-23 月。土日は定期が走らない
                special({
                    operatingDates: ['2026-03-20', '2026-03-21', '2026-03-23'],
                }),
            ]),
        );

        const context = await firstValueFrom(
            service.fetchContext(weekdayCalendar),
        );

        expect(findManySpecial).toHaveBeenCalledWith({
            parentCalendarId: 'reg',
        });
        expect(dates).toHaveBeenCalledWith({
            from: '2026-03-20',
            to: '2026-03-23',
            calendarId: 'reg',
        });
        expect(context?.specials[0].dates).toMatch(/3\/20〜3\/23$/);
    });

    it('calendar_dates の除外日は走らない日として扱う', async () => {
        const { service } = setup(
            () =>
                of([
                    special({
                        operationMode: 'replace',
                        replacedTripIds: ['t1'],
                        operatingDates: ['2026-03-19', '2026-03-20'],
                    }),
                ]),
            jest.fn(() =>
                of([
                    {
                        calendarDateId: 'x',
                        date: '2026-03-20',
                        exceptionType: 2,
                    },
                ] as never[]),
            ),
        );

        const context = await firstValueFrom(
            service.fetchContext(weekdayCalendar),
        );

        expect(context?.cancelDates).toMatch(/3\/19$/);
    });

    it('臨時が無ければ calendar_dates は取らない', async () => {
        const { service, dates } = setup(() => of([]));

        const context = await firstValueFrom(
            service.fetchContext(weekdayCalendar),
        );

        expect(dates).not.toHaveBeenCalled();
        expect(context).toEqual({
            openCalendarId: 'reg',
            specials: [],
            cancelDates: null,
        });
    });

    it('取得に失敗したら null を返す（時刻表は止めない）', async () => {
        const { service } = setup(() => throwError(() => new Error('500')));

        expect(
            await firstValueFrom(service.fetchContext(weekdayCalendar)),
        ).toBeNull();
    });

    describe('年の判定に使う今日', () => {
        const KEY = makeStateKey<string>('special-trip-note-today');
        // 今日が 2026 年ならば 2026/12/31 は年なし、2027 年ならば年あり
        const specials = () =>
            of([special({ operatingDates: ['2026-12-31'] })]);

        beforeEach(() => {
            jest.useFakeTimers();
        });
        afterEach(() => jest.useRealTimers());

        it('サーバーは今日を TransferState に積む', async () => {
            jest.setSystemTime(new Date('2026-12-31T12:00:00+09:00'));
            const { service } = setup(specials, undefined, [
                { provide: PLATFORM_ID, useValue: 'server' },
            ]);

            await firstValueFrom(service.fetchContext(weekdayCalendar));

            expect(TestBed.inject(TransferState).get(KEY, '')).toBe(
                '2026-12-31',
            );
        });

        it('ブラウザは最初の 1 回だけ、サーバーの今日で年を決める（日付が年をまたいでも HTML とそろう）', async () => {
            // ブラウザの鉄道日はもう 2027 年だが、サーバーは 2026-12-31 で描いた
            jest.setSystemTime(new Date('2027-01-01T05:00:00+09:00'));
            const { service } = setup(specials);
            TestBed.inject(TransferState).set(KEY, '2026-12-31');

            const first = await firstValueFrom(
                service.fetchContext(weekdayCalendar),
            );
            expect(first?.specials[0].dates).toBe('12/31');

            // 鍵は 1 回きり。次からはブラウザの今日で決める
            const second = await firstValueFrom(
                service.fetchContext(weekdayCalendar),
            );
            expect(second?.specials[0].dates).toBe('2026/12/31');
        });
    });
});
