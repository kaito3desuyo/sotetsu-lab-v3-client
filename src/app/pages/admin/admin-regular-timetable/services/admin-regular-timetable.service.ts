import { Injectable, inject } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, finalize, map, switchMap, tap } from 'rxjs/operators';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import {
    CreateRevisionDto,
    RevisionResultDto,
} from 'src/app/libs/calendar/usecase/dtos/revision.dto';
import { AdminRegularTimetableStore } from '../stores/admin-regular-timetable.store';

export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 定期ダイヤの管理画面の取得。 */
@Injectable()
export class AdminRegularTimetableService {
    readonly #store = inject(AdminRegularTimetableStore);
    readonly #calendarService = inject(CalendarService);
    readonly #calendarListState = inject(CalendarListState);
    readonly #notification = inject(NotificationService);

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

    createRevision(body: CreateRevisionDto): Observable<RevisionResultDto> {
        return this.#write(this.#calendarService.createRevision(body));
    }

    moveRevision(startDate: string, to: string): Observable<RevisionResultDto> {
        return this.#write(this.#calendarService.moveRevision(startDate, to));
    }

    cancelRevision(startDate: string): Observable<void> {
        return this.#write(this.#calendarService.cancelRevision(startDate));
    }

    /** 書き込みのあと、一覧と全体のダイヤの一覧を読み直す。読み直しの失敗は通知だけで、書き込みは成功として返す */
    #write<T>(request: Observable<T>): Observable<T> {
        this.#store.setSaving(true);
        return request.pipe(
            switchMap((result) => this.#refresh().pipe(map(() => result))),
            finalize(() => this.#store.setSaving(false)),
        );
    }

    #refresh(): Observable<void> {
        return this.#calendarService.findManyRegular().pipe(
            tap((rows) => this.#store.setRows(rows)),
            switchMap(() => this.#calendarListState.fetch()),
            catchError((error: unknown) => {
                console.error(error);
                this.#notification.open(
                    '一覧を更新できませんでした。再読み込みしてください',
                    'OK',
                );
                return of(undefined);
            }),
        );
    }
}
