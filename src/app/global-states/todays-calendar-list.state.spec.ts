import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CalendarService } from '../libs/calendar/usecase/calendar.service';
import { ActiveCalendarDto } from '../libs/calendar/usecase/dtos/active-calendar.dto';
import { setTodaysCalendars } from './testing/set-todays-calendars';
import { TodaysCalendarListState } from './todays-calendar-list.state';

const calendar = (
    calendarId: string,
    kind: ActiveCalendarDto['kind'] = 'regular',
): ActiveCalendarDto =>
    ({ calendarId, calendarName: calendarId, kind }) as ActiveCalendarDto;

describe('TodaysCalendarListState', () => {
    let findManyActive: jest.Mock;
    let store: InstanceType<typeof TodaysCalendarListState>;

    beforeEach(() => {
        findManyActive = jest.fn();
        TestBed.configureTestingModule({
            providers: [
                {
                    provide: CalendarService,
                    useValue: { findManyActive },
                },
            ],
        });
        store = TestBed.inject(TodaysCalendarListState);
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('取る前は今日のダイヤが無い', () => {
        expect(store.todaysCalendarId()).toBeUndefined();
        expect(store.todaysCalendarIds()).toEqual([]);
    });

    it('取ると今日のダイヤの ID が読める', () => {
        findManyActive.mockReturnValue(of([calendar('today')]));

        store.fetch().subscribe();

        expect(store.todaysCalendarId()).toBe('today');
        expect(store.todaysCalendarIds()).toEqual(['today']);
    });

    it('定期・臨時・運休日つきが返る日は、今日のダイヤは定期、有効なダイヤは昇順の全部', () => {
        findManyActive.mockReturnValue(
            of([
                calendar('R'),
                calendar('S', 'special'),
                calendar('C', 'cancellable'),
            ]),
        );

        store.fetch().subscribe();

        expect(store.todaysCalendarId()).toBe('R');
        expect(store.todaysCalendarIds()).toEqual(['R']);
        expect(store.activeCalendarIds()).toEqual(['C', 'R', 'S']);
    });

    it('臨時が 1 つの日は todaysSpecials にその臨時を持ち、todaysSelection はその臨時の組', () => {
        const special = {
            ...calendar('S', 'special'),
            parentCalendarIds: ['R'],
        } as ActiveCalendarDto;
        findManyActive.mockReturnValue(
            of([calendar('R'), special, calendar('C', 'cancellable')]),
        );

        store.fetch().subscribe();

        expect(store.todaysSpecials()).toEqual([special]);
        expect(store.todaysSelection()).toEqual({
            calendarId: 'R',
            specialId: 'S',
        });
    });

    it('臨時が無い日の todaysSelection は今日の定期ダイヤだけ。何も無ければ null', () => {
        findManyActive.mockReturnValue(of([calendar('R')]));
        store.fetch().subscribe();
        expect(store.todaysSpecials()).toEqual([]);
        expect(store.todaysSelection()).toEqual({
            calendarId: 'R',
            specialId: null,
        });

        findManyActive.mockReturnValue(of([]));
        store.fetch().subscribe();
        expect(store.todaysSelection()).toBeNull();
    });

    it('空配列が返る日は今日のダイヤが無い', () => {
        findManyActive.mockReturnValue(of([calendar('R')]));
        store.fetch().subscribe();
        findManyActive.mockReturnValue(of([]));

        store.fetch().subscribe();

        expect(store.todaysCalendarId()).toBeUndefined();
        expect(store.activeCalendarIds()).toEqual([]);
    });

    it('recordDate: false は営業日を記録しない', () => {
        findManyActive.mockReturnValue(of([calendar('R')]));

        store.fetch({ recordDate: false }).subscribe();

        expect(store.fetchedDate()).toBeNull();
    });

    it('取り直すと置き換わる', () => {
        findManyActive.mockReturnValue(of([calendar('a')]));
        store.fetch().subscribe();
        findManyActive.mockReturnValue(of([calendar('b')]));

        store.fetch().subscribe();

        expect(store.todaysCalendarIds()).toEqual(['b']);
    });

    it('複数あれば先頭を今日のダイヤとし、ID は渡した順のまま返す', () => {
        setTodaysCalendars(['c', 'a', 'b']);

        expect(store.todaysCalendarId()).toBe('c');
        expect(store.todaysCalendarIds()).toEqual(['c', 'a', 'b']);
    });

    it('鉄道日で今日の日付を渡す（4 時前は前日）。取るたびに今の時刻で決める', () => {
        findManyActive.mockReturnValue(of([calendar('today')]));
        jest.useFakeTimers({ now: new Date('2026-10-27T02:00:00+09:00') });

        store.fetch().subscribe();
        jest.setSystemTime(new Date('2026-10-27T05:00:00+09:00'));
        store.fetch().subscribe();

        expect(findManyActive.mock.calls).toEqual([
            [{ date: '2026-10-26' }],
            [{ date: '2026-10-27' }],
        ]);
    });

    it('取った営業日を覚え、4 時をまたいだら今日の一覧ではなくなる', () => {
        findManyActive.mockReturnValue(of([calendar('today')]));
        jest.useFakeTimers({ now: new Date('2026-11-07T10:00:00+09:00') });
        expect(store.isForToday()).toBe(true);

        store.fetch().subscribe();

        expect(store.isForToday(new Date('2026-11-08T03:59:00+09:00'))).toBe(
            true,
        );
        expect(store.isForToday(new Date('2026-11-08T04:00:00+09:00'))).toBe(
            false,
        );
    });
});
