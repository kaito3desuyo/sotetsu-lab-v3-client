import { Injectable, inject } from '@angular/core';
import { Observable, forkJoin, from, of, throwError } from 'rxjs';
import {
    catchError,
    concatMap,
    finalize,
    map,
    switchMap,
    tap,
    toArray,
} from 'rxjs/operators';
import { FetchError } from 'src/app/core/classes/custom-error';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDateDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-date-details.dto';
import {
    HolidayDto,
    PutCalendarDateDto,
} from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { AdminHolidaysStore } from '../stores/admin-holidays.store';
import { HolidayLine } from '../utils/parse-holiday-lines.util';
import {
    HolidayAdditionPlan,
    MAX_CALENDAR_DATES,
    mergeDates,
    planHolidayAdditions,
    planHolidayAlign,
    planHolidayRemoval,
    removeDates,
    toPut,
} from '../utils/plan-holiday-writes.util';

export type FetchResult = 'loaded' | 'failed' | 'stale';

export type HolidayWriteResult =
    | { ok: true; count: number }
    | { ok: false; error: unknown; partial: boolean };

/** 確かめの結果。`overLimit` は、足すと 1 つのダイヤの日付が API の上限を超えること */
export type HolidayAdditionPreview = HolidayAdditionPlan & {
    overLimit: boolean;
};

/** 貼り付けた日の最小〜最大の幅の上限（日）。祝日の取得 API の上限と同じ */
export const MAX_PREVIEW_RANGE_DAYS = 1096;

/** 書き込みの 1 段。そのダイヤの今の日付を読んでから、足す日・消す日を反映した一覧を PUT する */
interface WriteStep {
    calendarId: string;
    add?: PutCalendarDateDto[];
    remove?: string[];
}

