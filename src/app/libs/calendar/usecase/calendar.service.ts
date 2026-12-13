import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { CalendarQuery } from '../infrastructure/queries/calendar.query';
import { ActiveCalendarDto } from './dtos/active-calendar.dto';
import { CalendarDetailsDto } from './dtos/calendar-details.dto';

@Injectable({ providedIn: 'root' })
export class CalendarService {
    readonly #calendarQuery = inject(CalendarQuery);

    findMany(params?: {
        serviceName?: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto[]> {
        return this.#calendarQuery.findMany(params);
    }

    findOne(params: {
        calendarId: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto | null> {
        return this.#calendarQuery.findOne(params);
    }

    findOneBySpecificDate(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<CalendarDetailsDto | null> {
        return this.#calendarQuery.findOneBySpecificDate(params);
    }

    findManyActive(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<ActiveCalendarDto[]> {
        return this.#calendarQuery.findManyActive(params);
    }
}
