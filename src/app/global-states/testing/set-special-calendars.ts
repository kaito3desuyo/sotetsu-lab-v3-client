import { TestBed } from '@angular/core/testing';
import { patchState } from '@ngrx/signals';
import { setAllEntities } from '@ngrx/signals/entities';
import { unprotected } from '@ngrx/signals/testing';
import { SpecialCalendarDetailsDto } from '../../libs/calendar/usecase/dtos/special-calendar-details.dto';
import { SpecialCalendarListState } from '../special-calendar-list.state';

/** spec 用: 本物の SpecialCalendarListState に臨時ダイヤを入れる。loaded は取れたかどうか（既定は取れた） */
export function setSpecialCalendars(
    specials: SpecialCalendarDetailsDto[],
    loaded = true,
): void {
    patchState(
        unprotected(TestBed.inject(SpecialCalendarListState)),
        setAllEntities(specials, {
            selectId: (calendar: SpecialCalendarDetailsDto) =>
                calendar.calendarId,
        }),
        { loaded },
    );
}
