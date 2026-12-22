import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { CalendarService } from '../libs/calendar/usecase/calendar.service';
import { SpecialCalendarDetailsDto } from '../libs/calendar/usecase/dtos/special-calendar-details.dto';
import { SpecialCalendarListState } from './special-calendar-list.state';

const special = (calendarId: string): SpecialCalendarDetailsDto =>
    ({ calendarId, calendarName: calendarId }) as SpecialCalendarDetailsDto;

describe('SpecialCalendarListState', () => {
    let findManySpecial: jest.Mock;
    let store: InstanceType<typeof SpecialCalendarListState>;

    beforeEach(() => {
        findManySpecial = jest.fn();
        TestBed.configureTestingModule({
            providers: [
                { provide: CalendarService, useValue: { findManySpecial } },
            ],
        });
        store = TestBed.inject(SpecialCalendarListState);
    });

    it('取る前は空', () => {
        expect(store.specials()).toEqual([]);
    });

    it('fetch のあと、届いた一覧が読める', () => {
        findManySpecial.mockReturnValue(of([special('a'), special('b')]));

        store.fetch().subscribe();

        expect(store.specials().map((s) => s.calendarId)).toEqual(['a', 'b']);
        expect(findManySpecial).toHaveBeenCalledTimes(1);
    });
});
