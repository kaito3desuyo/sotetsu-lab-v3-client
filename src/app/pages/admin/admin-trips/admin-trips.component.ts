import { NgTemplateOutlet, isPlatformServer } from '@angular/common';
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
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, ParamMap, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { ErrorHandlerService } from 'src/app/core/services/error-handler.service';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { tripDirectionLabel } from 'src/app/libs/trip/usecase/constants/trip.constant';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { CalendarSelectDialogService } from 'src/app/shared/calendar-select-dialog/services/calendar-select-dialog.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { LoadingService } from 'src/app/shared/loading/loading.service';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { SegmentToggleOption } from 'src/app/shared/segment-toggle/segment-toggle-option.type';
import { FilterChipValue } from 'src/app/shared/filter-chips/filter-chip-option.type';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';
import { TripClassChipComponent } from 'src/app/shared/trip-class-chip/trip-class-chip.component';
import { parseTripDirectionParam } from 'src/app/shared/trip-direction-param.util';
import {
    parseIntInRange,
    parseUuid,
    readUrlParam,
} from 'src/app/shared/url-params/url-param';
import {
    formatCalendarSummaryLabel,
    formatCalendarSummaryPart,
} from 'src/app/core/utils/format-calendar-summary-label.util';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import {
    formatFilterPart,
    joinSummaryParts,
} from 'src/app/shared/control-band/control-band-summary.util';
import { adminErrorMessage } from '../utils/admin-error-message.util';
import {
    AdminTripsGroupDialogComponent,
    AdminTripsGroupDialogData,
    AdminTripsGroupDialogResult,
} from './components/admin-trips-group-dialog/admin-trips-group-dialog.component';
import { AdminTripsService } from './services/admin-trips.service';
import { AdminTripsStore } from './stores/admin-trips.store';
import {
    ADMIN_TRIPS_HOUR_OPTIONS,
    AdminTripsFilter,
    EMPTY_ADMIN_TRIPS_FILTER,
    adminTripsFilterLabels,
    isAdminTripsFilterActive,
    stationIdOptions,
    tripClassNameOptions,
} from './utils/admin-trips-filter.util';
import {
    AdminTripsCalendarOption,
    buildAdminTripsCalendarOptions,
    buildAdminTripsListItems,
} from './utils/admin-trips-list.util';
import {
    addTripCommands,
    copyTripCommands,
} from './utils/admin-trips-navigation.util';

import { editTripCommands } from 'src/app/shared/trip-edit/trip-edit-commands';

const EMPTY_TIME = '—';
/** 向きの切り替えの「両方」。URL には trip_direction を書かない（向きが無い URL が「両方」） */
const DIRECTION_BOTH = 'both';
/** 列車番号の入力が止まってから URL に反映するまでの待ち（打鍵ごとに画面の取得が走らないように） */
const QUERY_URL_DEBOUNCE_MS = 300;

/** 時の上限（翌日の 0 時過ぎは 24・25 時台。余裕を見て 47 まで） */
const MAX_HOUR = 47;
const parseHour = parseIntInRange(0, MAX_HOUR);

/** URL の matrix から絞り込み条件を読む。欠けた名前・読めない値は空 */
function readFilter(paramMap: ParamMap): AdminTripsFilter {
    const station = (name: string): string | null => {
        const param = readUrlParam(paramMap.get(name), parseUuid);
        return param.kind === 'ok' ? param.value : null;
    };
    const hour = (name: string): number | null => {
        const param = readUrlParam(paramMap.get(name), parseHour);
        return param.kind === 'ok' ? param.value : null;
    };
    const group = paramMap.get('group');
    return {
        tripNumber: paramMap.get('trip_number') ?? '',
        operationNumber: paramMap.get('operation_number') ?? '',
        tripClassNames: (paramMap.get('trip_class_names') ?? '')
            .split(',')
            .filter((name) => name !== ''),
        firstStationId: station('first_station_id'),
        lastStationId: station('last_station_id'),
        stopStationId: station('stop_station_id'),
        fromHour: hour('from_hour'),
        toHour: hour('to_hour'),
        group: group === 'multi' || group === 'single' ? group : null,
    };
}

