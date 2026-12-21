import { Injectable, inject } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, finalize, map, switchMap } from 'rxjs/operators';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { AdminRegularTimetableDetailStore } from '../stores/admin-regular-timetable-detail.store';
import {
    findPreviousCalendar,
    sortOperations,
} from '../utils/previous-calendar-diff.util';

export type FetchResult = 'loaded' | 'notFound' | 'failed' | 'stale';

const UUID_PATTERN =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 定期ダイヤ 1 つの運用の取得 */
@Injectable()
export class AdminRegularTimetableDetailService {
    readonly #store = inject(AdminRegularTimetableDetailStore);
    readonly #calendarService = inject(CalendarService);
    readonly #operationService = inject(OperationService);

    fetch(calendarId: string): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.setSelected([]);
        if (!UUID_PATTERN.test(calendarId)) {
            this.#store.setNotFound();
            return of('notFound');
        }
        this.#store.enableLoading();
        return this.#calendarService.findManyRegular().pipe(
            switchMap((rows): Observable<FetchResult> => {
                const calendar = rows.find((r) => r.calendarId === calendarId);
                if (!calendar) {
                    if (!this.#store.isLatestFetch(seq)) return of('stale');
                    this.#store.setNotFound();
                    return of('notFound');
                }
                const previous = findPreviousCalendar(rows, calendar);
                return forkJoin([
                    this.#operationService.findManyByCalendarId({
                        calendarId,
                        forceReload: true,
                    }),
                    previous
                        ? this.#operationService.findManyByCalendarId({
                              calendarId: previous.calendarId,
                              forceReload: true,
                          })
                        : of([]),
                ]).pipe(
                    map(([current, prev]): FetchResult => {
                        if (!this.#store.isLatestFetch(seq)) return 'stale';
                        this.#store.setLoaded({
                            calendar,
                            previous,
                            operations: sortOperations(current),
                            previousNumbers: prev.map((o) => o.operationNumber),
                        });
                        return 'loaded';
                    }),
                );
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
