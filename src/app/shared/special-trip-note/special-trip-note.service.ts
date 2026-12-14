import { inject, Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { buildRunsOn } from 'src/app/core/utils/regular-calendar-runs-on';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import {
    buildSpecialTripContext,
    SpecialTripContext,
} from './special-trip-note.util';

/**
 * 開いた定期ダイヤに結んだ臨時の一覧と、定期ダイヤの運行日（calendar_dates）を取り、
 * 時刻表の ◆ と注記に要る文言にする。サーバーでも取るので、◆ と注記は HTML に入る。
 * 取れなかったときは null を返す（◆ と注記を出さないだけで、時刻表は止めない）。
 */
@Injectable({ providedIn: 'root' })
export class SpecialTripNoteService {
    readonly #calendarService = inject(CalendarService);
    readonly #calendarDateService = inject(CalendarDateService);

    fetchContext(
        calendar: CalendarDetailsDto,
    ): Observable<SpecialTripContext | null> {
        const { calendarId } = calendar;
        return this.#calendarService
            .findManySpecial({ parentCalendarId: calendarId })
            .pipe(
                switchMap((specials) => {
                    const dates = specials.flatMap((s) => s.operatingDates);
                    if (dates.length === 0) {
                        return of({ specials, rows: [] });
                    }
                    const sorted = [...dates].sort();
                    const from =
                        sorted[0] > calendar.startDate
                            ? sorted[0]
                            : calendar.startDate;
                    const last = sorted[sorted.length - 1];
                    const to =
                        calendar.endDate && calendar.endDate < last
                            ? calendar.endDate
                            : last;
                    if (from > to) return of({ specials, rows: [] });
                    return this.#calendarDateService
                        .findMany({ from, to, calendarId })
                        .pipe(map((rows) => ({ specials, rows })));
                }),
                map(({ specials, rows }) =>
                    buildSpecialTripContext({
                        openCalendarId: calendarId,
                        specials,
                        runsOn: buildRunsOn(calendar, rows),
                        today: railwayDateKey(),
                    }),
                ),
                catchError(() => of(null)),
            );
    }
}