/** 条件を matrix の値にする。空の条件は付けない */
function filterParams(
    filter: AdminTripsFilter,
): Record<string, string | number> {
    return {
        ...(filter.tripNumber !== '' ? { trip_number: filter.tripNumber } : {}),
        ...(filter.operationNumber !== ''
            ? { operation_number: filter.operationNumber }
            : {}),
        ...(filter.tripClassNames.length > 0
            ? { trip_class_names: filter.tripClassNames.join(',') }
            : {}),
        ...(filter.firstStationId !== null
            ? { first_station_id: filter.firstStationId }
            : {}),
        ...(filter.lastStationId !== null
            ? { last_station_id: filter.lastStationId }
            : {}),
        ...(filter.stopStationId !== null
            ? { stop_station_id: filter.stopStationId }
            : {}),
        ...(filter.fromHour !== null ? { from_hour: filter.fromHour } : {}),
        ...(filter.toHour !== null ? { to_hour: filter.toHour } : {}),
        ...(filter.group !== null ? { group: filter.group } : {}),
    };
}

/** 管理の列車のページ（編集者・管理者向け）。ダイヤと向きで列車を探し、編集・コピー・グループ・削除に進む */
@Component({
    selector: 'app-admin-trips',
    templateUrl: './admin-trips.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        MatMenuModule,
        MatProgressBarModule,
        MatSelectModule,
        ControlBandComponent,
        EmptyStateComponent,
        FilterChipsComponent,
        NgTemplateOutlet,
        NotFoundContentComponent,
        OperationNumberTagComponent,
        SegmentToggleComponent,
        TripClassChipComponent,
    ],
})
export class AdminTripsComponent {
    readonly #store = inject(AdminTripsStore);
    readonly #service = inject(AdminTripsService);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #notification = inject(NotificationService);
    readonly #error = inject(ErrorHandlerService);
    readonly #loading = inject(LoadingService);
    readonly #confirm = inject(ConfirmDialogService);
    readonly #dialog = inject(MatDialog);
    readonly #calendarSelectDialog = inject(CalendarSelectDialogService);
    readonly #calendarList = inject(CalendarListState);
    readonly #specialList = inject(SpecialCalendarListState);
    readonly #todaysCalendarList = inject(TodaysCalendarListState);
    readonly #stations = inject(RouteStationListState);

    protected readonly calendarId = this.#store.calendarId;
    protected readonly tripDirection = this.#store.tripDirection;
    protected readonly inbound = ETripDirection.INBOUND;
    protected readonly outbound = ETripDirection.OUTBOUND;
    protected readonly filter = this.#store.filter;
    protected readonly tripNumberQuery = computed(
        () => this.#store.filter().tripNumber,
    );
    protected readonly trips = this.#store.trips;
    protected readonly filteredTrips = this.#store.filteredTrips;
    protected readonly isLoading = this.#store.isLoading;

    protected readonly notFound = signal(false);
    /** 取得に成功した（空の表示は、取り終えてから出す） */
    protected readonly loaded = signal(false);
    protected readonly loadError = signal(false);

    protected readonly directionOptions: readonly SegmentToggleOption[] = [
        { value: DIRECTION_BOTH, label: '両方' },
        { value: ETripDirection.INBOUND, label: '上り' },
        { value: ETripDirection.OUTBOUND, label: '下り' },
    ];

