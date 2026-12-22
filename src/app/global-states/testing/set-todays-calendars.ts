import { TestBed } from '@angular/core/testing';
import { patchState } from '@ngrx/signals';
import { setAllEntities } from '@ngrx/signals/entities';
import { unprotected } from '@ngrx/signals/testing';
import { ActiveCalendarDto } from '../../libs/calendar/usecase/dtos/active-calendar.dto';
import { TodaysCalendarListState } from '../todays-calendar-list.state';

/** spec 用: 本物の TodaysCalendarListState に「今日のダイヤ」を入れる（空なら今日のダイヤ無し） */
export function setTodaysCalendars(
    calendarIds: string[],
    activeCalendarIds: string[] = [...calendarIds].sort(),
    specials: ActiveCalendarDto[] = [],
): void {
    patchState(
        unprotected(TestBed.inject(TodaysCalendarListState)),
        setAllEntities(
            calendarIds.map(
                (calendarId) => ({ calendarId }) as ActiveCalendarDto,
            ),
            { selectId: (calendar: ActiveCalendarDto) => calendar.calendarId },
        ),
        { activeCalendarIds, todaysSpecials: specials },
    );
}
