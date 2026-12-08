import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    PLATFORM_ID,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import {
    ActivatedRoute,
    NavigationExtras,
    Router,
    RouterLink,
} from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { buildHolidayNames } from '../shared/holiday-names.util';
import { shiftMonth } from '../shared/records-month.util';
import { RecordsOperationCalendarComponent } from './components/records-operation-calendar/records-operation-calendar.component';
import { RecordsOperationControlsComponent } from './components/records-operation-controls/records-operation-controls.component';
import { RecordsOperationRouteComponent } from './components/records-operation-route/records-operation-route.component';
import { RecordsOperationSummaryComponent } from './components/records-operation-summary/records-operation-summary.component';
import { RecordsOperationTypeDaysComponent } from './components/records-operation-type-days/records-operation-type-days.component';
import { RecordsOperationService } from './services/records-operation.service';
import { RecordsOperationStore } from './stores/records-operation.store';
import {
    buildCalendarChoices,
    buildServiceDays,
    formatCalendarLabel,
    operationMonthBounds,
    parseOperationMonth,
} from './utils/operation-calendar.util';
import {
    buildBandSummary,
    buildBoundaryLink,
    buildSummaryEntries,
    findBoundary,
    resolveOperationView,
    restrictToServiceDays,
} from './utils/operation-page.util';