    /** 向きの切り替えの値。向きが無ければ「両方」 */
    protected readonly directionValue = computed(
        () => this.tripDirection() ?? DIRECTION_BOTH,
    );
    /** 両方のときだけ、行に「上り」「下り」の印を出す */
    protected readonly bothDirections = computed(
        () => this.tripDirection() === null,
    );
    /** 行の md 以上の列。両方のときは列車番号の後ろに印の列を足す（Tailwind が拾えるよう全文を書く） */
    protected readonly rowColumns = computed(() => {
        const stop = this.filter().stopStationId !== null;
        if (this.bothDirections()) {
            return stop
                ? 'md:tw-grid-cols-[4.5rem_2rem_4.5rem_6rem_2.75rem_1.25rem_6rem_2.75rem_8rem_minmax(0,1fr)]'
                : 'md:tw-grid-cols-[4.5rem_2rem_4.5rem_6rem_2.75rem_1.25rem_6rem_2.75rem_minmax(0,1fr)]';
        }
        return stop
            ? 'md:tw-grid-cols-[4.5rem_4.5rem_6rem_2.75rem_1.25rem_6rem_2.75rem_8rem_minmax(0,1fr)]'
            : 'md:tw-grid-cols-[4.5rem_4.5rem_6rem_2.75rem_1.25rem_6rem_2.75rem_minmax(0,1fr)]';
    });

    /** ダイヤの欄。定期ダイヤの下に、親にする臨時ダイヤを続ける */
    protected readonly calendarOptions = computed(() =>
        buildAdminTripsCalendarOptions(
            this.#calendarList.calendars(),
            this.#specialList.specials(),
        ),
    );

