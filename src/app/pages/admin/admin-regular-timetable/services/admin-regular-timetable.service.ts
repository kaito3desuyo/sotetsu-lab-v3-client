import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map } from 'rxjs/operators';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { AdminRegularTimetableStore } from '../stores/admin-regular-timetable.store';

export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 定期ダイヤの管理画面の取得。 */
@Injectable()
export class AdminRegularTimetableService {
    readonly #store = inject(AdminRegularTimetableStore);
    readonly #calendarService = inject(CalendarService);

    fetch(): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        return this.#calendarService.findManyRegular().pipe(
            map((rows): FetchResult => {
                if (!this.#store.isLatestFetch(seq)) return 'stale';
                this.#store.setLoaded(rows);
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
