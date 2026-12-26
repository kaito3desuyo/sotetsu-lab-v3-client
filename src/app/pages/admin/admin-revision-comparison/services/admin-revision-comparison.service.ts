import { Injectable, inject } from '@angular/core';
import {
    AsyncSubject,
    Observable,
    defer,
    forkJoin,
    of,
    throwError,
} from 'rxjs';
import {
    catchError,
    defaultIfEmpty,
    finalize,
    map,
    switchMap,
    take,
} from 'rxjs/operators';
import { FetchError } from 'src/app/core/classes/custom-error';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { RevisionGroupDto } from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripBlockWithTripsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { sortOperations } from '../../admin-regular-timetable-detail/utils/previous-calendar-diff.util';
import { AdminRevisionComparisonStore } from '../stores/admin-revision-comparison.store';
import {
    nextRemainingKey,
    RevisionRow,
    unresolvedTrips,
} from '../utils/revision-rows.util';

/** loaded は取れて反映した、stale は取っている間に新しい取得が始まり捨てた、failed は取れなかった */
export type FetchResult = 'loaded' | 'notFound' | 'failed' | 'stale';

type WriteKind = 'copy' | 'dismiss' | 'restore';

const LOCKED_ERROR = new Error(
    '保存中か、一覧が古いため書き込めません。再読み込みしてください',
);

/** 行に出す時刻のために取る、新しいダイヤのグループの id（前のグループは含めない） */
function counterpartIds(row: RevisionRow): string[] {
    if (row.status === 'added') return [row.trip.tripBlockId];
    const ids = new Set<string>();
    for (const pair of row.group.trips) {
        if (
            pair.current !== null &&
            pair.current.tripBlockId !== row.group.tripBlockId
        ) {
            ids.add(pair.current.tripBlockId);
        }
    }
    return [...ids];
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
    return a.length === b.length && a.every((id) => b.includes(id));
}

/** 前のダイヤとの照合ページの取得と書き込み */
@Injectable()
export class AdminRevisionComparisonService {
    readonly #store = inject(AdminRevisionComparisonStore);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #calendarService = inject(CalendarService);
    readonly #operationService = inject(OperationService);

