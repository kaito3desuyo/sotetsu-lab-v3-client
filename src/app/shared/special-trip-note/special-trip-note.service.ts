import { isPlatformServer } from '@angular/common';
import {
    inject,
    Injectable,
    makeStateKey,
    PLATFORM_ID,
    TransferState,
} from '@angular/core';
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

/** サーバーが年の判定に使った今日。ブラウザの最初の描画で同じ日付を使い、年の書き方を HTML とそろえる */
const TODAY_KEY = makeStateKey<string>('special-trip-note-today');

/**
 * 開いた定期ダイヤに結んだ臨時の一覧と、定期ダイヤの運行日（calendar_dates）を取り、
 * 時刻表の ◆ と注記に要る文言にする。サーバーでも取るので、◆ と注記は HTML に入る。
 * 取れなかったときは null を返す（◆ と注記を出さないだけで、時刻表は止めない）。
 */
@Injectable({ providedIn: 'root' })
export class SpecialTripNoteService {
    readonly #calendarService = inject(CalendarService);
    readonly #calendarDateService = inject(CalendarDateService);
    readonly #transferState = inject(TransferState);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));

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
                        today: this.#today(),
                    }),
                ),
                catchError(() => of(null)),
            );
    }

    /**
     * 「今年」の判定に使う今日。サーバーで決めた日付を TransferState に積み、ブラウザは最初の 1 回だけそれを使う。
     * 年の変わり目にサーバーとブラウザの日付が分かれても、描く年の書き方が食い違わない（hydration のずれを防ぐ）
     */
    #today(): string {
        if (this.#isServer) {
            const today = railwayDateKey();
            this.#transferState.set(TODAY_KEY, today);
            return today;
        }
        if (this.#transferState.hasKey(TODAY_KEY)) {
            const today = this.#transferState.get(TODAY_KEY, railwayDateKey());
            this.#transferState.remove(TODAY_KEY);
            return today;
        }
        return railwayDateKey();
    }
}
