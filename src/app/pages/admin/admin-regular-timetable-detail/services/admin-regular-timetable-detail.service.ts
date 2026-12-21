import { Injectable, inject } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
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
    readonly #notification = inject(NotificationService);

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

    /** 運用番号をまとめて足す。成功したら運用を読み直す */
    addOperations(numbers: string[]): Observable<OperationDetailsDto[]> {
        const calendarId = this.#store.calendar()?.calendarId;
        if (!calendarId) return of([]);
        return this.#write(
            calendarId,
            this.#calendarService.addOperations(calendarId, numbers),
        );
    }

    /**
     * 選んだ運用をまとめて消す。API は一覧の置き換えなので、今の番号から選んだ分を除いて送る。
     * 成功したら運用を読み直して選択を空にする。失敗したら選択はそのまま
     */
    removeOperations(ids: string[]): Observable<void> {
        const calendarId = this.#store.calendar()?.calendarId;
        if (!calendarId) return of(undefined);
        const removing = new Set(ids);
        const remaining = this.#store
            .operations()
            .filter((o) => !removing.has(o.operationId))
            .map((o) => o.operationNumber);
        return this.#write(
            calendarId,
            this.#calendarService.putOperations(calendarId, remaining),
        );
    }

    /** 書き込みのあと、運用を読み直す。読み直しの失敗は通知だけで、書き込みは成功として返す */
    #write<T>(calendarId: string, request: Observable<T>): Observable<T> {
        this.#store.setSaving(true);
        return request.pipe(
            switchMap((result) =>
                this.#operationService
                    .findManyByCalendarId({ calendarId, forceReload: true })
                    .pipe(
                        tap((operations) =>
                            this.#store.setOperations(
                                sortOperations(operations),
                            ),
                        ),
                        catchError((error: unknown) => {
                            console.error(error);
                            this.#notification.open(
                                '一覧の更新に失敗しました。再読み込みしてください',
                                'OK',
                            );
                            return of([]);
                        }),
                        map(() => result),
                    ),
            ),
            finalize(() => this.#store.setSaving(false)),
        );
    }
}
