import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ElementRef,
    Injector,
    PLATFORM_ID,
    afterNextRender,
    computed,
    effect,
    inject,
    signal,
    untracked,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
import { FetchError } from 'src/app/core/classes/custom-error';
import { NotificationService } from 'src/app/core/services/notification.service';
import {
    formatCalendarSummaryLabel,
    formatCalendarSummaryPart,
} from 'src/app/core/utils/format-calendar-summary-label.util';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { tripDirectionLabel } from 'src/app/libs/trip/usecase/constants/trip.constant';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { joinSummaryParts } from 'src/app/shared/control-band/control-band-summary.util';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { FilterChipValue } from 'src/app/shared/filter-chips/filter-chip-option.type';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { SegmentToggleOption } from 'src/app/shared/segment-toggle/segment-toggle-option.type';
import { TripClassChipComponent } from 'src/app/shared/trip-class-chip/trip-class-chip.component';
import { parseTripDirectionParam } from 'src/app/shared/trip-direction-param.util';
import { parseUuid, readUrlParam } from 'src/app/shared/url-params/url-param';
import {
    ADMIN_TRIPS_HOUR_OPTIONS,
    hourRangeLabel,
} from '../admin-trips/utils/admin-trips-filter.util';
import {
    addTripCommands,
    copyTripCommands,
} from '../admin-trips/utils/admin-trips-navigation.util';
import { adminErrorMessage } from '../utils/admin-error-message.util';
import { formatClock, stationNameOf } from '../utils/admin-time-label.util';
import { AdminRevisionComparisonDetailComponent } from './components/admin-revision-comparison-detail/admin-revision-comparison-detail.component';
import { AdminRevisionComparisonService } from './services/admin-revision-comparison.service';
import { AdminRevisionComparisonStore } from './stores/admin-revision-comparison.store';
import {
    anchorKey,
    buildRevisionListItems,
    DEFAULT_REVISION_FILTER,
    REVISION_STATUS_LABELS,
    RevisionFilter,
    RevisionRow,
    RevisionRowStatus,
} from './utils/revision-rows.util';

/** 状態のチップの並び。画面の文言は REVISION_STATUS_LABELS に任せる */
const STATUS_ORDER: readonly RevisionRowStatus[] = [
    'remaining',
    'partial',
    'same',
    'changed',
    'dismissed',
    'added',
];

/** 絞り込みが、開いたときの状態（未入力と一部未入力・ほかは空）のままか */
function isDefaultFilter(filter: RevisionFilter): boolean {
    const statuses = new Set(filter.statuses);
    return (
        statuses.size === DEFAULT_REVISION_FILTER.statuses.length &&
        DEFAULT_REVISION_FILTER.statuses.every((s) => statuses.has(s)) &&
        filter.tripNumber.trim() === '' &&
        filter.fromHour === null &&
        filter.toHour === null
    );
}

/** 一覧の 1 項目。見出しか、行（グループの列車を縦に並べる） */
type ComparisonViewItem =
    | { kind: 'heading'; key: string; hour: number }
    | {
          kind: 'row';
          key: string;
          row: RevisionRow;
          /** 状態の札の字。「（」の前で分ける（折り返す場所はそこだけ） */
          statusParts: string[];
          trips: TripSummaryDto[];
          /** 矢羽根の読み上げ。開閉の状態は aria-expanded が伝える */
          toggleLabel: string;
      };

const CONFLICT_TEXT = 'ほかの利用者が入力しました';
const STALE_TEXT = '一覧を更新できませんでした。再読み込みしてください';

type WriteKind = 'copy' | 'dismiss' | 'restore';

/** 書き込みの失敗の文。403・422 などは adminErrorMessage が選ぶ */
const WRITE_ERROR_TEXT: Readonly<
    Record<WriteKind, { fallback: string; forbidden: string }>
> = {
    copy: {
        fallback: '入力できませんでした',
        forbidden: '列車を入力する権限がありません',
    },
    dismiss: {
        fallback: '「入力しない」にできませんでした',
        forbidden: '列車を「入力しない」にする権限がありません',
    },
    restore: {
        fallback: '未入力に戻せませんでした',
        forbidden: '列車を未入力に戻す権限がありません',
    },
};

function rowTrips(row: RevisionRow): TripSummaryDto[] {
    return row.status === 'added'
        ? [row.trip]
        : row.group.trips.map((pair) => pair.previous);
}

