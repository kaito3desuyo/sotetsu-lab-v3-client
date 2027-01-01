import { ControlBandSummaryPart } from 'src/app/shared/control-band/control-band-summary.util';
import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    PLATFORM_ID,
    computed,
    inject,
    linkedSignal,
    signal,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, Subject, of } from 'rxjs';
import { map, switchMap } from 'rxjs/operators';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TodaysFormationListState } from 'src/app/global-states/todays-formation-list.state';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { agenciesInThroughServiceOrder } from 'src/app/shared/agencies-in-through-service-order.util';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { sortFormations } from 'src/app/shared/sort-formations.util';
import { RecordsFormationInfoComponent } from './components/records-formation-info/records-formation-info.component';
import { RecordsFormationCalendarComponent } from './components/records-formation-calendar/records-formation-calendar.component';
import { RecordsFormationGroupDaysComponent } from './components/records-formation-group-days/records-formation-group-days.component';
import { RecordsFormationControlsComponent } from './components/records-formation-controls/records-formation-controls.component';
import { RecordsFormationSummaryComponent } from './components/records-formation-summary/records-formation-summary.component';
import { RecordsFormationService } from './services/records-formation.service';
import { RecordsFormationStore } from './stores/records-formation.store';
import {
    buildFormationPeriods,
    collectVehicleModifications,
} from './utils/formation-periods.util';
import { retiredFormations } from './utils/retired-formations.util';
import {
    monthPeriod,
    parseMonthParam,
    shiftMonth,
} from '../shared/records-month.util';

/**
 * 編成の記録。編成番号と月（マトリクスパラメータ）から、見出し（今日、無ければ最後に見た日の運番）・
 * 編成の情報（組成・組み換えの履歴・改造の経歴）・その編成の月の運番カレンダーを出す。
 * 今日・今の月はブラウザの時計で決める。サーバーは今日を知らないので、枠だけ返して取得しない。
 */
@Component({
    selector: 'app-records-formation',
    templateUrl: './records-formation.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatProgressBarModule,
        ControlBandComponent,
        EmptyStateComponent,
        RecordsFormationCalendarComponent,
        RecordsFormationControlsComponent,
        RecordsFormationGroupDaysComponent,
        RecordsFormationInfoComponent,
        RecordsFormationSummaryComponent,
        SkeletonBarComponent,
    ],
})
export class RecordsFormationComponent {
    readonly #destroyRef = inject(DestroyRef);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #notification = inject(NotificationService);
    readonly #store = inject(RecordsFormationStore);
    readonly #service = inject(RecordsFormationService);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));
    readonly #formations = inject(TodaysFormationListState);
    readonly #routeStations = inject(RouteStationListState);
    /** 編成番号の欄で選ばれた編成。続けて選んだら、前の編成の月の取得は捨てる */
    readonly #submittedNumber$ = new Subject<string>();
    /** 要約と編成の期間を取った編成。月を替えても取り直さない */
    #summaryRequestedFor: string | null = null;

