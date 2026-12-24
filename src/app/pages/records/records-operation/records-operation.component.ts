import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    PLATFORM_ID,
    computed,
    effect,
    inject,
    linkedSignal,
    signal,
    untracked,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { buildHolidayNames } from 'src/app/core/utils/holiday-names.util';
import { shiftMonth } from '../shared/records-month.util';
import { RecordsOperationCalendarComponent } from './components/records-operation-calendar/records-operation-calendar.component';
import { RecordsOperationControlsComponent } from './components/records-operation-controls/records-operation-controls.component';
import { RecordsOperationRouteComponent } from './components/records-operation-route/records-operation-route.component';
import { RecordsOperationSummaryComponent } from './components/records-operation-summary/records-operation-summary.component';
import { RecordsOperationTypeDaysComponent } from './components/records-operation-type-days/records-operation-type-days.component';
import { RecordsOperationService } from './services/records-operation.service';
import { RecordsOperationStore } from './stores/records-operation.store';
import {
    buildNumberChoices,
    buildNumberDays,
    buildRouteRows,
    buildSpecialNumberDays,
    buildSpecialRouteRows,
    currentRevisionCalendars,
    findSpecialCandidateDates,
    numberMonthBounds,
    resolveDayCalendars,
    sortRouteRows,
} from './utils/number-calendar.util';
import { parseOperationMonth } from './utils/operation-calendar.util';
import {
    areAllSettled,
    buildBandSummary,
    buildMonthNumberDays,
    buildRouteCardRows,
    buildSummaryEntries,
    hasUnrecoveredError,
    isFirstMonthSettled,
    resolveOperationView,
    resolveTodayHasNumber,
    restrictToServiceDays,
} from './utils/operation-page.util';

/**
 * 運用の記録。運用番号・月（マトリクスパラメータ）から、運用の要約・行路・
 * 月の編成カレンダー・充当された形式の日数を出す。ダイヤでは分けず、月の各日のダイヤは client で決める。
 * 今日・今の月はブラウザの時計で決める。サーバーは今日を知らないので、枠だけ返して取得しない。
 */
@Component({
    selector: 'app-records-operation',
    templateUrl: './records-operation.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatProgressBarModule,
        ControlBandComponent,
        EmptyStateComponent,
        RecordsOperationCalendarComponent,
        RecordsOperationControlsComponent,
        RecordsOperationRouteComponent,
        RecordsOperationSummaryComponent,
        RecordsOperationTypeDaysComponent,
        SkeletonBarComponent,
    ],
})
export class RecordsOperationComponent {
    readonly #destroyRef = inject(DestroyRef);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #notification = inject(NotificationService);
    readonly #store = inject(RecordsOperationStore);
    readonly #service = inject(RecordsOperationService);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));
    readonly #calendarList = inject(CalendarListState);
    readonly #todaysCalendars = inject(TodaysCalendarListState);
    /** 運用の一覧・行路・要約を取りにいった印。失敗しても同じものを取り続けない（再読み込みで空にする） */
    readonly #requestedLists = new Set<string>();
    readonly #requestedTrips = new Set<string>();
    readonly #requestedSpecial = new Set<string>();
    #summaryRequestedFor: string | null = null;

    protected readonly stations = inject(RouteStationListState).stations;

    /** 現在時刻。ブラウザだけ 60 秒ごとに進める（サーバーは固定） */
    protected readonly now = signal(new Date());
    protected readonly operationNumber = signal<string | null>(null);
    readonly #monthParam = signal<string | undefined>(undefined);

