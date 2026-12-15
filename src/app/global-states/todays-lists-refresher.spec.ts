import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { QueryInvalidator } from '../core/query-cache/query-invalidator';
import { FormationService } from '../libs/formation/usecase/formation.service';
import { ActiveCalendarDto } from '../libs/calendar/usecase/dtos/active-calendar.dto';
import { CalendarService } from '../libs/calendar/usecase/calendar.service';
import { OperationService } from '../libs/operation/usecase/operation.service';
import { TodaysCalendarListState } from './todays-calendar-list.state';
import { TodaysListsRefresher } from './todays-lists-refresher';

const calendar = (
    calendarId: string,
    kind: ActiveCalendarDto['kind'] = 'regular',
): ActiveCalendarDto => ({ calendarId, kind }) as ActiveCalendarDto;

describe('TodaysListsRefresher', () => {
    afterEach(() => {
        jest.useRealTimers();
    });

    it('4 時をまたいだ取り直しで、有効なダイヤの組が新しい日のものに替わる', async () => {
        const findManyActive = jest.fn((params: { date: string }) =>
            of(
                params.date === '2026-12-12'
                    ? [calendar('R1'), calendar('S1', 'special')]
                    : [calendar('R2'), calendar('C2', 'cancellable')],
            ),
        );
        TestBed.configureTestingModule({
            providers: [
                { provide: CalendarService, useValue: { findManyActive } },
                {
                    provide: OperationService,
                    useValue: { findManyActive: () => of([]) },
                },
                {
                    provide: FormationService,
                    useValue: { findManyBySpecificDate: () => of([]) },
                },
            ],
        });
        jest.useFakeTimers({ now: new Date('2026-12-13T03:00:00+09:00') });
        const state = TestBed.inject(TodaysCalendarListState);
        const refresher = TestBed.inject(TodaysListsRefresher);
        state.fetch().subscribe();
        expect(state.activeCalendarIds()).toEqual(['R1', 'S1']);

        const after = new Date('2026-12-13T04:00:00+09:00');
        jest.setSystemTime(after);
        expect(refresher.isStale(after)).toBe(true);
        expect(await refresher.refreshIfStale(after)).toBe(true);

        expect(state.activeCalendarIds()).toEqual(['C2', 'R2']);
        expect(state.todaysCalendarId()).toBe('R2');
        expect(refresher.isStale(after)).toBe(false);
    });

    it('timetable の失効で、今日のダイヤの組と運用を取り直す（sighting では取り直さない）', async () => {
        const calendars = [calendar('R1')];
        const findManyActive = jest.fn(() => of(calendars));
        const operationsFindManyActive = jest.fn(() => of([]));
        TestBed.configureTestingModule({
            providers: [
                { provide: CalendarService, useValue: { findManyActive } },
                {
                    provide: OperationService,
                    useValue: { findManyActive: operationsFindManyActive },
                },
                {
                    provide: FormationService,
                    useValue: { findManyBySpecificDate: () => of([]) },
                },
            ],
        });
        TestBed.inject(TodaysListsRefresher);
        const invalidator = TestBed.inject(QueryInvalidator);

        invalidator.invalidateLocal('sighting');
        expect(findManyActive).not.toHaveBeenCalled();

        invalidator.invalidateLocal('timetable');
        expect(findManyActive).toHaveBeenCalledTimes(1);
        await new Promise((resolve) => setTimeout(resolve));
        expect(operationsFindManyActive).toHaveBeenCalledTimes(1);
    });

    it('失効による取り直しは営業日を記録しない（4 時またぎの編成の取り直しを残す）', async () => {
        TestBed.configureTestingModule({
            providers: [
                {
                    provide: CalendarService,
                    useValue: { findManyActive: () => of([calendar('R1')]) },
                },
                {
                    provide: OperationService,
                    useValue: { findManyActive: () => of([]) },
                },
                {
                    provide: FormationService,
                    useValue: { findManyBySpecificDate: () => of([]) },
                },
            ],
        });
        jest.useFakeTimers({ now: new Date('2026-12-13T03:00:00+09:00') });
        const state = TestBed.inject(TodaysCalendarListState);
        const refresher = TestBed.inject(TodaysListsRefresher);
        state.fetch().subscribe();

        const after = new Date('2026-12-13T04:00:00+09:00');
        jest.setSystemTime(after);
        expect(await refresher.refreshTodaysSets()).toBe(true);

        expect(refresher.isStale(after)).toBe(true);
    });
});