    readonly #stationNames = computed(
        () =>
            new Map(
                this.#stations
                    .stations()
                    .map((s) => [s.stationId, s.stationName] as const),
            ),
    );

    protected readonly selectedOption = computed(() =>
        this.calendarOptions().find((o) => o.calendarId === this.calendarId()),
    );

    /** 選んだあとの欄の表示。選択肢の表記と同じにする */
    protected readonly selectedLabel = computed(() => {
        const option = this.selectedOption();
        return option ? this.optionLabel(option) : '';
    });

    /** 操作帯の要約の行。「ダイヤ｜方向｜絞り込み」。狭い幅ではダイヤの短い書き方になる */
    protected readonly bandSummary = computed(() => {
        const option = this.selectedOption();
        const direction = this.#directionText();
        const labels = adminTripsFilterLabels(
            this.filter(),
            (id) => this.#stationNames().get(id) ?? EMPTY_TIME,
        );
        return joinSummaryParts([
            option?.isSpecial
                ? option.label
                : option
                  ? formatCalendarSummaryPart({
                        calendarName: option.label,
                        startDate: option.startDate ?? undefined,
                    })
                  : null,
            option ? direction : null,
            option ? formatFilterPart(labels) : null,
        ]);
    });

    protected readonly filterActive = computed(() =>
        isAdminTripsFilterActive(this.#store.filter()),
    );

    /**
     * 空の理由が絞り込みか。停車駅は取得の条件なので、取得が 0 本でも条件のせいになる。
     * 条件が無くて取得が 0 本なら、そのダイヤと向きに列車が無い
     */
    protected readonly emptyByCondition = computed(
        () =>
            this.trips().length > 0 ||
            this.#store.filter().stopStationId !== null,
    );

    protected readonly operationLoadError = signal(false);
    /** 運用番号の取得に失敗していて、運用番号で絞っている（全行が落ちて見える）とき */
    protected readonly operationLoadFailedWhileFiltering = computed(
        () =>
            this.operationLoadError() &&
            this.#store.filter().operationNumber.trim() !== '',
    );

    protected readonly hourOptions = ADMIN_TRIPS_HOUR_OPTIONS;
    protected readonly groupOptions = [
        { value: null, label: 'すべて' },
        { value: 'multi', label: '2 本以上' },
        { value: 'single', label: '1 本だけ' },
    ] as const;

    /** 種別のチップ。選んだダイヤと向きの一覧にある種別のみ（停車駅で絞る前の一覧から） */
    protected readonly classChipOptions = computed(() =>
        tripClassNameOptions(this.#store.unfilteredTrips()).map((name) => ({
            value: name,
            label: name,
        })),
    );
    protected readonly firstStationOptions = computed(() =>
        this.#stationOptions(
            stationIdOptions(this.#store.unfilteredTrips(), 'first'),
        ),
    );
    protected readonly lastStationOptions = computed(() =>
        this.#stationOptions(
            stationIdOptions(this.#store.unfilteredTrips(), 'last'),
        ),
    );
    /** 停車駅は路線の全駅から選ぶ */
    protected readonly stopStationOptions = computed(() =>
        this.#stations
            .stations()
            .map((s) => ({ stationId: s.stationId, name: s.stationName })),
    );

    protected readonly countText = computed(() => {
        // 両方のときは向きを書かない
        const direction =
            this.tripDirection() === null ? '' : `${this.#directionText()} `;
        const total = this.trips().length;
        const shown = this.filteredTrips().length;
        return shown === total
            ? `${direction}${total} 本`
            : `${direction}${total} 本中 ${shown} 本`;
    });

    /** 停車駅で絞っているときだけ、見出しの後ろに足す「・二俣川の時刻」 */
    protected readonly stopCountText = computed(() => {
        const stopId = this.filter().stopStationId;
        return stopId
            ? `・${this.#stationNames().get(stopId) ?? EMPTY_TIME}の時刻`
            : '';
    });

    protected readonly band = viewChild(ControlBandComponent);
    protected readonly tripQueryInput =
        viewChild<ElementRef<HTMLInputElement>>('tripQueryInput');
    readonly #injector = inject(Injector);

    readonly #operationNumberMap = computed(
        () => new Map(Object.entries(this.#store.operationNumbers())),
    );

    /** 一覧の項目。始発の「時」ごとの見出しと列車の行 */
    protected readonly listItems = computed(() =>
        buildAdminTripsListItems(
            this.filteredTrips(),
            this.#operationNumberMap(),
        ),
    );

    /** 向きの表記。向きが無ければ「両方」 */
    #directionText(): string {
        const direction = this.tripDirection();
        return direction === null
            ? '両方'
            : (tripDirectionLabel.get(direction as ETripDirection) ?? '');
    }

    /** 行の「上り」「下り」の印の字 */
    protected directionMark(trip: TripSummaryDto): string {
        return (
            tripDirectionLabel.get(trip.tripDirection as ETripDirection) ?? ''
        );
    }

    #stationOptions(ids: string[]): { stationId: string; name: string }[] {
        return ids.map((id) => ({
            stationId: id,
            name: this.#stationNames().get(id) ?? EMPTY_TIME,
        }));
    }

    #fetchedKey: string | null = null;
    #operationKey: string | null = null;
    #queryTimer: ReturnType<typeof setTimeout> | null = null;

    constructor() {
        // 管理のページはサーバーで描かない（ブラウザで取る）
        if (isPlatformServer(inject(PLATFORM_ID))) return;
        inject(DestroyRef).onDestroy(() => this.#clearQueryTimer());
        // 帯が開いたら列車番号の欄に入力の印（フォーカス）を置く
        effect(() => {
            if (!this.band()?.open()) return;
            afterNextRender(
                () => this.tripQueryInput()?.nativeElement.focus(),
                { injector: this.#injector },
            );
        });
        this.#route.paramMap
            .pipe(takeUntilDestroyed(inject(DestroyRef)))
            .subscribe((paramMap) => {
                const calendarParam = readUrlParam(
                    paramMap.get('calendar_id'),
                    parseUuid,
                );
                const directionParam = readUrlParam(
                    paramMap.get('trip_direction'),
                    parseTripDirectionParam,
                );
                if (
                    calendarParam.kind === 'invalid' ||
                    directionParam.kind === 'invalid'
                ) {
                    this.#markNotFound();
                    return;
                }
                const options = this.calendarOptions();
                if (
                    calendarParam.kind === 'ok' &&
                    !options.some((o) => o.calendarId === calendarParam.value)
                ) {
                    this.#markNotFound();
                    return;
                }
                this.notFound.set(false);
                const urlFilter = readFilter(paramMap);
                // 向きが無い URL は「両方」。移り直さない
                const tripDirection =
                    directionParam.kind === 'ok' ? directionParam.value : null;

                // ダイヤが無ければ、欄の先頭（今日の定期ダイヤがあればそれ）に置き換える
                if (calendarParam.kind === 'missing') {
                    const first = this.#defaultCalendarId(options);
                    if (first === null) return;
                    this.#navigate(first, tripDirection, urlFilter, true);
                    return;
                }

                // 停車駅が変わったら一覧を取り直す（api が駅を通る列車の時刻を返す）
                const key = `${calendarParam.value}/${tripDirection ?? DIRECTION_BOTH}/${urlFilter.stopStationId ?? ''}`;
                const calendarDirectionKey = `${calendarParam.value}/${tripDirection ?? DIRECTION_BOTH}`;
                // ダイヤか向きが変わったら、待っている URL の更新は古い条件のものなので捨てる
                if (!this.#fetchedKey?.startsWith(`${calendarDirectionKey}/`)) {
                    this.#clearQueryTimer();
                }
                // 入力の途中（URL への反映待ち）は、打ち込んだ文字を URL の古い値で戻さない
                const typing = this.#queryTimer !== null;
                const current = this.#store.filter();
                this.#store.setCondition({
                    calendarId: calendarParam.value,
                    tripDirection,
                    filter: typing
                        ? {
                              ...urlFilter,
                              tripNumber: current.tripNumber,
                              operationNumber: current.operationNumber,
                          }
                        : urlFilter,
                });
                this.#fetchOperationNumbers(calendarParam.value);
                // 取り直しが要る条件（ダイヤ・向き・停車駅）が変わっていなければ取り直さない
                if (key === this.#fetchedKey) return;
                this.#fetchedKey = key;
                this.#store.setTrips([]);
                this.#store.setUnfilteredTrips([]);
                this.#fetch(false);
            });
    }

    #clearQueryTimer(): void {
        if (this.#queryTimer !== null) clearTimeout(this.#queryTimer);
        this.#queryTimer = null;
    }

    #markNotFound(): void {
        // 取得中の応答が、見つからない表示のあとで何かを書かないようにする
        this.#store.nextFetchSeq();
        this.#fetchedKey = null;
        this.#operationKey = null;
        this.notFound.set(true);
    }

    #defaultCalendarId(options: AdminTripsCalendarOption[]): string | null {
        const todays = this.#todaysCalendarList.todaysCalendarId();
        if (todays && options.some((o) => o.calendarId === todays)) {
            return todays;
        }
        return options.at(0)?.calendarId ?? null;
    }

    /** keepList が true なら、取り直しの間も前の一覧を出したままにする（書き込みのあとの取り直し） */
    #fetch(forceReload: boolean, keepList = false): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        if (!keepList) this.loaded.set(false);
        this.loadError.set(false);
        this.#service
            .fetch(
                calendarId,
                this.tripDirection(),
                this.#store.filter().stopStationId,
                forceReload,
            )
            .subscribe((result) => {
                if (result === 'stale') return;
                if (result === 'failed') {
                    this.loadError.set(true);
                    this.#notification.open('データの取得に失敗しました', 'OK');
                    return;
                }
                this.loaded.set(true);
            });
    }

    /**
     * 運用番号の対応を、選んだダイヤのぶん取る。臨時ダイヤなら親の定期ダイヤのぶんも
     * （定期の列車に臨時の運用の id が混ざることがあるため）。ダイヤが変わったときだけ取り直す
     */
    #fetchOperationNumbers(calendarId: string): void {
        if (calendarId === this.#operationKey) return;
        this.#operationKey = calendarId;
        this.operationLoadError.set(false);
        this.#store.setOperationNumbers({});
        const special = this.#specialList
            .specials()
            .find((s) => s.calendarId === calendarId);
        const ids = [
            ...new Set([calendarId, ...(special?.parentCalendarIds ?? [])]),
        ];
        this.#service.fetchOperationNumbers(ids).subscribe((result) => {
            if (result === 'failed') {
                // 次の条件の変化と「再読み込み」で取り直せるように、取得済みの印を戻す
                this.#operationKey = null;
                this.operationLoadError.set(true);
                this.#notification.open('運用番号を取得できませんでした', 'OK');
            }
        });
    }

    protected reload(): void {
        this.#operationKey = null;
        const calendarId = this.calendarId();
        if (calendarId) this.#fetchOperationNumbers(calendarId);
        this.#fetch(true);
    }

    #navigate(
        calendarId: string,
        tripDirection: number | null,
        filter: AdminTripsFilter,
        replaceUrl: boolean,
    ): void {
        this.#clearQueryTimer();
        notifyNavigationFailure(
            this.#router.navigate(
                [
                    '/admin/trips',
                    {
                        calendar_id: calendarId,
                        ...(tripDirection !== null
                            ? { trip_direction: tripDirection }
                            : {}),
                        ...filterParams(filter),
                    },
                ],
                { replaceUrl },
            ),
            this.#notification,
        );
    }

    protected onCalendarChange(calendarId: string): void {
        this.#navigate(calendarId, this.tripDirection(), this.filter(), false);
    }

    protected onDirectionChange(value: string | number): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        this.#navigate(
            calendarId,
            value === DIRECTION_BOTH ? null : Number(value),
            this.filter(),
            false,
        );
    }

    /** ダイヤの欄の表記。定期は「2026/3/14改正 平日ダイヤ」、臨時は名前のみ */
    protected optionLabel(option: AdminTripsCalendarOption): string {
        return option.isSpecial
            ? option.label
            : formatCalendarSummaryLabel({
                  calendarName: option.label,
                  startDate: option.startDate ?? undefined,
              });
    }

    /** 操作帯の「解除」。ダイヤと向き以外の条件を空にする */
    protected onClearFilter(): void {
        this.#applyFilter(EMPTY_ADMIN_TRIPS_FILTER, true);
    }

    /** 選んだ条件をすぐ画面に反映し、URL は履歴を積まずに置き換える */
    protected onFilterChange(patch: Partial<AdminTripsFilter>): void {
        this.#applyFilter({ ...this.filter(), ...patch }, true);
    }

    protected onClassChange(values: FilterChipValue[]): void {
        this.onFilterChange({ tripClassNames: values.map(String) });
    }

    protected onQueryInput(event: Event): void {
        this.#onTextInput({
            tripNumber: (event.target as HTMLInputElement).value,
        });
    }

    protected onOperationInput(event: Event): void {
        this.#onTextInput({
            operationNumber: (event.target as HTMLInputElement).value,
        });
    }

    #applyFilter(filter: AdminTripsFilter, replaceUrl: boolean): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        this.#store.setCondition({
            calendarId,
            tripDirection: this.tripDirection(),
            filter,
        });
        this.#navigate(calendarId, this.tripDirection(), filter, replaceUrl);
    }

    /** 文字を打つ欄（列車番号・運用番号）。画面は先に絞り、URL は入力が止まってから置き換える */
    #onTextInput(patch: Partial<AdminTripsFilter>): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        const filter = { ...this.filter(), ...patch };
        this.#store.setCondition({
            calendarId,
            tripDirection: this.tripDirection(),
            filter,
        });
        this.#clearQueryTimer();
        this.#queryTimer = setTimeout(() => {
            this.#queryTimer = null;
            // 待つ間に別の欄も打たれているので、書く時点の条件を使う
            this.#navigate(
                calendarId,
                this.tripDirection(),
                this.filter(),
                true,
            );
        }, QUERY_URL_DEBOUNCE_MS);
    }

    /** 追加の画面へ。両方のときは、メニューで選んだ向きで移る */
    protected addTrip(tripDirection: number): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        notifyNavigationFailure(
            this.#router.navigate(addTripCommands(calendarId, tripDirection)),
            this.#notification,
        );
    }

    protected stationTime(
        stationId: string | null,
        time: string | null,
    ): string {
        if (stationId === null) return EMPTY_TIME;
        const name = this.#stationNames().get(stationId) ?? EMPTY_TIME;
        return `${name} ${this.formatTime(time)}`;
    }

    /** 駅名。駅が無ければ「—」 */
    protected stationName(stationId: string | null): string {
        if (stationId === null) return EMPTY_TIME;
        return this.#stationNames().get(stationId) ?? EMPTY_TIME;
    }

    /** "HH:mm:ss" の先頭 5 文字。日をまたぐ列車も、全線時刻表と同じくそのまま出す */
    protected formatTime(time: string | null): string {
        return time === null ? EMPTY_TIME : time.slice(0, 5);
    }

    /** 停車駅で絞っているときの、その駅の時刻（「二俣川 07:31」） */
    protected stopTimeText(trip: TripSummaryDto): string {
        return this.stationTime(this.filter().stopStationId, trip.stationTime);
    }

    protected edit(trip: TripSummaryDto): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        const isSpecial = this.calendarOptions().some(
            (o) => o.calendarId === calendarId && o.isSpecial,
        );
        const commands = editTripCommands(
            trip,
            { calendarId, isSpecial },
            new Set(this.#specialList.specials().map((s) => s.calendarId)),
        );
        if (!commands) return;
        notifyNavigationFailure(
            this.#router.navigate(commands),
            this.#notification,
        );
    }

    protected copy(trip: TripSummaryDto): void {
        this.#calendarSelectDialog
            .open()
            .afterClosed()
            .subscribe((targetCalendarId) => {
                if (!targetCalendarId) return;
                notifyNavigationFailure(
                    this.#router.navigate(
                        copyTripCommands(trip.tripBlockId, targetCalendarId),
                    ),
                    this.#notification,
                );
            });
    }

    /** グループの窓を開く。グループを変えて閉じたら、前の一覧を出したまま取り直す */
    protected openGroupDialog(trip: TripSummaryDto): void {
        this.#dialog
            .open<
                AdminTripsGroupDialogComponent,
                AdminTripsGroupDialogData,
                AdminTripsGroupDialogResult
            >(AdminTripsGroupDialogComponent, {
                width: '640px',
                maxWidth: '95vw',
                // Esc や背景のクリックで閉じると、変えたことが伝わらず古い一覧が残る
                disableClose: true,
                autoFocus: false,
                data: {
                    trip,
                    candidates: this.#store.unfilteredTrips(),
                    operationNumbers: this.#store.operationNumbers(),
                },
            })
            .afterClosed()
            .subscribe((result) => {
                if (result?.changed) this.#fetch(true, true);
            });
    }

    protected remove(trip: TripSummaryDto): void {
        this.#confirm
            .open({
                width: '480px',
                data: {
                    title: '列車を削除する',
                    html: `<p>${trip.tripNumber}列車を削除しますか？この操作は元に戻すことができません。</p>`,
                    cancelButtonText: 'キャンセル',
                    goButtonText: '削除する',
                    goButtonColor: 'warn',
                },
            })
            .afterClosed()
            .subscribe(async (done) => {
                if (!done) return;
                this.#loading.open();
                try {
                    await lastValueFrom(this.#service.deleteTrip(trip));
                } catch (error) {
                    this.#loading.close();
                    this.#error.handleError(error as Error);
                    this.#notification.open(
                        adminErrorMessage(error, {
                            fallback: '削除できませんでした',
                            forbidden: '削除する権限がありません',
                        }),
                        'OK',
                    );
                    return;
                }
                this.#loading.close();
                this.#notification.open('削除しました', 'OK');
                this.#fetch(true, true);
            });
    }
}