    protected readonly agencies = inject(AgencyListState).agencies;
    /** 編成番号の欄の候補（今日の編成。会社の順・番号順） */
    protected readonly formationOptions =
        this.#formations.todaysFormationsSorted;
    /** 引退した編成の候補（会社の順・番号順） */
    protected readonly retiredOptions = computed(() =>
        sortFormations(
            retiredFormations(this.#store.allFormations(), this.today()),
            agenciesInThroughServiceOrder(
                this.agencies(),
                this.#routeStations.routeStations(),
            ),
        ),
    );

    /** 現在時刻。ブラウザだけ 60 秒ごとに進める（サーバーは固定） */
    protected readonly now = signal(new Date());
    protected readonly formationNumber = signal<string | null>(null);
    protected readonly month = signal<string>(parseMonthParam(undefined));

    protected readonly today = computed(() => railwayDateKey(this.now()));
    protected readonly currentMonth = computed(() => this.today().slice(0, 7));
    protected readonly canGoNext = computed(
        () => this.month() < this.currentMonth(),
    );
    protected readonly isLoading = this.#store.isLoading;

    protected readonly band = viewChild.required(ControlBandComponent);

    /** ストアの中身が、いま URL で見ている編成・月のものか（前の訪問の残りを出さない） */
    protected readonly ready = computed(
        () =>
            this.#store.formationNumber() === this.formationNumber() &&
            this.#store.month() === this.month() &&
            this.#store.loaded(),
    );
    protected readonly sightingsByDate = computed(() =>
        this.ready() ? this.#store.sightingsByDate() : {},
    );
    /**
     * 充当された運用のカードに渡す月と目撃。月を移して読み込んでいる間は、同じ編成の
     * 前の月の中身を出し続ける。月を移すたびにカードが消えて現れる（ちらつく）のを避けるため。
     */
    protected readonly groupDays = linkedSignal<
        {
            formationNumber: string | null;
            month: string;
            ready: boolean;
            sightingsByDate: ReturnType<typeof this.sightingsByDate>;
        },
        {
            formationNumber: string | null;
            month: string;
            sightingsByDate: ReturnType<typeof this.sightingsByDate>;
        }
    >({
        source: computed(() => ({
            formationNumber: this.formationNumber(),
            month: this.month(),
            ready: this.ready(),
            sightingsByDate: this.sightingsByDate(),
        })),
        computation: (source, previous) =>
            !source.ready &&
            previous &&
            previous.value.formationNumber === source.formationNumber
                ? previous.value
                : {
                      formationNumber: source.formationNumber,
                      month: source.month,
                      sightingsByDate: source.sightingsByDate,
                  },
    });
    protected readonly isMonthEmpty = computed(
        () =>
            this.ready() &&
            !this.#store.loadError() &&
            Object.keys(this.#store.sightingsByDate()).length === 0,
    );
    protected readonly summary = computed(() =>
        this.#store.summaryFormationNumber() === this.formationNumber()
            ? this.#store.summary()
            : null,
    );
    protected readonly summaryError = computed(
        () =>
            this.#store.summaryFormationNumber() === this.formationNumber() &&
            this.#store.summaryError(),
    );
    protected readonly summaryReady = computed(
        () =>
            this.#store.summaryFormationNumber() === this.formationNumber() &&
            !this.#store.summaryError(),
    );

    /**
     * 要約と編成の期間が、いま見ている編成の分まで届いたか（失敗も届いたうちに入る）。
     * 届くまでカレンダーを出さず骨組みを出す。先にカレンダーを出すと、上に要約と組成のカードが
     * 後から入って、カレンダーが 300px ほど下へずれる。サーバーは取得しないので骨組みを描く
     */
    protected readonly topSettled = computed(() => {
        const number = this.formationNumber();
        return (
            !!number &&
            this.#store.summaryFormationNumber() === number &&
            this.#store.formationRowsFor() === number
        );
    });
    /** 編成の期間（新しい順）。いま見ている編成のものだけ */
    protected readonly periods = computed(() => {
        const number = this.formationNumber();
        return number && this.#store.formationRowsFor() === number
            ? buildFormationPeriods(
                  this.#store.formationRows(),
                  number,
                  this.today(),
              )
            : [];
    });
    protected readonly modifications = computed(() => {
        const number = this.formationNumber();
        return number && this.#store.formationRowsFor() === number
            ? collectVehicleModifications(this.#store.formationRows(), number)
            : {};
    });
    /** 組成を決める日。今見ている月の最終日、今の月なら今日 */
    protected readonly referenceDate = computed(() =>
        this.month() === this.currentMonth()
            ? this.today()
            : monthPeriod(this.month()).to,
    );
    protected readonly holidays = computed(() =>
        this.#store.holidaysMonth() === this.month()
            ? this.#store.holidays()
            : {},
    );

    protected readonly view = computed(() => {
        if (!this.formationNumber()) return 'noNumber';
        if (this.ready() && this.#store.loadError()) return 'error';
        return 'content';
    });

    protected readonly bandSummary = computed((): ControlBandSummaryPart[] => {
        const number = this.formationNumber();
        if (!number) return [{ text: '編成番号を入力してください' }];
        const [year, month] = this.month().split('-');
        return [{ text: number }, { text: `${year}年${Number(month)}月` }];
    });

    constructor() {
        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const formationNumber =
                    paramMap.get('formation_number')?.trim() || null;
                const month = parseMonthParam(
                    paramMap.get('month') ?? undefined,
                    this.now(),
                );
                this.formationNumber.set(formationNumber);
                this.month.set(month);
                // サーバーは今日を知らないので、取得しない
                if (this.#isServer || !formationNumber) return;
                this.#fetch(formationNumber, month, false);
            });

        this.#submittedNumber$
            .pipe(
                switchMap((formationNumber) =>
                    this.#monthFor(formationNumber).pipe(
                        map((month) => ({ formationNumber, month })),
                    ),
                ),
                takeUntilDestroyed(this.#destroyRef),
            )
            .subscribe(({ formationNumber, month }) =>
                this.#navigate(formationNumber, month),
            );

        if (this.#isServer) return;
        this.#service
            .fetchAllFormations()
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe();
        const timer = setInterval(() => this.now.set(new Date()), 60_000);
        this.#destroyRef.onDestroy(() => clearInterval(timer));
    }

    #fetch(formationNumber: string, month: string, forceReload: boolean): void {
        this.#service
            .fetchMonth({
                formationNumber,
                month,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .subscribe();
        this.#service
            .fetchHolidays({
                month,
                ...(forceReload ? { forceReload: true } : {}),
            })
            .subscribe();
        if (forceReload || this.#summaryRequestedFor !== formationNumber) {
            this.#summaryRequestedFor = formationNumber;
            this.#service
                .fetchFormationPeriods({
                    formationNumber,
                    ...(forceReload ? { forceReload: true } : {}),
                })
                .subscribe();
            this.#service
                .fetchSummary({
                    formationNumber,
                    ...(forceReload ? { forceReload: true } : {}),
                })
                .subscribe();
        }
    }

    #navigate(formationNumber: string, month: string): void {
        notifyNavigationFailure(
            this.#router.navigate([
                'records',
                'formation',
                { formation_number: formationNumber, month },
            ]),
            this.#notification,
        );
    }

    protected onFormationSubmit(value: string): void {
        const formationNumber = value.trim();
        if (!formationNumber || formationNumber === this.formationNumber()) {
            return;
        }
        this.#submittedNumber$.next(formationNumber);
    }

    /**
     * 選んだ編成を開く月。引退した編成は、見ている月が最後の目撃より後なら最後に目撃された月
     * （目撃が無ければ引退した月）にする。今の月のままだと、目撃の無い暦が開くため。
     */
    #monthFor(formationNumber: string): Observable<string> {
        const retired = this.retiredOptions().find(
            (formation) => formation.formationNumber === formationNumber,
        );
        if (!retired) return of(this.month());
        return this.#service.findLastSightedMonth(formationNumber).pipe(
            map((sighted) => {
                const last = sighted ?? retired.endDate?.slice(0, 7);
                const month = this.month();
                return last && last < month ? last : month;
            }),
        );
    }

    protected onShift(delta: -1 | 1): void {
        const formationNumber = this.formationNumber();
        if (!formationNumber) return;
        if (delta === 1 && !this.canGoNext()) return;
        this.#navigate(formationNumber, shiftMonth(this.month(), delta));
    }

    protected reload(): void {
        const formationNumber = this.formationNumber();
        if (formationNumber) this.#fetch(formationNumber, this.month(), true);
    }
}