/** 状態の札の字を、「（」の前で分ける。折り返す場所をそこだけにするため */
function splitBeforeParen(label: string): string[] {
    const at = label.indexOf('（');
    return at <= 0 ? [label] : [label.slice(0, at), label.slice(at)];
}

/** 前のダイヤとの照合ページ（編集者・管理者向け）。前のダイヤの列車をグループごとに並べる */
@Component({
    selector: 'app-admin-revision-comparison',
    templateUrl: './admin-revision-comparison.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        MatProgressBarModule,
        MatSelectModule,
        ControlBandComponent,
        EmptyStateComponent,
        AdminRevisionComparisonDetailComponent,
        FilterChipsComponent,
        NotFoundContentComponent,
        SegmentToggleComponent,
        TripClassChipComponent,
    ],
})
export class AdminRevisionComparisonComponent {
    readonly #store = inject(AdminRevisionComparisonStore);
    readonly #service = inject(AdminRevisionComparisonService);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #notification = inject(NotificationService);
    readonly #stations = inject(RouteStationListState);
    readonly #destroyRef = inject(DestroyRef);
    readonly #injector = inject(Injector);
    readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

    protected readonly calendarId = this.#store.calendarId;
    protected readonly tripDirection = this.#store.tripDirection;
    protected readonly filter = this.#store.filter;
    protected readonly openKey = this.#store.openKey;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly detail = this.#store.detail;
    protected readonly detailError = this.#store.detailError;
    protected readonly operations = this.#store.operations;
    protected readonly previousOperationNumbers =
        this.#store.previousOperationNumbers;
    protected readonly addedTrips = computed(
        () => this.#store.comparison()?.addedTrips ?? [],
    );
    /** 保存中か、見えている一覧が古い間は、書き込みにつながる操作を止める */
    protected readonly writeLocked = this.#store.writeLocked;
    /** 書き込みのあとの取り直しに失敗し、見えている一覧が古い */
    protected readonly stale = this.#store.stale;

    protected readonly notFound = signal(false);
    /** 照合が取れていて、一覧を出せる */
    protected readonly loaded = signal(false);
    protected readonly loadError = signal(false);

    protected readonly directionOptions: readonly SegmentToggleOption[] = [
        { value: ETripDirection.INBOUND, label: '上り' },
        { value: ETripDirection.OUTBOUND, label: '下り' },
    ];
    protected readonly hourOptions = ADMIN_TRIPS_HOUR_OPTIONS;
    protected readonly statusOptions = STATUS_ORDER.map((status) => ({
        value: status,
        label: REVISION_STATUS_LABELS[status],
    }));

