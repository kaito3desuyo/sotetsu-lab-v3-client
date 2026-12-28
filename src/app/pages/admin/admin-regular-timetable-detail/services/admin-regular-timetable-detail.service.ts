import { Injectable, inject } from '@angular/core';
import { defer, forkJoin, Observable, of, throwError } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
import { FetchError } from 'src/app/core/classes/custom-error';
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

/** 取得中・取得の失敗のあとに書こうとしたとき（ボタンは止めてあるので、通常は通らない） */
const LOCKED_ERROR = new Error('一覧を再読み込みするまで書き込めません');

/** 定期ダイヤ 1 つの運用の取得 */
@Injectable()
export class AdminRegularTimetableDetailService {
    readonly #store = inject(AdminRegularTimetableDetailStore);
    readonly #calendarService = inject(CalendarService);
    readonly #operationService = inject(OperationService);
    readonly #notification = inject(NotificationService);

    fetch(calendarId: string): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.resetForCalendar(calendarId);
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
        if (this.#store.writeLocked()) return throwError(() => LOCKED_ERROR);
        return this.#write(
            calendarId,
            this.#calendarService.addOperations(calendarId, numbers),
        );
    }

    /**
     * 選んだ運用をまとめて消す。API は一覧の置き換えなので、直前に運用をキャッシュを使わずに
     * 読み直し、その一覧から選んだ分を除いて送る。読み直した一覧も送り、そのあとに別の人が
     * 変えていれば api が 409 で断るので、1 回だけ読み直して送り直す。読み直しに失敗したら書かない。
     * 成功したら運用を読み直して選択を空にする。失敗したら選択はそのまま
     */
    removeOperations(ids: string[]): Observable<void> {
        const calendarId = this.#store.calendar()?.calendarId;
        if (!calendarId) return of(undefined);
        if (this.#store.writeLocked()) return throwError(() => LOCKED_ERROR);
        const removing = new Set(ids);
        const once = (): Observable<void> =>
            defer(() =>
                this.#operationService.findManyByCalendarIdFresh(calendarId),
            ).pipe(
                switchMap((fresh) => {
                    const numbers = fresh.map((o) => o.operationNumber);
                    return this.#calendarService.putOperations(
                        calendarId,
                        fresh
                            .filter((o) => !removing.has(o.operationId))
                            .map((o) => o.operationNumber),
                        numbers,
                    );
                }),
            );
        return this.#write(
            calendarId,
            once().pipe(
                catchError((error: unknown) =>
                    error instanceof FetchError && error.statusCode === 409
                        ? once()
                        : throwError(() => error),
                ),
            ),
        );
    }

    /**
     * 書き込みのあと、運用を読み直す。読み直しの失敗は通知し、書き込みは成功として返す。
     * 読み直せなかったときは見えている一覧が古いので、再読み込みするまで書き込めなくする
     */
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
                            this.#store.setStale();
                            this.#notification.open(
                                '一覧を更新できませんでした。再読み込みしてください',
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