    /**
     * ダイヤの一覧・照合・運用を取り、ストアに置く。条件（setCondition）を先に置いてから呼ぶ。
     * 運用だけが取れなかったときは、運用を空にして照合は置く
     */
    fetch(calendarId: string, tripDirection: number): Observable<FetchResult> {
        return defer(() => {
            const seq = this.#store.nextFetchSeq();
            const comparisonSeq = this.#store.nextComparisonSeq();
            this.#store.enableLoading();
            return this.#calendarService.findManyRegular().pipe(
                switchMap((rows): Observable<FetchResult> => {
                    const calendars = rows
                        .filter((r) => r.dayPattern !== 'other')
                        .sort((a, b) =>
                            a.startDate < b.startDate
                                ? 1
                                : a.startDate > b.startDate
                                  ? -1
                                  : 0,
                        );
                    const calendar = calendars.find(
                        (r) => r.calendarId === calendarId,
                    );
                    if (!calendar) {
                        if (!this.#store.isLatestFetch(seq)) return of('stale');
                        this.#store.setCalendars(calendars);
                        return of('notFound');
                    }
                    // 新しいダイヤの運用は照合と並べて取る。前のダイヤは API が選ぶので、照合が届いてから取る
                    return forkJoin({
                        comparison:
                            this.#tripBlockService.findRevisionComparison({
                                calendarId,
                                tripDirection,
                            }),
                        operations: this.#fetchOperations(calendarId),
                    }).pipe(
                        switchMap(({ comparison, operations }) =>
                            this.#fetchOperations(
                                comparison.previousCalendar?.calendarId ?? null,
                            ).pipe(
                                map((previousOperations) => ({
                                    comparison,
                                    operations,
                                    previousOperations,
                                })),
                            ),
                        ),
                        map(
                            ({
                                comparison,
                                operations,
                                previousOperations,
                            }): FetchResult => {
                                if (!this.#store.isLatestFetch(seq)) {
                                    return 'stale';
                                }
                                this.#store.setCalendars(calendars);
                                this.#store.setOperations({
                                    operations: sortOperations(operations),
                                    previousOperationNumbers:
                                        Object.fromEntries(
                                            previousOperations.map((o) => [
                                                o.operationId,
                                                o.operationNumber,
                                            ]),
                                        ),
                                });
                                // 取っている間に書き込みの取り直しが始まっていれば、そちらが新しい
                                if (
                                    this.#store.isLatestComparison(
                                        comparisonSeq,
                                    )
                                ) {
                                    this.#store.setComparison(comparison);
                                    this.#store.setStale(false);
                                    this.#syncOpen();
                                }
                                return 'loaded';
                            },
                        ),
                    );
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (!this.#store.isLatestFetch(seq)) {
                        return of<FetchResult>('stale');
                    }
                    // この取得に追い越された取り直しの結果は捨てられたかもしれず、出ている一覧が古いおそれがある
                    if (
                        this.#store.comparison() !== null &&
                        this.#store.isLatestComparison(comparisonSeq)
                    ) {
                        this.#store.setStale(true);
                    }
                    return of<FetchResult>('failed');
                }),
                finalize(() => this.#store.disableLoading()),
            );
        });
    }

    /** 行を開き、前のグループと相手の列車のグループの全駅の時刻を取る。待つ間に別の行を開いたら前の応答は捨てる */
    open(key: string): Observable<FetchResult> {
        return defer(() => {
            const row = this.#store.rows().find((r) => r.key === key);
            if (!row) return of<FetchResult>('notFound');
            const ids = counterpartIds(row);
            const seq = this.#store.nextOpenSeq();
            this.#store.startOpen(key, ids);
            const previous$: Observable<TripBlockWithTripsDto | null> =
                row.status === 'added'
                    ? of(null)
                    : this.#tripBlockService.findOneByIdFresh(
                          row.group.tripBlockId,
                      );
            // forkJoin([]) は何も流さずに終わるので、空のときは分ける
            const current$: Observable<(TripBlockWithTripsDto | null)[]> =
                ids.length === 0
                    ? of([])
                    : forkJoin(
                          ids.map((id) =>
                              this.#tripBlockService.findOneByIdFresh(id),
                          ),
                      );
            return forkJoin({ previous: previous$, current: current$ }).pipe(
                map(({ previous, current }): FetchResult => {
                    if (!this.#store.isLatestOpen(seq)) return 'stale';
                    // 前のグループも相手のグループも、あるはずのものが無ければ、時刻がそろっていない
                    const incomplete =
                        (row.status !== 'added' && previous === null) ||
                        current.some((g) => g === null);
                    this.#store.setDetail(
                        {
                            key,
                            previous,
                            current: current.filter(
                                (g): g is TripBlockWithTripsDto => g !== null,
                            ),
                        },
                        incomplete,
                    );
                    return incomplete ? 'notFound' : 'loaded';
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (!this.#store.isLatestOpen(seq)) {
                        return of<FetchResult>('stale');
                    }
                    this.#store.setDetailError();
                    return of<FetchResult>('failed');
                }),
            );
        });
    }

    close(): void {
        this.#store.closeOpen();
    }

    /**
     * グループの未入力の列車を、新しいダイヤにそのまま入れる。運用は trip の id から選んだものを渡す
     * （選んでいなければ null）。行の時刻が出ていないときは書かない
     */
    copyAsSame(
        row: RevisionRow,
        operationIds: ReadonlyMap<string, string | null>,
    ): Observable<void> {
        return this.#write(row, 'copy', (calendarId, group) =>
            this.#tripBlockService.copyToRevision(group.tripBlockId, {
                calendarId,
                trips: unresolvedTrips(group).map((trip) => ({
                    tripId: trip.tripId,
                    operationId: operationIds.get(trip.tripId) ?? null,
                })),
            }),
        );
    }

    dismiss(row: RevisionRow): Observable<void> {
        return this.#write(row, 'dismiss', (calendarId, group) =>
            this.#calendarService.updateDismissedTrips(calendarId, {
                add: unresolvedTrips(group).map((trip) => trip.tripId),
                remove: [],
            }),
        );
    }

    restore(row: RevisionRow): Observable<void> {
        return this.#write(row, 'restore', (calendarId, group) =>
            this.#calendarService.updateDismissedTrips(calendarId, {
                add: [],
                remove: group.trips
                    .filter((pair) => pair.dismissed)
                    .map((pair) => pair.previous.tripId),
            }),
        );
    }

    /** そのダイヤの運用。取れなければ空（運用が無くても照合は使える）。calendarId が null なら取らない */
    #fetchOperations(
        calendarId: string | null,
    ): Observable<OperationDetailsDto[]> {
        if (calendarId === null) return of([]);
        return this.#operationService
            .findManyByCalendarId({ calendarId, forceReload: true })
            .pipe(
                catchError((error: unknown) => {
                    console.error(error);
                    return of([]);
                }),
            );
    }

    #refusal(row: RevisionRow, kind: WriteKind): Error | null {
        if (this.#store.writeLocked()) return LOCKED_ERROR;
        if (row.status === 'added') {
            return new Error('新しい列車は、ここから書き込めません');
        }
        if (kind === 'restore') {
            if (!row.group.trips.some((pair) => pair.dismissed)) {
                return new Error('対象外の列車がありません');
            }
        } else if (unresolvedTrips(row.group).length === 0) {
            return new Error('未入力の列車がありません');
        }
        const detail = this.#store.detail();
        if (kind === 'copy') {
            // 全駅の時刻が出る前や、前のグループが読めないときは、見ずに入れることになる
            if (
                detail?.key !== row.key ||
                detail.previous === null ||
                this.#store.detailError()
            ) {
                return new Error('時刻が出てから押してください');
            }
        } else if (
            this.#store.openKey() === row.key &&
            detail === null &&
            !this.#store.detailError()
        ) {
            // 相手のグループが変わり、時刻を取り直している間
            return new Error('時刻を取り直しています。少し待ってください');
        }
        return null;
    }

    /**
     * 書き込みの応答のあと、次の行を開き、照合を取り直す。応答からあとは購読している人に頼らず進める
     * （呼び出し側が購読をやめても、saving は終わり、取り直しは済む）。
     * 返す Observable は、取り直しが済んでから 1 回流して完了する。取り直しだけの失敗は成功として返す。
     * 書き込み中にダイヤや向きが変わっていたら、新しい条件には何も触れない
     */
    #write(
        row: RevisionRow,
        kind: WriteKind,
        request: (
            calendarId: string,
            group: RevisionGroupDto,
        ) => Observable<void>,
    ): Observable<void> {
        return defer(() => {
            const calendarId = this.#store.calendarId();
            const refusal = this.#refusal(row, kind);
            if (refusal !== null || row.status === 'added' || !calendarId) {
                return throwError(
                    () => refusal ?? new Error('ダイヤが選ばれていません'),
                );
            }
            const tripDirection = this.#store.tripDirection();
            const epoch = this.#store.conditionEpoch();
            const isSameCondition = (): boolean =>
                this.#store.conditionEpoch() === epoch;
            const result = new AsyncSubject<void>();
            const done = (): void => {
                result.next();
                result.complete();
            };

            this.#store.setSaving(true);
            request(calendarId, row.group)
                .pipe(take(1), defaultIfEmpty(undefined as void))
                .subscribe({
                    next: () => {
                        this.#store.setSaving(false);
                        if (!isSameCondition()) {
                            done();
                            return;
                        }
                        if (kind !== 'restore') this.#openNext(row);
                        this.#refetch(calendarId, tripDirection).subscribe({
                            complete: done,
                        });
                    },
                    error: (error: unknown) => {
                        this.#store.setSaving(false);
                        if (
                            error instanceof FetchError &&
                            error.statusCode === 409 &&
                            isSameCondition()
                        ) {
                            // ほかの人が先に入れた。見えている一覧を直してから知らせる
                            this.#refetch(calendarId, tripDirection).subscribe({
                                complete: () => result.error(error),
                            });
                            return;
                        }
                        result.error(error);
                    },
                });
            return result;
        });
    }

    /**
     * 書いた行の次の「残り」を、応答の直後に開く（取り直しを待たない）。無ければ書いた行を閉じる。
     * 書いている間にほかの行を開いていたら、その行のままにする
     */
    #openNext(row: RevisionRow): void {
        if (this.#store.openKey() !== row.key) return;
        const next = nextRemainingKey(this.#store.visibleRows(), row.key);
        if (next !== null) {
            this.open(next).subscribe();
        } else {
            this.#store.closeOpen();
        }
    }

    /**
     * 照合だけを取り直す（ダイヤの一覧や運用は取らない）。最後に始めた取り直しだけが反映され、
     * 失敗も最後のものだけが stale にする。失敗しても流れは成功で終わる
     */
    #refetch(calendarId: string, tripDirection: number): Observable<void> {
        return defer(() => {
            const seq = this.#store.nextComparisonSeq();
            return this.#tripBlockService
                .findRevisionComparison({ calendarId, tripDirection })
                .pipe(
                    map((comparison) => {
                        if (!this.#store.isLatestComparison(seq)) return;
                        this.#store.setComparison(comparison);
                        // 先の取り直しの失敗で立てた stale も、後の取り直しが成功すれば古くない
                        this.#store.setStale(false);
                        this.#syncOpen();
                    }),
                    catchError((error: unknown) => {
                        console.error(error);
                        if (this.#store.isLatestComparison(seq)) {
                            this.#store.setStale(true);
                        }
                        return of(undefined);
                    }),
                );
        });
    }

    /**
     * 照合を置き換えたあと、開いている行を合わせる。行が無くなっていれば閉じ、
     * 相手のグループが時刻を取ったときと違っていれば、時刻を取り直す
     */
    #syncOpen(): void {
        const key = this.#store.openKey();
        if (key === null) return;
        const row = this.#store.rows().find((r) => r.key === key);
        if (!row) {
            this.#store.closeOpen();
            return;
        }
        const opened = this.#store.openedIds();
        if (opened?.key === key && sameIds(opened.ids, counterpartIds(row))) {
            return;
        }
        this.open(key).subscribe();
    }
}
