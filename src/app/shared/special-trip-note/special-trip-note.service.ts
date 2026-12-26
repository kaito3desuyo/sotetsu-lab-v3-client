import { isPlatformServer } from '@angular/common';
import {
    inject,
    Injectable,
    makeStateKey,
    PLATFORM_ID,
    TransferState,
} from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { transferredToday } from 'src/app/core/ssr/transferred-today';
import { buildRunsOn } from 'src/app/core/utils/regular-calendar-runs-on';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import {
    buildCalendarOperationScope,
    CalendarOperationScope,
} from '../pick-trip-operation-list.util';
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
    readonly #operationService = inject(OperationService);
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
     * 開いた定期ダイヤと、そこに結んだ臨時ダイヤそれぞれの運用を取り、列車ごとに運用の行を選ぶ範囲にする。
     * 臨時ダイヤの列車は臨時の運用、それ以外は開いた定期ダイヤの運用を読むため。
     * 開いた定期ダイヤの運用は臨時の一覧（context$）を待たずに取り始め、臨時の運用だけ一覧が届いてから取る。
     * 1 つのダイヤの運用が取れなかったときは、そのダイヤは空として扱う（先頭の行を使う）。
     *
     * specialId（臨時ダイヤ S の日）を渡すと、S の日に有効な運用だけを 1 回取り
     * （`asSpecial`）、開いた定期ダイヤと S の両方をその運用に結ぶ。ほかの臨時の運用は取らない。
     * 呼び出し側は文脈の取得を context$ の購読に頼るので、S のときも context$ を購読する。
     */
    fetchOperationScope(
        openCalendarId: string,
        context$: Observable<SpecialTripContext | null>,
        specialId: string | null = null,
    ): Observable<CalendarOperationScope> {
        if (specialId) {
            // 文脈（◆ と注記）は呼び出し側が context$ の購読で store に入れる。
            // S のときも取り損ねないよう、運用と一緒に必ず購読する（結果は使わない）
            const operations$ = this.#operationService
                .findManyByCalendarId({
                    calendarId: openCalendarId,
                    asSpecial: specialId,
                })
                .pipe(catchError(() => of([])));
            return forkJoin([operations$, context$]).pipe(
                map(([list]) => {
                    const scope = buildCalendarOperationScope(
                        openCalendarId,
                        new Map([[openCalendarId, list]]),
                    );
                    const ids = scope.idsByCalendarId.get(openCalendarId);
                    return ids
                        ? {
                              ...scope,
                              idsByCalendarId: new Map([
                                  [openCalendarId, ids],
                                  [specialId, ids],
                              ]),
                          }
                        : scope;
                }),
            );
        }
        const operationsOf = (calendarId: string) =>
            this.#operationService
                .findManyByCalendarId({ calendarId })
                .pipe(catchError(() => of([])));
        const specials$ = context$.pipe(
            switchMap((context) => {
                const ids =
                    context?.openCalendarId === openCalendarId
                        ? context.specials.map((s) => s.calendarId)
                        : [];
                if (ids.length === 0) {
                    return of({ ids, lists: [] });
                }
                return forkJoin(ids.map(operationsOf)).pipe(
                    map((lists) => ({ ids, lists })),
                );
            }),
        );
        return forkJoin([operationsOf(openCalendarId), specials$]).pipe(
            map(([open, { ids, lists }]) =>
                buildCalendarOperationScope(
                    openCalendarId,
                    new Map([
                        [openCalendarId, open],
                        ...ids.map((id, i) => [id, lists[i]] as const),
                    ]),
                ),
            ),
        );
    }

    /** 「今年」の判定に使う今日。サーバーで決めた日付をブラウザの最初の 1 回が使う（core/ssr/transferred-today.ts） */
    #today(): string {
        return transferredToday(this.#transferState, this.#isServer, TODAY_KEY);
    }
}