    /** 取得に失敗してダイヤの一覧が空でも、欄は空のまま出す */
    protected readonly calendarOptions = computed(() =>
        this.#store.calendars().map((calendar) => ({
            calendarId: calendar.calendarId,
            label: formatCalendarSummaryLabel(calendar),
        })),
    );
    protected readonly selectedLabel = computed(
        () =>
            this.calendarOptions().find(
                (option) => option.calendarId === this.calendarId(),
            )?.label ?? '',
    );

    /** 前のダイヤが無いとき。一覧と件数は出さない */
    protected readonly noPrevious = computed(() => {
        const comparison = this.#store.comparison();
        return comparison !== null && comparison.previousCalendar === null;
    });

    /** 何のためのページか。前のダイヤは一覧から名前を引き、無ければ改正日で書く */
    protected readonly introText = computed(() => {
        const previous = this.#store.comparison()?.previousCalendar;
        if (!previous) return '';
        const label =
            this.calendarOptions().find(
                (option) => option.calendarId === previous.calendarId,
            )?.label ?? formatCalendarSummaryLabel(previous);
        return `${label}から時刻が変わっていない列車を、打ち直さずに入力できます。`;
    });

    /** 件数は絞り込みに関わらず、全グループの数 */
    protected readonly countParts = computed(() => {
        const counts = this.#store.counts();
        return [
            `未入力 ${counts.remaining}`,
            `一部未入力 ${counts.partial}`,
            `入力済み ${counts.entered}`,
            `入力しない ${counts.dismissed}`,
        ];
    });

    protected readonly viewItems = computed<ComparisonViewItem[]>(() =>
        buildRevisionListItems(this.#store.visibleRows()).map(
            (item): ComparisonViewItem => {
                if (item.kind === 'heading') return item;
                const trips = rowTrips(item.row);
                return {
                    kind: 'row',
                    key: item.key,
                    row: item.row,
                    statusParts: splitBeforeParen(
                        REVISION_STATUS_LABELS[item.row.status],
                    ),
                    trips,
                    toggleLabel: `${trips.map((t) => t.tripNumber).join('・')} の時刻`,
                };
            },
        ),
    );

    protected readonly hasRows = computed(() => this.#store.rows().length > 0);
    protected readonly visibleCount = computed(
        () => this.#store.visibleRows().length,
    );
    /** 開いたときと違う絞り込みか。0 件の理由の分かれ目にも使う */
    protected readonly filterActive = computed(
        () => !isDefaultFilter(this.filter()),
    );

    readonly #directionText = computed(
        () =>
            tripDirectionLabel.get(this.tripDirection() as ETripDirection) ??
            '',
    );

    /** 操作帯の要約の行。「ダイヤ｜向き｜状態｜そのほかの絞り込み」 */
    protected readonly bandSummary = computed(() => {
        const calendar = this.#store
            .calendars()
            .find((c) => c.calendarId === this.calendarId());
        const filter = this.filter();
        const statuses =
            filter.statuses.length === 0
                ? 'すべて'
                : STATUS_ORDER.filter((s) => filter.statuses.includes(s))
                      .map((s) => REVISION_STATUS_LABELS[s])
                      .join('・');
        const labels: string[] = [];
        const tripNumber = filter.tripNumber.trim();
        if (tripNumber !== '') labels.push(tripNumber);
        if (filter.fromHour !== null || filter.toHour !== null) {
            labels.push(hourRangeLabel(filter.fromHour, filter.toHour));
        }
        return joinSummaryParts([
            calendar ? formatCalendarSummaryPart(calendar) : null,
            calendar ? this.#directionText() : null,
            calendar ? `状態：${statuses}` : null,
            calendar && labels.length > 0
                ? `絞り込み中：${labels.join('・')}`
                : null,
        ]);
    });

    readonly #stationNames = computed(
        () =>
            new Map(
                this.#stations
                    .stations()
                    .map((s) => [s.stationId, s.stationName] as const),
            ),
    );

    protected readonly band = viewChild(ControlBandComponent);
    protected readonly queryInput =
        viewChild<ElementRef<HTMLInputElement>>('queryInput');
    protected readonly countsLine =
        viewChild<ElementRef<HTMLElement>>('countsLine');

    /** 書き込みを出した行の key。開く行が動いたら、フォーカスを新しい行へ移す */
    #writtenKey: string | null = null;
    /** 戻ってきたときに開いていた行。取得が済んだら位置を合わせる */
    #restoreKey: string | null = null;
    #firstCondition = true;

    constructor() {
        // 管理のページはサーバーで描かない（ブラウザで取る）
        if (isPlatformServer(inject(PLATFORM_ID))) return;
        // 帯が開いたら列車番号の欄に入力の印（フォーカス）を置く（管理の列車と同じ）
        effect(() => {
            if (!this.band()?.open()) return;
            afterNextRender(() => this.queryInput()?.nativeElement.focus(), {
                injector: this.#injector,
            });
        });
        // 書き込みの応答で開く行が次の行に動いたら、その行の矢羽根へフォーカスを移す。
        // 応答のあとの取り直しを待たず、開く行が動いた時点で移す（呼び出し側の購読にも頼らない）
        effect(() => {
            const key = this.openKey();
            const written = untracked(() => this.#writtenKey);
            if (written === null || key === written) return;
            this.#writtenKey = null;
            afterNextRender(() => this.#focusRow(key), {
                injector: this.#injector,
            });
        });
        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                // 待っている書き込みがあっても、別のダイヤや向きの一覧にはフォーカスを移さない
                this.#writtenKey = null;
                const calendarParam = readUrlParam(
                    paramMap.get('calendarId'),
                    parseUuid,
                );
                const directionParam = readUrlParam(
                    paramMap.get('trip_direction'),
                    parseTripDirectionParam,
                );
                if (
                    calendarParam.kind !== 'ok' ||
                    directionParam.kind === 'invalid'
                ) {
                    this.#markNotFound();
                    return;
                }
                this.notFound.set(false);
                // 向きが無い URL は上りとして開く。移り直さない
                // 絞り込みと開いた行は、戻ってきたときのためにストアに残すので、ここでは触らない
                this.#store.setCondition({
                    calendarId: calendarParam.value,
                    tripDirection:
                        directionParam.kind === 'ok'
                            ? directionParam.value
                            : ETripDirection.INBOUND,
                });
                if (this.#firstCondition) {
                    // 別のダイヤや向きを開いたときは setCondition が開いた行を捨てるので null になる
                    this.#firstCondition = false;
                    this.#restoreKey = this.#store.openKey();
                }
                this.#fetch();
            });
    }

    #markNotFound(): void {
        // 取得中の応答が、見つからない表示のあとで何かを書かないようにする
        this.#store.nextFetchSeq();
        this.notFound.set(true);
    }

    /** keepFocus: 「再読み込み」から取り直したとき、押したボタンが消えてもフォーカスを失わないようにする */
    #fetch(keepFocus = false): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        // 同じ条件の照合がストアに残っていれば、取り直す間も出しておく
        this.loaded.set(this.#store.comparison() !== null);
        this.loadError.set(false);
        this.#service
            .fetch(calendarId, this.tripDirection())
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((result) => {
                if (result === 'stale') return;
                if (result === 'notFound') {
                    this.notFound.set(true);
                    return;
                }
                if (result === 'failed') {
                    this.loaded.set(false);
                    this.loadError.set(true);
                    this.#notification.open(
                        'データを読み込めませんでした',
                        'OK',
                    );
                    return;
                }
                this.loaded.set(true);
                this.#restorePosition();
                if (keepFocus) this.#keepFocus(this.openKey());
            });
    }

    /**
     * 別のページから戻ったとき、開いていた行の位置に戻す。行が絞り込みに残っていれば時刻を取り直して開き直す
     * （編集画面で変えた時刻を出すため）。外れていれば後ろに残る最初の行へ位置だけ合わせ、その行は開かない
     */
    #restorePosition(): void {
        const key = this.#restoreKey;
        if (key === null) return;
        this.#restoreKey = null;
        const anchor = anchorKey(
            this.#store.rows(),
            this.#store.visibleRows(),
            key,
        );
        if (anchor === null) return;
        if (anchor === key && this.openKey() === key) {
            this.#service.open(key).subscribe();
        }
        afterNextRender(
            () =>
                this.#rowElement(anchor)?.scrollIntoView({
                    block: 'start',
                }),
            { injector: this.#injector },
        );
    }

    #rowElement(key: string): HTMLElement | null {
        return (
            Array.from(
                this.#host.nativeElement.querySelectorAll<HTMLElement>(
                    '[data-testid="comparison-row"]',
                ),
            ).find((row) => row.getAttribute('data-key') === key) ?? null
        );
    }

    /** 行の矢羽根へ。行が見えていなければ、フォーカスを失わないよう件数の行へ */
    #focusRow(key: string | null): void {
        const toggle =
            key === null
                ? null
                : this.#rowElement(key)?.querySelector<HTMLElement>(
                      '[data-testid="comparison-toggle"]',
                  );
        (toggle ?? this.countsLine()?.nativeElement)?.focus();
    }

    protected reload(): void {
        this.#fetch(true);
    }

    #navigate(calendarId: string, tripDirection: number): void {
        notifyNavigationFailure(
            this.#router.navigate(
                [
                    '/admin/regular-timetable',
                    calendarId,
                    'comparison',
                    { trip_direction: tripDirection },
                ],
                { replaceUrl: false },
            ),
            this.#notification,
        );
    }

    protected onCalendarChange(calendarId: string): void {
        this.#navigate(calendarId, this.tripDirection());
    }

    protected onDirectionChange(value: string | number): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        this.#navigate(calendarId, Number(value));
    }

    /** 操作帯の「解除」。ダイヤと向きは動かさず、絞り込みを開いたときの状態に戻す */
    protected onClearFilter(): void {
        this.#store.setFilter(DEFAULT_REVISION_FILTER);
    }

    protected onFilterChange(patch: Partial<RevisionFilter>): void {
        this.#store.setFilter({ ...this.filter(), ...patch });
    }

    protected onStatusChange(values: FilterChipValue[]): void {
        this.onFilterChange({ statuses: values as RevisionRowStatus[] });
    }

    protected onQueryInput(event: Event): void {
        this.onFilterChange({
            tripNumber: (event.target as HTMLInputElement).value,
        });
    }

    /** 行を開く。開いている行を押したら閉じる。開けるのは 1 行だけ */
    protected toggle(key: string): void {
        // 利用者が自分で開閉したら、待っている書き込みの応答でフォーカスを動かさない
        this.#writtenKey = null;
        if (this.openKey() === key) {
            this.#service.close();
            return;
        }
        // 離れても購読は切らない。切ると、開いたまま時刻が届かない行がストアに残る
        this.#service.open(key).subscribe();
    }

    protected onSame(
        row: RevisionRow,
        operationIds: ReadonlyMap<string, string | null>,
    ): void {
        this.#write(row, 'copy', this.#service.copyAsSame(row, operationIds));
    }

    protected onDismiss(row: RevisionRow): void {
        this.#write(row, 'dismiss', this.#service.dismiss(row));
    }

    protected onRestore(row: RevisionRow): void {
        this.#write(row, 'restore', this.#service.restore(row));
    }

    /** 「直して入力」。古い一覧のまま進むと、ほかの人が先に入れた列車を二重に入れるので、取り直してから進む */
    protected onCopy(row: RevisionRow): void {
        this.#enter(row, 'copy');
    }

    protected onAdd(row: RevisionRow): void {
        this.#enter(row, 'add');
    }

    #enter(row: RevisionRow, target: 'copy' | 'add'): void {
        const calendarId = this.calendarId();
        if (row.status === 'added' || !calendarId) return;
        const tripDirection = row.group.trips[0]?.previous.tripDirection;
        if (tripDirection === undefined) return;
        // 待つ間にページを離れたら、移った先の画面から引き離さない
        this.#service
            .checkBeforeEntering(row, target)
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((result) => {
                if (result === 'go') {
                    this.#go(
                        target === 'copy'
                            ? copyTripCommands(
                                  row.group.tripBlockId,
                                  calendarId,
                              )
                            : addTripCommands(calendarId, tripDirection),
                    );
                    return;
                }
                if (result === 'changed') {
                    this.#notification.open(CONFLICT_TEXT, 'OK');
                } else if (result === 'failed') {
                    this.#notification.open(STALE_TEXT, 'OK');
                }
                // 押したボタンが無くなったり押せなくなったりしても、フォーカスを文書の先頭へ落とさない
                if (result === 'changed' || result === 'failed') {
                    this.#keepFocus(row.key);
                }
            });
    }

    #go(commands: unknown[]): void {
        notifyNavigationFailure(
            this.#router.navigate(commands),
            this.#notification,
        );
    }

    protected reloadDetail(key: string): void {
        this.#service.open(key).subscribe();
    }

    /**
     * 書き込みを出す。次の行を開くのも照合を取り直すのもサービスが進めるので、ここでは通知とフォーカスだけ。
     * 流れが 1 回出るのは、取り直しが済んだあと
     */
    #write(row: RevisionRow, kind: WriteKind, request: Observable<void>): void {
        // 「未入力に戻す」は開く行が動かない。それ以外は次の「未入力」へ動く（無ければ閉じる）
        this.#writtenKey = kind === 'restore' ? null : row.key;
        request.subscribe({
            next: () => {
                if (this.#store.stale()) {
                    this.#notification.open(STALE_TEXT, 'OK');
                }
                if (kind === 'restore') this.#keepFocus(row.key);
            },
            error: (error: unknown) => {
                // 開く行が動かなかった失敗では、フォーカスの移し先の印を残さない
                if (
                    this.#writtenKey === row.key &&
                    this.openKey() === row.key
                ) {
                    this.#writtenKey = null;
                }
                this.#notifyWriteError(error, kind, row.key);
            },
        });
    }

    #notifyWriteError(error: unknown, kind: WriteKind, key: string): void {
        if (error instanceof FetchError && error.statusCode === 409) {
            // サービスが一覧を取り直してから、この失敗を流す。取り直しに失敗していれば画面に出る行が伝える
            this.#notification.open(CONFLICT_TEXT, 'OK');
            this.#keepFocus(key);
            return;
        }
        this.#notification.open(
            adminErrorMessage(error, WRITE_ERROR_TEXT[kind]),
            'OK',
        );
    }

    /** 押したボタンが消えた（行が変わった・直した一覧に無い）とき、フォーカスが文書の先頭に落ちないようにする */
    #keepFocus(key: string | null): void {
        // 書き込みの応答は、ページを離れたあとにも届く
        if (this.#destroyRef.destroyed) return;
        afterNextRender(
            () => {
                const active =
                    this.#host.nativeElement.ownerDocument.activeElement;
                if (active && active !== active.ownerDocument.body) return;
                this.#focusRow(key);
            },
            { injector: this.#injector },
        );
    }

    /** 駅名。駅が無ければ「—」 */
    protected stationName(stationId: string | null): string {
        return stationNameOf(this.#stationNames(), stationId);
    }

    protected formatTime(time: string | null): string {
        return formatClock(time);
    }
}