function daysBetween(from: string, to: string): number {
    return Math.round(
        (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
            86_400_000,
    );
}

/** 祝日の管理画面の取得。選んだ年の祝日と、定期ダイヤの一覧を取る。 */
@Injectable()
export class AdminHolidaysService {
    readonly #store = inject(AdminHolidaysStore);
    readonly #calendarService = inject(CalendarService);
    readonly #calendarDateService = inject(CalendarDateService);

    /** 年の祝日を取る。年は取得に成功してから確定するので、失敗したら見出しと一覧は前の年のまま */
    fetch(year: number = this.#store.year()): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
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
                this.#store.setLoaded(holidays, regulars, year);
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

    /**
     * 貼り付けた日を足したときの計画を出す。最小〜最大の日で祝日を取って突き合わせ、
     * 足すダイヤの今の日付を読んで、上限を超えないかも調べる。幅が広すぎれば取らずに 'range-too-wide'
     */
    previewAdditions(
        entries: HolidayLine[],
    ): Observable<HolidayAdditionPreview | 'range-too-wide'> {
        const regulars = this.#store.regulars();
        if (entries.length === 0) {
            return of({
                ...planHolidayAdditions([], regulars, []),
                overLimit: false,
            });
        }
        const first = entries[0].date;
        const last = entries[entries.length - 1].date;
        // 両端を含めて数える（API の IsPeriodWithin と同じ）
        if (daysBetween(first, last) + 1 > MAX_PREVIEW_RANGE_DAYS) {
            return of('range-too-wide' as const);
        }
        return this.#calendarService
            .findHolidays({ from: first, to: last })
            .pipe(
                switchMap((existing) => {
                    const plan = planHolidayAdditions(
                        entries,
                        regulars,
                        existing,
                    );
                    const adds = new Map<string, PutCalendarDateDto[]>();
                    for (const b of plan.batches) {
                        adds.set(b.pair.holiday.calendarId, [
                            ...(adds.get(b.pair.holiday.calendarId) ?? []),
                            ...b.holidayDates,
                        ]);
                        adds.set(b.pair.weekday.calendarId, [
                            ...(adds.get(b.pair.weekday.calendarId) ?? []),
                            ...b.weekdayDates,
                        ]);
                    }
                    if (adds.size === 0) {
                        return of({ ...plan, overLimit: false });
                    }
                    return forkJoin(
                        [...adds].map(([calendarId, add]) =>
                            this.#calendarDateService
                                .findAllByCalendarId(calendarId)
                                .pipe(
                                    map(
                                        (rows) =>
                                            mergeDates(rows, add).length >
                                            MAX_CALENDAR_DATES,
                                    ),
                                ),
                        ),
                    ).pipe(
                        map((flags) => ({
                            ...plan,
                            overLimit: flags.some(Boolean),
                        })),
                    );
                }),
            );
    }

    /** 組ごとに、土休日ダイヤ → 平日ダイヤの順で足す */
    addHolidays(plan: HolidayAdditionPlan): Observable<HolidayWriteResult> {
        const steps: WriteStep[] = [];
        const dates = new Set<string>();
        for (const batch of plan.batches) {
            if (batch.holidayDates.length > 0) {
                steps.push({
                    calendarId: batch.pair.holiday.calendarId,
                    add: batch.holidayDates,
                });
            }
            if (batch.weekdayDates.length > 0) {
                steps.push({
                    calendarId: batch.pair.weekday.calendarId,
                    add: batch.weekdayDates,
                });
            }
            for (const d of [...batch.holidayDates, ...batch.weekdayDates]) {
                dates.add(d.date);
            }
        }
        return this.#execute(steps, dates.size);
    }

    /** 行のある側から消す。平日ダイヤを先にする */
    removeHoliday(holiday: HolidayDto): Observable<HolidayWriteResult> {
        return this.#execute(
            planHolidayRemoval(holiday).map((w) => ({
                calendarId: w.calendarId,
                remove: w.dates,
            })),
            1,
        );
    }

    /** 片側だけの日を、欠けている側に足してそろえる。足す先のダイヤが無ければ書かずに失敗で返す */
    alignHoliday(holiday: HolidayDto): Observable<HolidayWriteResult> {
        const write = planHolidayAlign(holiday);
        if (!write) {
            return of({
                ok: false,
                error: new Error('そろえる先のダイヤが見つかりません'),
                partial: false,
            });
        }
        return this.#execute(
            [{ calendarId: write.calendarId, add: write.dates }],
            1,
        );
    }

    /**
     * 段を順に実行する。失敗した所で止め、それより前に 1 本でも書けていれば partial。
     * 成功でも失敗でも最後に一覧を読み直す
     */
    #execute(
        steps: WriteStep[],
        count: number,
    ): Observable<HolidayWriteResult> {
        this.#store.setSaving(true);
        let written = 0;
        return from(steps).pipe(
            concatMap((step) =>
                this.#writeStep(step).pipe(tap(() => written++)),
            ),
            toArray(),
            map((): HolidayWriteResult => ({ ok: true, count })),
            catchError((error: unknown) => {
                console.error(error);
                return of<HolidayWriteResult>({
                    ok: false,
                    error,
                    partial: written > 0,
                });
            }),
            switchMap((result) => this.fetch().pipe(map(() => result))),
            finalize(() => this.#store.setSaving(false)),
        );
    }

    /**
     * そのダイヤの今の日付を、キャッシュを使わずに全部読んでから、反映した一覧で置き換える。
     * 読んだ一覧も送り、読んだあとに別の人が書いていれば api は 409 で断る（ADR-0033）。
     * 409 なら 1 回だけ読み直して送り直す（足す・消すは読んだ一覧に当て直せば済む）
     */
    #writeStep(step: WriteStep): Observable<void> {
        const once = (): Observable<void> =>
            this.#calendarDateService
                .findAllByCalendarId(step.calendarId)
                .pipe(
                    switchMap((rows: CalendarDateDetailsDto[]) =>
                        this.#calendarService.putDates(
                            step.calendarId,
                            step.remove
                                ? removeDates(rows, step.remove)
                                : mergeDates(rows, step.add ?? []),
                            toPut(rows),
                        ),
                    ),
                );
        return once().pipe(
            catchError((error: unknown) =>
                error instanceof FetchError && error.statusCode === 409
                    ? once()
                    : throwError(() => error),
            ),
        );
    }
}