    protected readonly today = computed(() => railwayDateKey(this.now()));
    protected readonly currentMonth = computed(() => this.today().slice(0, 7));
    protected readonly bounds = computed(() =>
        numberMonthBounds(this.#calendarList.calendars(), this.today()),
    );
    protected readonly month = computed(() =>
        parseOperationMonth(this.#monthParam(), this.bounds()),
    );
    protected readonly canGoPrev = computed(
        () => this.month() > this.bounds().min,
    );
    protected readonly canGoNext = computed(
        () => this.month() < this.bounds().max,
    );

    protected readonly isLoading = this.#store.isLoading;
    protected readonly band = viewChild.required(ControlBandComponent);

    /** 月のダイヤの日が（失敗も含めて）揃った月か */
    readonly #datesSettled = computed(
        () => this.#store.calendarDatesSettledMonth() === this.month(),
    );
    /** 月の各日のダイヤ。月を移る間は、次の月のダイヤの日が届くまで前の月の分を持つ（行路のカードを動かさない） */
    readonly #resolvedDayCalendars = computed(() =>
        this.#datesSettled()
            ? resolveDayCalendars({
                  month: this.month(),
                  calendars: this.#calendarList.calendars(),
                  calendarDates:
                      this.#store.calendarDatesMonth() === this.month()
                          ? this.#store.calendarDates()
                          : [],
              })
            : null,
    );
    /** ダイヤの日が取れた（失敗していない）月か。失敗した月は例外日が分からないので、日を薄くする判定に使わない */
    readonly #datesLoaded = computed(
        () => this.#store.calendarDatesMonth() === this.month(),
    );
    /** 臨時がありうる日（月のダイヤの日が取れた月だけ） */
    readonly #specialDates = computed(() =>
        this.#datesLoaded()
            ? findSpecialCandidateDates(
                  this.#calendarList.calendars(),
                  this.#store.calendarDates(),
              )
            : [],
    );
    readonly #specialSettled = computed(() =>
        areAllSettled(
            this.#specialDates(),
            this.#store.specialOperationsByDate(),
            this.#store.specialErrorDates(),
        ),
    );
    readonly #dayCalendars = linkedSignal<
        Record<string, string> | null,
        Record<string, string>
    >({
        source: this.#resolvedDayCalendars,
        computation: (resolved, previous) => resolved ?? previous?.value ?? {},
    });
    /** 月に出てくるダイヤ */
    readonly #monthCalendarIds = computed(() => [
        ...new Set(Object.values(this.#dayCalendars())),
    ]);
    /** 番号の候補になる、今の改正のダイヤ */
    readonly #currentCalendarIds = computed(() =>
        currentRevisionCalendars(
            this.#calendarList.calendars(),
            this.today(),
        ).map((c) => c.calendarId),
    );
    /** 番号の候補。URL の番号が今の改正に無くても、選んでいる番号として足す */
    protected readonly operations = computed(() => {
        const byCalendar = this.#store.operationsByCalendar();
        const choices = this.#currentCalendarIds().flatMap(
            (id) => byCalendar[id] ?? [],
        );
        const number = this.operationNumber();
        return buildNumberChoices(
            number ? [...choices, { operationNumber: number }] : choices,
        );
    });
    readonly #routeRows = computed(() => {
        const operationNumber = this.operationNumber();
        if (!operationNumber) return [];
        const rows = buildRouteRows({
            dayCalendars: this.#dayCalendars(),
            calendars: this.#calendarList.calendars(),
            operationsByCalendar: this.#store.operationsByCalendar(),
            operationNumber,
        });
        const calendars = this.#calendarList.calendars();
        return sortRouteRows(
            [
                ...rows,
                ...buildSpecialRouteRows({
                    specialOperationsByDate:
                        this.#store.specialOperationsByDate(),
                    dates: this.#specialDates(),
                    operationNumber,
                    existingOperationIds: rows.map(
                        (r) => r.operation.operationId,
                    ),
                }),
            ],
            calendars,
        );
    });
    protected readonly routeRows = computed(() =>
        buildRouteCardRows(this.#routeRows(), this.#store.tripsByOperation()),
    );
    /** 薄くする日。その日のダイヤにこの番号が無い日が false */
    protected readonly serviceDays = computed(() => {
        const operationNumber = this.operationNumber();
        const resolved = this.#resolvedDayCalendars();
        if (!operationNumber || !resolved || !this.#datesLoaded()) return {};
        // 臨時がありうる日は、その日の運用で引く
        const special = buildSpecialNumberDays(
            this.#store.specialOperationsByDate(),
            this.#specialDates(),
            operationNumber,
        );
        const specialCalendars = Object.fromEntries(
            Object.keys(special).map((date) => [date, 'special']),
        );
        return buildMonthNumberDays(
            this.month(),
            { ...resolved, ...specialCalendars },
            {
                ...buildNumberDays({
                    dayCalendars: resolved,
                    operationsByCalendar: this.#store.operationsByCalendar(),
                    operationNumber,
                }),
                ...special,
            },
        );
    });
    protected readonly holidays = computed(() =>
        this.#store.calendarDatesMonth() === this.month()
            ? buildHolidayNames(this.#store.calendarDates())
            : {},
    );

    /** ストアの月の目撃が、いま URL で見ている番号・月のものか（前の訪問の残りを出さない） */
    readonly #sightingsMatch = computed(() => {
        const target = this.#store.sightingsFor();
        return (
            !!target &&
            target.operationNumber === this.operationNumber() &&
            target.month === this.month()
        );
    });
    protected readonly sightingsByDate = computed(() =>
        this.#sightingsMatch() ? this.#store.sightingsByDate() : {},
    );
    /** カレンダーと同じ目撃から、その日のダイヤにこの番号が無い日を除いたもの（形式の日数・最後の目撃の元） */
    protected readonly typeDaysSightings = computed(() =>
        restrictToServiceDays(this.sightingsByDate(), this.serviceDays()),
    );
    protected readonly isMonthEmpty = computed(
        () =>
            this.#sightingsMatch() &&
            Object.keys(this.typeDaysSightings()).length === 0,
    );
    readonly #monthError = computed(
        () =>
            this.#store.operationNumber() === this.operationNumber() &&
            this.#store.month() === this.month() &&
            this.#store.loaded() &&
            this.#store.loadError(),
    );

    /**
     * 今日のダイヤ。今の月を見ているときは、月の日のダイヤから決める（4 時をまたいだら今日が替わる。
     * TodaysCalendarListState は取り直されない）。それ以外・まだ決まっていないときはそちら
     */
    readonly #todayCalendarIds = computed(() => {
        if (this.month() === this.currentMonth() && this.#datesLoaded()) {
            const id = this.#resolvedDayCalendars()?.[this.today()];
            if (id) return [id];
        }
        return this.#todaysCalendars.todaysCalendarIds();
    });
    readonly #todayHasNumber = computed(() => {
        const operationNumber = this.operationNumber();
        return operationNumber
            ? resolveTodayHasNumber({
                  todayCalendarIds: this.#todayCalendarIds(),
                  operationNumber,
                  operationsByCalendar: this.#store.operationsByCalendar(),
                  operationsErrorCalendars:
                      this.#store.operationsErrorCalendars(),
              })
            : 'unknown';
    });
    readonly #summarySettled = computed(
        () => this.#store.summaryFor() === this.operationNumber(),
    );
    protected readonly summaryError = computed(
        () => this.#summarySettled() && this.#store.summaryError(),
    );
    protected readonly summaryEntries = computed(() =>
        buildSummaryEntries({
            hasNumber: !!this.operationNumber(),
            todayHasNumber: this.#todayHasNumber() === 'yes',
            summarySettled:
                this.#summarySettled() && !this.#store.summaryError(),
            summary: this.#store.summary(),
            today: this.today(),
            sightingsByDate: this.typeDaysSightings(),
        }),
    );

    /** 運用の一覧がデータも無いまま失敗した、月に出てくるダイヤがあるか */
    readonly #listsError = computed(() =>
        hasUnrecoveredError(
            this.#monthCalendarIds(),
            this.#store.operationsByCalendar(),
            this.#store.operationsErrorCalendars(),
        ),
    );
    readonly #numberMissing = computed(
        () =>
            this.#datesSettled() &&
            this.#datesLoaded() &&
            this.#specialSettled() &&
            areAllSettled(
                this.#monthCalendarIds(),
                this.#store.operationsByCalendar(),
                this.#store.operationsErrorCalendars(),
            ) &&
            this.#routeRows().length === 0,
    );

    /**
     * 上のカードが、いま見ている番号の最初の月の分まで届いたか（失敗も届いたうちに入る）。
     * 届くまでカレンダーを出さず骨組みを出す。先にカレンダーを出すと、上にカードが
     * 後から入ってカレンダーが下へずれる。サーバーは取得しないので骨組みを描く
     */
    protected readonly topSettled = computed(() => {
        const operationNumber = this.operationNumber();
        if (!operationNumber) return false;
        // 番号を開いて最初の月が揃ったら印を持ち、同じ番号で月を移る間は骨組みに戻さない
        return this.#settledNumber() === operationNumber || this.#allSettled();
    });
    readonly #allSettled = computed(() =>
        isFirstMonthSettled({
            datesSettled: this.#datesSettled() && this.#specialSettled(),
            monthCalendarIds: this.#monthCalendarIds(),
            operationsByCalendar: this.#store.operationsByCalendar(),
            operationsErrorCalendars: this.#store.operationsErrorCalendars(),
            rowOperationIds: this.#routeRows().map(
                (row) => row.operation.operationId,
            ),
            tripsByOperation: this.#store.tripsByOperation(),
            tripsErrorOperations: this.#store.tripsErrorOperations(),
            todayHasNumber: this.#todayHasNumber(),
            summarySettled: this.#summarySettled(),
        }),
    );
    /** 最初の月が揃った運用番号。別の番号に移ると置き換わる */
    readonly #settledNumber = signal<string | null>(null);

    protected readonly view = computed(() =>
        resolveOperationView({
            operationNumber: this.operationNumber(),
            listsError: this.#listsError(),
            numberMissing: this.#numberMissing(),
            monthError: this.#monthError(),
        }),
    );
    protected readonly bandSummary = computed(() =>
        buildBandSummary(this.operationNumber(), this.month()),
    );

    constructor() {
        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const param = paramMap.get('operation_number')?.trim() || null;
                // 100 は列車を持たない運用なので、番号が無いときと同じに扱う
                const operationNumber = param === '100' ? null : param;
                // 番号が替わったら要約を取り直せるようにする（取っている間に離れた番号に戻ったとき止まらない）
                if (operationNumber !== untracked(this.operationNumber)) {
                    this.#summaryRequestedFor = null;
                }
                this.operationNumber.set(operationNumber);
                this.#monthParam.set(paramMap.get('month') ?? undefined);
                this.#load(false);
            });

        effect(() => {
            const operationNumber = this.operationNumber();
            const settled = this.#allSettled();
            untracked(() => {
                // 別の番号に移ったら印を外す（戻ったときに古い印で骨組みを飛ばさない）
                if (operationNumber && settled) {
                    this.#settledNumber.set(operationNumber);
                } else if (this.#settledNumber() !== operationNumber) {
                    this.#settledNumber.set(null);
                }
            });
        });

        // 月に出てくるダイヤ・今の改正のダイヤ・今日のダイヤの運用の一覧を取る
        effect(() => {
            // 番号が無くても、番号の候補になる今の改正の一覧は取る
            if (this.#isServer) return;
            const ids = new Set([
                ...this.#monthCalendarIds(),
                ...this.#currentCalendarIds(),
                ...this.#todayCalendarIds(),
            ]);
            untracked(() => this.#fetchLists([...ids], false));
        });

        // 臨時がありうる日の運用を、その日に有効なダイヤの組で取る
        effect(() => {
            if (this.#isServer) return;
            const dates = this.#specialDates();
            untracked(() => this.#fetchSpecial(dates, false));
        });

        // 行路は、行路のカードの各行の運用の分を取る
        effect(() => {
            if (this.#isServer) return;
            const ids = this.#routeRows().map((r) => r.operation.operationId);
            untracked(() => this.#fetchTrips(ids, false));
        });

        // 今日のダイヤにこの番号があるときだけ、番号が変わったら要約を取る
        // （開いたまま 4 時をまたいで今日のダイヤに番号が入ったときも、ここで取る）
        effect(() => {
            const operationNumber = this.operationNumber();
            if (
                this.#isServer ||
                !operationNumber ||
                this.#todayHasNumber() !== 'yes'
            ) {
                return;
            }
            untracked(() => this.#fetchSummary(operationNumber, false));
        });

        if (this.#isServer) return;
        const timer = setInterval(() => this.now.set(new Date()), 60_000);
        this.#destroyRef.onDestroy(() => clearInterval(timer));
    }

    #fetchLists(ids: readonly string[], forceReload: boolean): void {
        for (const id of ids) {
            if (!forceReload && this.#requestedLists.has(id)) continue;
            this.#requestedLists.add(id);
            this.#service.fetchOperations(id, forceReload).subscribe();
        }
    }

    #fetchSpecial(dates: readonly string[], forceReload: boolean): void {
        for (const date of dates) {
            if (!forceReload && this.#requestedSpecial.has(date)) continue;
            this.#requestedSpecial.add(date);
            this.#service.fetchSpecialOperations(date, forceReload).subscribe();
        }
    }

    #fetchTrips(ids: readonly string[], forceReload: boolean): void {
        for (const id of ids) {
            if (!forceReload && this.#requestedTrips.has(id)) continue;
            this.#requestedTrips.add(id);
            this.#service.fetchTrips(id, forceReload).subscribe();
        }
    }

    #fetchSummary(operationNumber: string, forceReload: boolean): void {
        if (!forceReload && this.#summaryRequestedFor === operationNumber) {
            return;
        }
        this.#summaryRequestedFor = operationNumber;
        this.#service.fetchSummary(operationNumber, forceReload).subscribe();
    }

    /** 月の目撃とダイヤの日を取る。運用の一覧・行路・要約は、取る順が決まったところで effect が取る */
    #load(forceReload: boolean): void {
        const operationNumber = this.operationNumber();
        if (this.#isServer || !operationNumber) return;
        const month = this.month();
        const reload = forceReload ? { forceReload: true } : {};
        // fetchMonth が store.operationNumber を置くので、要約より先に呼ぶ
        this.#service
            .fetchMonth({ operationNumber, month, ...reload })
            .subscribe();
        this.#service.fetchCalendarDates({ month, ...reload }).subscribe();
        if (forceReload) {
            this.#fetchLists(
                [
                    ...this.#monthCalendarIds(),
                    ...this.#currentCalendarIds(),
                    ...this.#todayCalendarIds(),
                ],
                true,
            );
            this.#fetchSpecial(this.#specialDates(), true);
            this.#fetchTrips(
                this.#routeRows().map((r) => r.operation.operationId),
                true,
            );
            if (this.#todayHasNumber() === 'yes') {
                this.#fetchSummary(operationNumber, true);
            }
        }
    }

    #navigate(params: Record<string, string>): void {
        notifyNavigationFailure(
            this.#router.navigate(['records', 'operation', params]),
            this.#notification,
        );
    }

    #params(overrides: {
        operation_number?: string | null;
        month?: string | null;
    }): Record<string, string> {
        const merged = {
            operation_number: this.operationNumber(),
            month: this.#monthParam() ? this.month() : null,
            ...overrides,
        };
        return Object.fromEntries(
            Object.entries(merged).filter(
                (entry): entry is [string, string] => !!entry[1],
            ),
        );
    }

    protected onOperationNumberChange(value: string): void {
        if (!value || value === this.operationNumber()) return;
        this.#navigate(this.#params({ operation_number: value }));
    }

    protected onShift(delta: -1 | 1): void {
        if (delta === -1 && !this.canGoPrev()) return;
        if (delta === 1 && !this.canGoNext()) return;
        this.#navigate(
            this.#params({ month: shiftMonth(this.month(), delta) }),
        );
    }

    protected reload(): void {
        this.#load(true);
    }
}