/**
 * 運用の記録。ダイヤ・運用番号・月（マトリクスパラメータ）から、運用の要約・行路・
 * 月の編成カレンダー・充当された形式の日数を出す。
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
        RouterLink,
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
    readonly #operationService = inject(OperationService);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));
    readonly #calendarList = inject(CalendarListState);
    readonly #todaysCalendars = inject(TodaysCalendarListState);
    /** 行路と要約を取った運用。月を替えても取り直さない */
    #detailRequestedFor: string | null = null;
    /** 要約を取った運用。開いたまま 4 時をまたいで今日のダイヤになったときに取る */
    #summaryRequestedFor: string | null = null;

    protected readonly stations = inject(RouteStationListState).stations;

    /** 現在時刻。ブラウザだけ 60 秒ごとに進める（サーバーは固定） */
    protected readonly now = signal(new Date());
    readonly #calendarIdParam = signal<string | null>(null);
    protected readonly operationNumber = signal<string | null>(null);
    readonly #monthParam = signal<string | undefined>(undefined);
    /** 改正の境目のもう一方のダイヤの運用の一覧 */
    readonly #otherOperations = signal<{
        calendarId: string;
        operations: OperationDetailsDto[];
    } | null>(null);

    protected readonly today = computed(() => railwayDateKey(this.now()));
    protected readonly currentMonth = computed(() => this.today().slice(0, 7));
    protected readonly calendar = computed(
        () =>
            this.#calendarList
                .calendars()
                .find((c) => c.calendarId === this.#calendarIdParam()) ?? null,
    );
    protected readonly bounds = computed(() => {
        const calendar = this.calendar();
        return calendar
            ? operationMonthBounds(calendar, this.currentMonth())
            : { min: this.currentMonth(), max: this.currentMonth() };
    });
    protected readonly month = computed(() =>
        parseOperationMonth(this.#monthParam(), this.bounds()),
    );
    protected readonly canGoPrev = computed(
        () => this.month() > this.bounds().min,
    );
    protected readonly canGoNext = computed(
        () => this.month() < this.bounds().max,
    );
    protected readonly calendarLabel = computed(() => {
        const calendar = this.calendar();
        return calendar ? formatCalendarLabel(calendar) : '';
    });
    protected readonly calendarChoices = computed(() =>
        buildCalendarChoices(
            this.#calendarList.calendars(),
            this.today(),
            this.#calendarIdParam(),
        ),
    );
    protected readonly isTodaysCalendar = computed(() => {
        const id = this.#calendarIdParam();
        return !!id && this.#todaysCalendars.todaysCalendarIds().includes(id);
    });

    protected readonly isLoading = this.#store.isLoading;
    protected readonly band = viewChild.required(ControlBandComponent);

    /** ダイヤの運用の一覧。いま見ているダイヤのものだけ */
    protected readonly operations = computed(() =>
        this.#store.operationsFor() === this.#calendarIdParam()
            ? this.#store.operations()
            : [],
    );
    protected readonly operationsLoaded = computed(
        () =>
            !!this.#calendarIdParam() &&
            this.#store.operationsFor() === this.#calendarIdParam(),
    );
    protected readonly operation = computed(() => {
        const number = this.operationNumber();
        return number
            ? (this.operations().find((o) => o.operationNumber === number) ??
                  null)
            : null;
    });

    /** ストアの月の目撃が、いま URL で見ている運用・月のものか（前の訪問の残りを出さない） */
    protected readonly sightingsByDate = computed(() => {
        const operationId = this.operation()?.operationId;
        const target = this.#store.sightingsFor();
        return operationId &&
            target?.operationId === operationId &&
            target.month === this.month()
            ? this.#store.sightingsByDate()
            : {};
    });
    protected readonly monthError = computed(
        () =>
            !!this.operation() &&
            this.#store.operationId() === this.operation()?.operationId &&
            this.#store.month() === this.month() &&
            this.#store.loaded() &&
            this.#store.loadError(),
    );
    protected readonly isMonthEmpty = computed(
        () =>
            this.#store.sightingsFor()?.operationId ===
                this.operation()?.operationId &&
            this.#store.sightingsFor()?.month === this.month() &&
            Object.keys(this.typeDaysSightings()).length === 0,
    );
    protected readonly serviceDays = computed(() => {
        const calendar = this.calendar();
        return calendar && this.#store.calendarDatesMonth() === this.month()
            ? buildServiceDays(
                  calendar,
                  this.month(),
                  this.#store.calendarDates(),
              )
            : {};
    });
    protected readonly holidays = computed(() =>
        this.#store.calendarDatesMonth() === this.month()
            ? buildHolidayNames(this.#store.calendarDates())
            : {},
    );
    /** カレンダーと同じ目撃から、ダイヤの日でない日を除いたもの（形式の日数の元） */
    protected readonly typeDaysSightings = computed(() =>
        restrictToServiceDays(this.sightingsByDate(), this.serviceDays()),
    );

    protected readonly trips = computed(() =>
        this.#store.tripsFor() === this.operation()?.operationId
            ? this.#store.trips()
            : null,
    );
    protected readonly summaryError = computed(
        () =>
            this.isTodaysCalendar() &&
            this.#store.summaryFor() === this.operation()?.operationId &&
            this.#store.summaryError(),
    );
    protected readonly summaryEntries = computed(() =>
        buildSummaryEntries({
            hasOperation: !!this.operation(),
            isTodaysCalendar: this.isTodaysCalendar(),
            summarySettled:
                this.#store.summaryFor() === this.operation()?.operationId &&
                !this.#store.summaryError(),
            summary: this.#store.summary(),
            today: this.today(),
            sightingsByDate: this.typeDaysSightings(),
        }),
    );

    /**
     * 上のカードが、いま見ている運用の分まで届いたか（失敗も届いたうちに入る）。
     * 届くまでカレンダーを出さず骨組みを出す。先にカレンダーを出すと、上にカードが
     * 後から入ってカレンダーが下へずれる。サーバーは取得しないので骨組みを描く
     */
    protected readonly topSettled = computed(() => {
        const operationId = this.operation()?.operationId;
        if (!operationId) return false;
        // 運用を開いて最初の月が揃ったら印を持ち、同じ運用で月を移る間は骨組みに戻さない
        return this.#settledOperationId() === operationId || this.#allSettled();
    });
    /** いま見ている運用・月の分まで、上のカードとダイヤの日が揃ったか */
    readonly #allSettled = computed(() => {
        const operationId = this.operation()?.operationId;
        if (!operationId) return false;
        return (
            this.#store.calendarDatesSettledMonth() === this.month() &&
            this.#store.tripsFor() === operationId &&
            (!this.isTodaysCalendar() ||
                this.#store.summaryFor() === operationId)
        );
    });
    /** 最初の月が揃った運用の id。別の運用に移ると置き換わる */
    readonly #settledOperationId = signal<string | null>(null);

    /** 表示している月が改正の境目なら、もう一方の改正のダイヤ */
    protected readonly boundary = computed(() => {
        const calendar = this.calendar();
        return calendar
            ? findBoundary(
                  calendar,
                  this.#calendarList.calendars(),
                  this.bounds(),
                  this.month(),
              )
            : null;
    });
    protected readonly boundaryLink = computed(() =>
        buildBoundaryLink(
            this.boundary(),
            this.operationNumber(),
            this.#otherOperations(),
        ),
    );

    protected readonly view = computed(() =>
        resolveOperationView({
            calendarIdParam: this.#calendarIdParam(),
            hasCalendar: !!this.calendar(),
            canWaitForCalendar:
                this.#isServer || !!this.#todaysCalendars.todaysCalendarId(),
            operationNumber: this.operationNumber(),
            operationsLoaded: this.operationsLoaded(),
            operationsError: this.#store.operationsError(),
            hasOperation: !!this.operation(),
            monthError: this.monthError(),
        }),
    );

    protected readonly bandSummary = computed(() =>
        buildBandSummary(this.calendar(), this.operationNumber(), this.month()),
    );

    constructor() {
        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const calendarId = paramMap.get('calendar_id')?.trim() || null;
                const operationNumber =
                    paramMap.get('operation_number')?.trim() || null;
                const month = paramMap.get('month') ?? undefined;
                this.#calendarIdParam.set(calendarId);
                this.operationNumber.set(operationNumber);
                this.#monthParam.set(month);
                // サーバーは今日を知らないので、取得しない
                if (this.#isServer) return;
                if (!calendarId) {
                    const todays = this.#todaysCalendars.todaysCalendarId();
                    if (todays) {
                        this.#navigate(
                            {
                                calendar_id: todays,
                                ...(operationNumber
                                    ? { operation_number: operationNumber }
                                    : {}),
                                ...(month ? { month } : {}),
                            },
                            { replaceUrl: true },
                        );
                    }
                    return;
                }
                this.#load(false);
            });

        // 改正の境目の月を開いたときだけ、もう一方の改正の運用の一覧を取る
        effect(() => {
            const other = this.boundary()?.other;
            if (!other || this.#isServer) return;
            if (
                untracked(this.#otherOperations)?.calendarId ===
                other.calendarId
            )
                return;
            this.#operationService
                .findManyByCalendarId({ calendarId: other.calendarId })
                .subscribe({
                    next: (operations) =>
                        this.#otherOperations.set({
                            calendarId: other.calendarId,
                            operations,
                        }),
                    error: (error: unknown) => console.error(error),
                });
        });

        effect(() => {
            const operationId = this.operation()?.operationId ?? null;
            const settled = this.#allSettled();
            untracked(() => {
                // 別の運用に移ったら印を外す（戻ったときに古い印で骨組みを飛ばさない）
                if (operationId && settled) {
                    this.#settledOperationId.set(operationId);
                } else if (this.#settledOperationId() !== operationId) {
                    this.#settledOperationId.set(null);
                }
            });
        });

        // 開いたまま 4 時をまたいで今日のダイヤになったら、まだ取っていない要約を取る
        effect(() => {
            const operation = this.operation();
            if (!operation || !this.isTodaysCalendar() || this.#isServer)
                return;
            untracked(() => {
                if (this.#summaryRequestedFor === operation.operationId) return;
                this.#summaryRequestedFor = operation.operationId;
                this.#service
                    .fetchSummary({
                        operationId: operation.operationId,
                        operationNumber: operation.operationNumber,
                    })
                    .subscribe();
            });
        });

        if (this.#isServer) return;
        const timer = setInterval(() => this.now.set(new Date()), 60_000);
        this.#destroyRef.onDestroy(() => clearInterval(timer));
    }

    #load(forceReload: boolean): void {
        const calendarId = this.#calendarIdParam();
        if (this.#isServer || !calendarId || !this.calendar()) return;
        const operationsReady =
            this.#store.operationsFor() === calendarId &&
            !this.#store.operationsError();
        if (operationsReady && !forceReload) {
            this.#loadOperation(false);
            return;
        }
        this.#service
            .fetchOperations({
                calendarId,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .subscribe(() => {
                if (this.#calendarIdParam() === calendarId) {
                    this.#loadOperation(forceReload);
                }
            });
    }

    #loadOperation(forceReload: boolean): void {
        const operation = this.operation();
        if (!operation) return;
        const { operationId, operationNumber } = operation;
        const month = this.month();
        const reload = forceReload ? { forceReload: true } : {};
        // fetchMonth が store.operationId を置くので、先に呼ぶ
        this.#service.fetchMonth({ operationId, month, ...reload }).subscribe();
        this.#service.fetchCalendarDates({ month, ...reload }).subscribe();
        if (forceReload || this.#detailRequestedFor !== operationId) {
            this.#detailRequestedFor = operationId;
            this.#service.fetchTrips({ operationId, ...reload }).subscribe();
            if (this.isTodaysCalendar()) {
                this.#summaryRequestedFor = operationId;
                this.#service
                    .fetchSummary({ operationId, operationNumber, ...reload })
                    .subscribe();
            }
        }
    }

    #navigate(params: Record<string, string>, extras?: NavigationExtras): void {
        const commands = ['records', 'operation', params];
        notifyNavigationFailure(
            extras
                ? this.#router.navigate(commands, extras)
                : this.#router.navigate(commands),
            this.#notification,
        );
    }

    #params(overrides: {
        calendar_id?: string;
        operation_number?: string | null;
        month?: string | null;
    }): Record<string, string> {
        const merged = {
            calendar_id: this.#calendarIdParam(),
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

    /** ダイヤを替える。番号は新しいダイヤにもあるときだけ残し、月は既定に戻す */
    protected onCalendarChange(calendarId: string): void {
        if (calendarId === this.#calendarIdParam()) return;
        const number = this.operationNumber();
        const go = (keep: boolean): void =>
            this.#navigate({
                calendar_id: calendarId,
                ...(keep && number ? { operation_number: number } : {}),
            });
        if (!number) {
            go(false);
            return;
        }
        this.#operationService.findManyByCalendarId({ calendarId }).subscribe({
            next: (operations) =>
                go(operations.some((o) => o.operationNumber === number)),
            error: (error: unknown) => {
                console.error(error);
                go(false);
            },
        });
    }

    protected onOperationNumberChange(value: string): void {
        if (!value || value === this.operationNumber()) return;
        this.#navigate(this.#params({ operation_number: value }));
    }

    protected onShift(delta: -1 | 1): void {
        if (!this.calendar()) return;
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
