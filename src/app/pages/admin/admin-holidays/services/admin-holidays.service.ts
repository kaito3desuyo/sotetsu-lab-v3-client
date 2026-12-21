import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { AdminHolidaysStore } from '../stores/admin-holidays.store';

export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 祝日の管理画面の取得。選んだ年の祝日と、定期ダイヤの一覧を取る。 */
@Injectable()
export class AdminHolidaysService {
    readonly #store = inject(AdminHolidaysStore);
    readonly #calendarService = inject(CalendarService);

    fetch(): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        const year = this.#store.year();
        this.#store.enableLoading();
        return forkJoin([
            this.#calendarService.findHolidays({
                from: `${year}-01-01`,
                to: `${year}-12-31`,
            }),
            this.#calendarService.findManyRegular(),
        ]).pipe(
            map(([holidays, regulars]): FetchResult => {
                if (!this.#store.isLatestFetch(seq)) return 'stale';
                this.#store.setLoaded(holidays, regulars);
                return 'loaded';
            }),
            catchError((error: unknown) => {
                console.error(error);
                if (!this.#store.isLatestFetch(seq))
                    return of('stale' as const);
                this.#store.setLoadError();
                return of('failed' as const);
            }),
            finalize(() => this.#store.disableLoading()),
        );
    }
}
