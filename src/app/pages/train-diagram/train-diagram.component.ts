import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    computed,
    effect,
    inject,
    makeStateKey,
    PLATFORM_ID,
    signal,
    TransferState,
    untracked,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { isPlatformServer, Location } from '@angular/common';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { calendarCacheTag } from 'src/app/core/ssr/cache-control';
import { afterFirstRender } from 'src/app/core/ssr/first-render';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import {
    formatCalendarSummaryLabel,
    formatCalendarSummaryPart,
} from 'src/app/core/utils/format-calendar-summary-label.util';
import { formatPageTitle } from 'src/app/core/utils/format-page-title.util';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { transferredToday } from 'src/app/core/ssr/transferred-today';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { runIntervalInBrowser } from 'src/app/core/utils/run-interval-in-browser';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import {
    calendarSelectionUrlParams,
    decodeCalendarSelection,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import { buildTripOperationIndex } from './utils/build-trip-operation-index.util';
import { neighborTripInOperation } from './utils/neighbor-trip-in-operation.util';
import { findTripByQuery } from './utils/find-trip-by-query.util';
import { pickTripOperationList } from 'src/app/shared/pick-trip-operation-list.util';
import { formatRouteFilterPart } from 'src/app/shared/control-band/control-band-summary.util';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { OperationPostCardService } from 'src/app/shared/operation-post-card/operation-post-card.service';
import { PartialFailureNoticeComponent } from 'src/app/shared/partial-failure-notice/partial-failure-notice.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { FilterChipOption } from 'src/app/shared/filter-chips/filter-chip-option.type';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { buildStationNameById } from 'src/app/shared/station-name-by-id.util';
import { TrainDiagramControllerComponent } from './components/train-diagram-controller/train-diagram-controller.component';
import { TrainDiagramInfoPanelComponent } from './components/train-diagram-info-panel/train-diagram-info-panel.component';
import { TrainDiagramLegendComponent } from './components/train-diagram-legend/train-diagram-legend.component';
import {
    DiagramJumpRequest,
    StationTimetableLink,
    TrainDiagramChartComponent,
} from './components/train-diagram-chart/train-diagram-chart.component';
import { TrainDiagramSelectedTripInfo } from './interfaces/train-diagram-selected-trip-info.interface';
import { TrainDiagramService } from './services/train-diagram.service';
import {
    DiagramDirectionFilter,
    TrainDiagramStore,
} from './stores/train-diagram.store';
import {
    buildDiagramBase,
    buildDiagramLayout,
    buildDiagramPrelude,
    buildSelectedTripInfo,
} from './utils/build-diagram-model.util';
import { filterTripBlocksByDirection } from './utils/filter-trip-blocks-by-direction.util';
import { StationAxisObservation } from './utils/fit-station-axis.util';
import {
    DIAGRAM_START_HOUR,
    formatTimeParam,
    nextZoomStep,
    railwayMinuteOfDay,
} from './utils/diagram-timeline.util';
import {
    formatTrainDiagramParams,
    parseTrainDiagramParams,
} from './utils/train-diagram-url.util';
import {
    formatDiagramDateLabel,
    formatTrainDiagramSummary,
} from './utils/train-diagram-summary.util';
import { buildRouteOptions } from './utils/build-route-options.util';
import { AdPlaceholderComponent } from 'src/app/shared/ad-placeholder/ad-placeholder.component';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';

/**
 * サーバーが「今日」（引数なしで開いたときの日付モードの日）に使った営業日。
 * ブラウザの最初の描画で同じ日を使い、年や日の境目で HTML とずれないようにする
 */
const TODAY_KEY = makeStateKey<string>('train-diagram-today');

/** highlightedTripIds の既定値（何も選んでいないとき）。参照を使い回して余計な再計算を避ける。 */
const EMPTY_TRIP_ID_SET: ReadonlySet<string> = new Set();

@Component({
    selector: 'app-train-diagram',
    templateUrl: './train-diagram.component.html',
    styleUrl: './train-diagram.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AdPlaceholderComponent,
        MatProgressBarModule,
        ControlBandComponent,
        EmptyStateComponent,
        NotFoundContentComponent,
        PartialFailureNoticeComponent,
        SkeletonBarComponent,
        TrainDiagramControllerComponent,
        TrainDiagramLegendComponent,
        TrainDiagramChartComponent,
        TrainDiagramInfoPanelComponent,
    ],
})
export class TrainDiagramComponent {
    protected readonly adSlots = AD_SLOTS;
    readonly #destroyRef = inject(DestroyRef);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #location = inject(Location);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));
    readonly #transferState = inject(TransferState);
    readonly #ssrResponse = inject(SsrResponse);
    readonly #pageMeta = inject(PageMeta);
    readonly #pageNotFound = inject(PageNotFound);

    /** URL に値があるのに不正、または存在しないダイヤのとき true（本体の代わりに見つからない表示を出す） */
    readonly notFound = signal(false);
    readonly #store = inject(TrainDiagramStore);
    readonly #operationPostCardService = inject(OperationPostCardService);
    readonly #notificationService = inject(NotificationService);
    readonly #timetableDiagramService = inject(TrainDiagramService);
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #agencyListState = inject(AgencyListState);
    readonly #calendarListState = inject(CalendarListState);
    readonly #specialCalendarListState = inject(SpecialCalendarListState);

    readonly isLoading = this.#store.isLoading;
    readonly hasFetchedTrainDiagram = this.#store.hasFetchedTrainDiagram;
    readonly partialFailure = this.#store.partialFailure;
    /** 骨組みの駅の行の数（画面 1 枚分を埋める数。あふれた分はカードが隠す） */
    readonly skeletonStationRows = Array.from({ length: 16 }, (_, i) => i);
    readonly calendarId = this.#store.calendarId;
    /** 選んでいる臨時ダイヤ（定期・日付モードなら null） */
    readonly specialId = this.#store.specialId;
    /** ダイヤの欄に並べる臨時ダイヤ */
    readonly specials = this.#specialCalendarListState.specials;
    /** 選んでいる臨時ダイヤの名前（一覧に無ければ null） */
    readonly specialName = computed(() => {
        const specialId = this.specialId();
        if (!specialId) return null;
        return (
            this.specials().find((s) => s.calendarId === specialId)
                ?.calendarName ?? null
        );
    });
    /** 日付モードで開いた日（yyyy-MM-dd）。ダイヤで開いたときは null */
    readonly date = this.#store.date;
    /** 日付モードの要約・題名に出す日付（例「2027/3/19（金）」）。ダイヤで開いたときは null */
    readonly dateLabel = computed(() => {
        const date = this.date();
        return !this.calendarId() && date ? formatDiagramDateLabel(date) : null;
    });
    readonly selectedRouteIds = this.#store.selectedRouteIds;
    readonly pxPerMinute = this.#store.pxPerMinute;
    /**
     * Task 13 フィックス: 縦の縮尺の手動値（Ctrl+ホイール・ピンチで明示的に入れた値）。
     * null = 自動。実際に使う縮尺は #effectiveAxisPxPerMinute（自動時は観測のある
     * 駅間の最小所要分から決める）。
     */
    readonly axisPxPerMinute = this.#store.axisPxPerMinute;
    readonly jumpRequest = signal<DiagramJumpRequest | null>(null);
    /** 列車番号・運用番号の検索で見つからなかった直後か */
    readonly searchNotFound = signal(false);
    private readonly controlBand = viewChild(ControlBandComponent);
    #jumpSeq = 0;

    /**
     * Task 13: 情報カード（train-diagram-info-panel）の自身の高さ（ResizeObserver 由来）。
     * カードを閉じたら 0 に戻す。chart の bottomInset（図の下の余白）の元になる。
     */
    readonly infoPanelHeight = signal(0);
    /** 選択中はカードの高さ + 16、それ以外は 0（カードで図の下が隠れないための余白）。 */
    readonly bottomInset = computed(() =>
        this.selectedTripId() ? this.infoPanelHeight() + 16 : 0,
    );

    /** 1 秒ごとの時計（今日のダイヤのときの現在時刻の線と「今」ボタン用） */
    readonly #now = signal(new Date());
    /** 最初の描画の間だけ持つ、サーバーが決めた今日（最初の 1 秒の更新で手放す） */
    readonly #hydratedToday = signal<string | null>(null);
    #hydratedTodayCaptured = false;

    readonly directionFilter = this.#store.directionFilter;
    readonly stationAxis = this.#store.stationAxis;
    readonly tripBlocksByDirection = this.#store.tripBlocksByDirection;
    /**
     * 方向フィルタ（上り/下り/両方）で絞り込んだ tripBlocksByDirection。chart には
     * この絞り込み済み Record を渡すことで chart 側を変更せずに描画列車を絞る。
     */
    readonly filteredTripBlocksByDirection = computed(() =>
        filterTripBlocksByDirection(
            this.tripBlocksByDirection(),
            this.directionFilter(),
        ),
    );
    readonly selectedTripId = this.#store.selectedTripId;
    /**
     * 選んだ列車が属するつながり（種別変更・列番変更で継走する列車）の全 tripId。
     * chart はこの集合の線をまとめて強調する。情報カードは selectedTripId（押した列車）のまま。
     */
    readonly highlightedTripIds = computed<ReadonlySet<string>>(() => {
        const tripId = this.selectedTripId();
        if (!tripId) {
            return EMPTY_TRIP_ID_SET;
        }
        return this.tripIdsByChainOf().get(tripId) ?? new Set([tripId]);
    });
    /**
     * G12: 表示条件（路線/方向/ダイヤ）に一致する列車が1本も無いか（ロード完了後のみ判定）。
     * mockup-07 の空状態を chart の代わりに表示する。
     */
    readonly isEmpty = computed(() => {
        if (!this.hasFetchedTrainDiagram()) return false;
        return !Object.values(this.filteredTripBlocksByDirection())
            .flat()
            .some((block) => (block.trips?.length ?? 0) > 0);
    });
    readonly operationSightingTimeCrossSections =
        this.#store.operationSightingTimeCrossSections;

    readonly todaysCalendarIds =
        this.#todaysCalendarListState.todaysCalendarIds;
    readonly #routeStations = this.#routeStationListState.routeStations;
    readonly #agencies = this.#agencyListState.agencies;
    readonly #calendars = this.#calendarListState.calendars;
    /** 題名。ダイヤは取ったデータから作る */
    readonly pageTitle = computed(() => {
        const calendar = this.#calendars().find(
            (c) => c.calendarId === this.calendarId(),
        );
        return formatPageTitle('ダイヤグラム', [
            this.dateLabel() ??
                (calendar ? formatCalendarSummaryLabel(calendar) : null),
            this.specialName(),
        ]);
    });
    /** 今日を見ているか。ダイヤで開いたときは今日のダイヤか、日付モードでは今日の日付か */
    readonly isTodaySelected = computed(() => {
        const date = this.date();
        if (!this.calendarId() && date) {
            // 最初の描画は、サーバーが決めた今日と比べる（日の境目でハイドレーションがずれないように）
            return (
                date === (this.#hydratedToday() ?? railwayDateKey(this.#now()))
            );
        }
        // 臨時を選んでいるときは、その臨時が今日走るときだけ今日（定期の親が今日でも、臨時の日とは限らない）
        const specialId = this.specialId();
        if (specialId) {
            return this.#todaysCalendarListState
                .todaysSpecialCalendarIds()
                .has(specialId);
        }
        return this.todaysCalendarIds().includes(this.calendarId() ?? '');
    });
    /** 駅名から駅別時刻表へ移るリンクの元。下りだけ絞っているときは下り、それ以外は上り */
    readonly stationTimetableLink = computed<StationTimetableLink | null>(
        () => {
            // ダイヤで開いたときはそのダイヤ。日付モードはその日の定期のダイヤ（臨時は付けない）
            const byCalendar = this.calendarId();
            const calendarId = byCalendar ?? this.#regularCalendarIdOfDay();
            if (!calendarId) return null;
            return {
                calendarId,
                specialId: byCalendar ? this.specialId() : null,
                tripDirection: this.directionFilter() === 'down' ? 1 : 0,
            };
        },
    );
    /** その日の定期のダイヤ（日付モードからダイヤへ切り替えるときにも使う） */
    readonly #regularCalendarIdOfDay = computed(
        () =>
            this.#store
                .activeCalendars()
                .find((calendar) => calendar.kind === 'regular')?.calendarId ??
            this.#todaysCalendarListState.todaysCalendarId() ??
            this.#calendars()[0]?.calendarId ??
            null,
    );
    /** 情報カードの運用表リンクに使うダイヤ。日付モードは選んだ列車のダイヤ */
    readonly infoCalendarId = computed(
        () =>
            this.calendarId() ??
            this.#linkCalendarIdOf(
                this.#allTrips().find(
                    (t) => t.tripId === this.selectedTripId(),
                ),
            ) ??
            null,
    );
    /**
     * 臨時ダイヤの calendarId。この calendarId の列車を破線で描く。
     * 日付モードはその日の臨時すべて、臨時 S を選んだときは S だけ
     */
    readonly #specialCalendarIds = computed<ReadonlySet<string>>(() => {
        const specialId = this.specialId();
        if (specialId) return new Set([specialId]);
        return new Set(
            this.#store
                .activeCalendars()
                .filter((calendar) => calendar.kind === 'special')
                .map((calendar) => calendar.calendarId),
        );
    });
    /**
     * 「今」の表示（今へボタン・現在時刻の線と凡例）を出すか。@if で要素が増える表示だけがこれを使う。
     * サーバーは今日のダイヤを取らず false で描くので、ブラウザも最初の描画までは false にそろえる（spec 5.3）
     */
    readonly showTodayParts = afterFirstRender(this.isTodaySelected, false);

    /** 細帯の要約に出す路線チップの選択肢（チップと同じ組み立て。ずれると要約の「○○の N 路線」がチップと合わない） */
    readonly #routeOptions = computed<FilterChipOption[]>(() =>
        buildRouteOptions(this.#routeStations(), this.#agencies()),
    );

    /** 畳んだ 1 行の要約。例「平日」「下り」「路線：本線」。 */
    readonly bandSummary = computed(() =>
        formatTrainDiagramSummary({
            routes: formatRouteFilterPart(
                this.#routeOptions(),
                this.selectedRouteIds(),
            ),
            calendar:
                this.dateLabel() ??
                formatCalendarSummaryPart({
                    calendarName: this.#calendars().find(
                        (c) => c.calendarId === this.calendarId(),
                    )?.calendarName,
                }),
            special: this.specialName(),
            direction: this.directionFilter(),
        }),
    );

    readonly nowMinute = computed(() =>
        this.showTodayParts() ? railwayMinuteOfDay(this.#now()) : null,
    );

    readonly #stationNameById = computed(() =>
        buildStationNameById(this.#routeStations()),
    );

    /**
     * つながりごとの観測の覚え書き。観測は列車の times と駅の並びだけで決まり、方向フィルタに
     * よらない（「両方」のつながりは「上り」「下り」のつながりの和）ため、方向を切り替えても
     * 作り直さずに済む（task-23）。列車データか駅の並びが変わったら捨てる。
     */
    #observationCache: {
        source: unknown;
        axisKey: string;
        byChain: Map<string, StationAxisObservation[]>;
    } | null = null;

    #observationCacheFor(
        source: unknown,
        axisKey: string,
    ): Map<string, StationAxisObservation[]> {
        const cache = this.#observationCache;
        if (cache && cache.source === source && cache.axisKey === axisKey) {
            return cache.byChain;
        }
        const byChain = new Map<string, StationAxisObservation[]>();
        this.#observationCache = { source, axisKey, byChain };
        return byChain;
    }

    readonly #itineraryLinks = this.#store.itineraryLinks;
    /** 見ているダイヤ（日付モードはその日）の運用の id。列車の運用の行はこの中から選ぶ */
    readonly #allowedOperationIds = computed<ReadonlySet<string>>(
        () => new Set(this.#store.operationIds()),
    );

    /** 土台（全列車・方向前のつながりの端・標準の運転時間）。列車データと運用のつながりだけで決まる。 */
    readonly #diagramBase = computed(() =>
        buildDiagramBase({
            tripBlocksByDirection: this.tripBlocksByDirection(),
            itineraryLinks: this.#itineraryLinks(),
            allowedOperationIds: this.#allowedOperationIds(),
        }),
    );

    /**
     * 縦の縮尺に依らない前段（つながり・観測・最小二乗で合わせた軸）。
     * 本体は utils/build-diagram-model.util.ts の純関数。縦の縮尺・横の縮尺・選択では作り直さない。
     */
    readonly #diagramPrelude = computed(() => {
        const tripBlocksByDirection = this.tripBlocksByDirection();
        return buildDiagramPrelude({
            tripBlocksByDirection,
            stationAxis: this.stationAxis(),
            directionFilter: this.directionFilter(),
            itineraryLinks: this.#itineraryLinks(),
            allowedOperationIds: this.#allowedOperationIds(),
            observationCacheFor: (axisKey) =>
                this.#observationCacheFor(tripBlocksByDirection, axisKey),
        });
    });

    /** 縦の縮尺を受けて座標（駅の行・線・折り返し）を出す後段。横の縮尺・スクロール・選択では作り直さない。 */
    readonly #layout = computed(() =>
        buildDiagramLayout({
            base: this.#diagramBase(),
            prelude: this.#diagramPrelude(),
            axisPxPerMinute: this.axisPxPerMinute(),
            stationNameById: this.#stationNameById(),
            itineraryLinks: this.#itineraryLinks(),
            specialCalendarIds: this.#specialCalendarIds(),
            allowedOperationIds: this.#allowedOperationIds(),
            now: new Date(),
        }),
    );

    /**
     * 縦の縮尺（px/分）。手動値（axisPxPerMinute が非 null）があればそれを使い、無ければ
     * 観測のある駅間の最小所要分が最小行高ちょうどになるよう自動で決める（Task 13 フィックス）。
     */
    readonly effectiveAxisPxPerMinute = computed(
        () => this.#layout().effectiveAxisPxPerMinute,
    );
    readonly stationRows = computed(() => this.#layout().stationRows);
    readonly bodyHeight = computed(() => this.#layout().bodyHeight);
    /** 列車の線（隣の行・折り返しリンクとの衝突を避けるため y を移し替え済み）。 */
    readonly diagramLines = computed(() => this.#layout().diagramLines);

    /** tripId → 運用。検索と、情報のカードの前後の列車で使う */
    readonly #tripOperationIndex = computed(() =>
        buildTripOperationIndex(this.#allTrips(), this.#allowedOperationIds()),
    );

    /** 選んだ列車の、同じ運用の前・次の列車が今の図にあるか */
    protected readonly neighborAvailability = computed(() => {
        const current = this.selectedTripId();
        const index = this.#tripOperationIndex();
        const lines = this.diagramLines();
        // 運用の無い列車・今の絞り込みで描かれていない列車は、ボタンを出さない
        if (
            !current ||
            !index.has(current) ||
            !lines.some((line) => line.tripId === current)
        ) {
            return { prev: null, next: null };
        }
        return {
            prev: neighborTripInOperation(current, -1, index, lines) !== null,
            next: neighborTripInOperation(current, 1, index, lines) !== null,
        };
    });
    /** 折り返しの⊐字リンク（重ならないよう段組み・隙間確保済み）。chart が線より前に描く。 */
    readonly turnbackLinks = computed(() => this.#layout().turnbackLinks);
    /** 凡例の回送見本の表示条件。 */
    readonly hasDeadhead = computed(() => this.#layout().hasDeadhead);
    /** 描いている線に臨時ダイヤの列車が 1 本でもあるか。凡例の「臨時」の表示条件。 */
    readonly hasSpecial = computed(() => this.#layout().hasSpecial);
    /** 描いている線に出庫（◯）の印を持つものが 1 本でもあるか。凡例の見本の表示条件。 */
    readonly hasDepotOut = computed(() => this.#layout().hasDepotOut);
    /** 描いている線に入庫（△）の印を持つものが 1 本でもあるか。凡例の見本の表示条件。 */
    readonly hasDepotIn = computed(() => this.#layout().hasDepotIn);
    /** 描いている線に運番変更（□）の印を持つものが 1 本でもあるか。凡例の見本の表示条件。 */
    readonly hasTransfer = computed(() => this.#layout().hasTransfer);
    /** tripId → そのつながりの全 tripId の集合。同じ chain 内の列車をまとめて強調するために使う。 */
    readonly tripIdsByChainOf = computed(
        () => this.#diagramPrelude().tripIdsByChainOf,
    );
    readonly #allTrips = computed(() => this.#diagramBase().allTrips);

    readonly selectedTripInfo = computed<TrainDiagramSelectedTripInfo | null>(
        () =>
            buildSelectedTripInfo(
                {
                    allTrips: this.#allTrips(),
                    finalDestinationStationIdByTripId:
                        this.#diagramPrelude()
                            .finalDestinationStationIdByTripId,
                },
                {
                    selectedTripId: this.selectedTripId(),
                    stationNameById: this.#stationNameById(),
                    operationSightingTimeCrossSections:
                        this.operationSightingTimeCrossSections(),
                    isTodaySelected: this.isTodaySelected(),
                    calendarId: this.calendarId(),
                    specialId: this.specialId(),
                    allowedOperationIds: this.#allowedOperationIds(),
                },
            ),
    );

    readonly #firstLoadDone = signal(false);
    /** 表示に効く値の鍵（calendar_id|route_ids|direction）。time だけが変わったときは何もしない */
    #lastParamsKey: string | null = null;
    /**
     * 最新の「左端の分」（I1: スクロール由来の onLeftMinuteChange・初回ジャンプで更新）。
     * scroll のたびに Router.navigate すると resolver 再実行・GA page_view・
     * ローディング表示が起きるため、scroll 時は Location.replaceState のみで URL を
     * 書き換える（#navigate を通らない）。その結果 route.snapshot.params.time は
     * scroll 後は古いままになるため、#navigate はこの値で time を上書きして使う。
     */
    #leftMinute: number | null = null;
    /**
     * Router を通さずに書き換えた路線・方向（#replaceViewParams）。route.snapshot.params
     * には反映されないため、URL を組み立てるたびに重ねる。Router を通す遷移（#navigate）で
     * URL に載ったら空に戻す。
     */
    #viewParamOverrides: Record<string, string> = {};
    /**
     * URL の trip_id で開いたとき、取得が済んでから選ぶ列車（選ぶか捨てるまで入っている）。
     * 入っている間は、URL の trip_id を選びの変更で書き換えない。
     */
    readonly #pendingTripId = signal<string | null>(null);
    /** I3: chart が隠れていたかの直前値（隠れた→見えるの立ち上がりだけを検出するため） */
    #wasChartHidden = false;

    constructor() {
        // 取ったデータで題名を詳しくする（spec 5.1。題名のためだけに API を叩かない）
        // 見つからない間は動かさない（PageNotFound.mark() の題名を上書きしない）
        effect(() => {
            if (this.notFound()) return;
            this.#pageMeta.setTitle(this.pageTitle());
        });

        runIntervalInBrowser(1000, () => {
            this.#now.set(new Date());
            this.#hydratedToday.set(null);
        });

        // 自分が運用目撃情報を投稿したとき、この画面に出ている充当編成を取り直す
        this.#operationPostCardService.submitEvent$
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe(() => void this.#refetchSightingsAfterPost());

        // ストアは訪問をまたいで残る。前の訪問の「取り終えた」で前の図が一瞬出ないようにする
        this.#store.setHasFetchedTrainDiagram(false);

        // I3: chart が隠れていた（列車を取る前の骨組み、または表示条件に合う列車が
        // 無い isEmpty）状態から見える状態に戻ったら、chart は再生成されて jumpRequest を
        // 読み直す（最後の要求が初期表示時刻のことが多い）ため、最新の左端の分へ
        // 跳び直して表示位置の喪失を防ぐ。ダイヤを替える取得も骨組みを経由する。
        effect(() => {
            const chartHidden =
                this.notFound() ||
                !this.hasFetchedTrainDiagram() ||
                this.isEmpty();
            const wasChartHidden = this.#wasChartHidden;
            this.#wasChartHidden = chartHidden;
            if (wasChartHidden && !chartHidden) {
                this.#requestJump(this.#leftMinute ?? 0, 'start');
            }
        });

        // URL の trip_id の列車は、取得が済んでから選ぶ。上の effect の「start」の跳びより
        // あとに動かすため、あとに宣言する（開いたときの位置は trip_id → time → 今の時刻）
        effect(() => {
            // サーバーでは選ばない（今日の目撃をサーバーから取って、長く置く HTML に焼き込まないため）
            if (this.#isServer) return;
            const tripId = this.#pendingTripId();
            if (!tripId || this.notFound() || !this.hasFetchedTrainDiagram()) {
                return;
            }
            untracked(() => {
                this.#pendingTripId.set(null);
                // 図に無い・今の絞り込みで描いていない列車は、黙って捨てて URL から消す
                if (!this.#selectAndCenter(tripId)) {
                    this.#writeTripIdToUrl();
                }
            });
        });

        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                // Router を通った遷移では URL が正。書き換え分（#replaceViewParams）は捨てる。
                this.#viewParamOverrides = {};
                const { params, needsReplace } = parseTrainDiagramParams(
                    paramMap,
                    {
                        today: this.#today(),
                        routeIds: this.#defaultRouteIds(),
                        knownRouteIds: new Set(
                            this.#routeStations().map((route) => route.routeId),
                        ),
                        now: new Date(),
                    },
                );

                // 値があるのに不正、または路線の一覧に無い路線なら、見つからない表示にして取得しない
                if (params.notFound) {
                    this.#markNotFound();
                    return;
                }
                if (this.notFound()) {
                    this.notFound.set(false);
                    this.#pageNotFound.clear();
                }
                // 読めない trip_id は見つからない表示にせず、URL から消す
                if (
                    params.tripIdParam.kind === 'invalid' &&
                    !needsReplace &&
                    !this.#isServer
                ) {
                    this.#pendingTripId.set(null);
                    this.#writeTripIdToUrl();
                }

                const {
                    calendarId,
                    specialId,
                    date,
                    routeIds: resolvedRouteIds,
                    direction: directionFilter,
                    startMinute,
                } = params;

                // 引数なし（今日の日付モード）は、補う値が決まっていて取得を進める
                const needsFill = params.hasMissing && !params.implicitToday;
                if (needsFill) {
                    // 取得を始めない遷移でも世代を進め、前の URL の遅れた取得の結果を捨てる
                    this.#store.nextFetchSeq();
                    this.#lastParamsKey = null;
                }

                // サーバーでは今日のダイヤ・今の時刻で補わない。骨組みのまま返し、ブラウザで補う（spec 13.2）。
                // ただし引数なし（今日の日付モード）は、サーバーも今日の日付で描く
                if (this.#isServer && needsFill) return;

                if (needsReplace) {
                    // window= の古いリンクを time= へ正規化する際、direction 等の他パラメータを落とさない
                    this.#router.navigate(
                        ['/train-diagram', formatTrainDiagramParams(params)],
                        { replaceUrl: true },
                    );
                    return;
                }

                const paramsKey = this.#paramsKey(
                    calendarId,
                    specialId,
                    date,
                    resolvedRouteIds,
                    directionFilter,
                );
                if (this.#lastParamsKey === paramsKey) {
                    return;
                }
                this.#lastParamsKey = paramsKey;

                const calendarChanged =
                    this.#store.calendarId() !== calendarId ||
                    this.#store.specialId() !== specialId ||
                    this.#store.date() !== date;

                if (calendarId) {
                    this.#ssrResponse.addCacheTags(
                        specialId
                            ? [
                                  calendarCacheTag(calendarId),
                                  calendarCacheTag(specialId),
                              ]
                            : [calendarCacheTag(calendarId)],
                    );
                }
                this.#store.setCalendarId(calendarId ?? null);
                this.#store.setSpecialId(specialId);
                this.#store.setDate(date);
                if (calendarId && this.#store.activeCalendars().length > 0) {
                    // 日付モードで取ったダイヤの組を、ダイヤで開いたときに残さない
                    this.#store.setActiveCalendars([]);
                }
                this.#store.setSelectedRouteIds(resolvedRouteIds);
                this.#store.setDirectionFilter(directionFilter);
                this.#store.setSelectedTripId(null);
                this.#pendingTripId.set(
                    params.tripIdParam.kind === 'ok'
                        ? params.tripIdParam.value
                        : null,
                );

                if (!this.#firstLoadDone()) {
                    // M2: 正規化を素通りした（=parseTimeParam が有効値を返す）はずの経路だが、
                    // 上の window 正規化と同じ優先順位（time → legacy window → 既定）で
                    // フォールバックし、`?? 0`（4:00 固定）による意図しないジャンプを防ぐ。
                    this.#leftMinute = startMinute;
                    this.#requestJump(startMinute, 'start');
                }

                const refetchTripBlocks =
                    calendarChanged ||
                    !this.#firstLoadDone() ||
                    !this.#store.hasFetchedTrainDiagram();
                this.fetchData({ refetchTripBlocks });
            });
    }

    /**
     * 日付モードで列車から運用表・全線時刻表を開くダイヤ。運休日つきの列車は運用を持たず、
     * 全線時刻表にも数本しか出ないので、結んだ定期ダイヤを指す
     */
    #linkCalendarIdOf(
        trip: { calendarId?: string | null } | undefined,
    ): string | undefined {
        const calendarId = trip?.calendarId ?? undefined;
        const calendar = this.#store
            .activeCalendars()
            .find((c) => c.calendarId === calendarId);
        return calendar?.kind === 'cancellable'
            ? (calendar.parentCalendarIds[0] ?? calendarId)
            : calendarId;
    }

    /** 引数なしで開いたときの「今日」。サーバーで決めた日をブラウザの最初の 1 回が使う（core/ssr/transferred-today.ts） */
    #today(): string {
        const today = transferredToday(
            this.#transferState,
            this.#isServer,
            TODAY_KEY,
        );
        if (!this.#hydratedTodayCaptured) {
            this.#hydratedTodayCaptured = true;
            this.#hydratedToday.set(today);
        }
        return today;
    }

    /** 表示に効く値の鍵。ダイヤで開いたときは今までどおり calendar_id から始める */
    #paramsKey(
        calendarId: string | null,
        specialId: string | null,
        date: string | null,
        routeIds: readonly string[],
        directionFilter: DiagramDirectionFilter,
    ): string {
        const head = calendarId
            ? specialId
                ? `${calendarId}:${specialId}`
                : calendarId
            : `date:${date}`;
        return `${head}|${routeIds.join(',')}|${directionFilter}`;
    }

    #markNotFound(): void {
        // 取得を始めない遷移でも世代を進め、前の URL の遅れた取得の結果を捨てる
        this.#store.nextFetchSeq();
        // 同じ条件の URL へ戻ったとき、取り直す
        this.#lastParamsKey = null;
        this.notFound.set(true);
        this.#pageNotFound.mark();
    }

    /**
     * 既定表示路線（route_ids 未指定時）。全 20 路線を出すと駅ラベルが判読不能になるため
     * （mockup-08）、相鉄自社線（本線・いずみ野線・厚木線・新横浜線）のみを既定にする。
     * これらは直通で連続するため 1 枚のダイヤグラムとして自然に繋がる。該当路線が
     * 見つからない場合（データ未取得等）は全路線にフォールバックする。
     */
    #defaultRouteIds(): string[] {
        const sotetsuRouteNames = ['本線', 'いずみ野線', '厚木線', '新横浜線'];
        const sotetsuRouteIds = this.#routeStations()
            .filter((route) => sotetsuRouteNames.includes(route.routeName))
            .map((route) => route.routeId);
        return sotetsuRouteIds.length
            ? sotetsuRouteIds
            : this.#routeStations().map((route) => route.routeId);
    }

    /** matrix param `direction` を検証して方向フィルタに復元する（不正/未指定は既定 'both'）。 */
    #parseDirectionFilter(value: string | null): DiagramDirectionFilter {
        return value === 'up' || value === 'down' ? value : 'both';
    }

    #requestJump(
        minute: number,
        align: DiagramJumpRequest['align'],
        y?: number,
    ): void {
        this.jumpRequest.set({ minute, align, seq: ++this.#jumpSeq, y });
    }

    fetchData(flags: { refetchTripBlocks: boolean }): Promise<void> {
        return this.#timetableDiagramService.fetchData({
            ...flags,
            firstLoad: !this.#firstLoadDone(),
            onLoaded: () => this.#firstLoadDone.set(true),
            onCalendarMissing: () => this.#markNotFound(),
        });
    }

    /** ダイヤの欄の値（定期は `P`、臨時は `P:S`。`encodeCalendarSelection`） */
    onCalendarIdChange(value: string): void {
        const selection = decodeCalendarSelection(value);
        if (!selection) return;
        // 前の臨時を持ち越さない（臨時から親の定期へ戻れるように）
        this.#navigate(calendarSelectionUrlParams(selection), [
            'date',
            'special_id',
        ]);
    }

    /**
     * 「ダイヤ」「日付」の切り替え。日付へは今日の日付モード（引数なしと同じ）、ダイヤへはその日の定期ダイヤ
     * （無ければ今日のダイヤ）で開く
     */
    onModeChange(mode: 'calendar' | 'date'): void {
        if (mode === 'date') {
            this.onTodayClick();
            return;
        }
        const calendarId = this.#regularCalendarIdOfDay();
        if (calendarId) {
            this.#navigate({ calendar_id: calendarId }, ['date', 'special_id']);
        }
    }

    onDateChange(date: string): void {
        this.#navigate({ date }, ['calendar_id', 'special_id']);
    }

    /** 今日の日付モードで開く（calendar_id も date も付けない。日がまたがると次の日になる） */
    onTodayClick(): void {
        this.#navigate({}, ['calendar_id', 'special_id', 'date']);
    }

    onRouteIdsChange(routeIds: string[]): void {
        this.#replaceViewParams({ route_ids: routeIds.join(',') });
    }

    onDirectionFilterChange(directionFilter: DiagramDirectionFilter): void {
        this.#replaceViewParams({ direction: directionFilter });
    }

    /**
     * I1: スクロールが止まるたびに呼ばれる。Router.navigate（フルナビゲーション）を
     * 通すと `runGuardsAndResolvers: 'always'` の resolver 再実行・
     * NavigationStart/End によるローディング表示や GA page_view が毎回起きてしまうため、
     * time だけの更新は Location.replaceState で URL のみを書き換える。
     */
    onLeftMinuteChange(minute: number): void {
        this.#leftMinute = minute;
        this.#replaceUrl(this.#currentParams());
    }

    onPxPerMinuteChange(value: number): void {
        this.#store.setPxPerMinute(value);
    }

    onAxisPxPerMinuteChange(value: number): void {
        this.#store.setAxisPxPerMinute(value);
    }

    onJumpToHour(hour: number): void {
        this.#requestJump((hour - DIAGRAM_START_HOUR) * 60, 'start');
    }

    /**
     * 列車番号・運用番号で探す。候補は今描いている線だけ（絞り込みで描かれていない列車は
     * 見つからない扱い）。当たれば選んで、その線の始まりが画面の真ん中に来るよう跳ぶ。
     */
    onTripSearch(query: string): void {
        // 図を読み込んでいる間は、探しても「見つかりません」を出さない
        if (!this.hasFetchedTrainDiagram()) {
            return;
        }
        const operationByTripId = this.#tripOperationIndex();
        const lines = this.diagramLines();
        const tripId = findTripByQuery(
            query,
            lines.map((line) => ({
                tripId: line.tripId,
                tripNumber: line.tripNumber,
                operationNumber: operationByTripId.get(line.tripId)
                    ?.operationNumber,
                minMinute: line.minMinute,
            })),
            this.#leftMinute ?? 0,
        );
        if (!tripId || !this.#selectAndCenter(tripId)) {
            this.searchNotFound.set(true);
            return;
        }
        this.searchNotFound.set(false);
        // 当たったら操作帯を閉じ、図を見せる（外れたときは開けたまま「見つかりません」を見せる）
        this.controlBand()?.close();
    }

    /** 情報のカードから、同じ運用の前（-1）・次（1）の列車へ移る */
    onStepTrip(step: -1 | 1): void {
        const current = this.selectedTripId();
        if (!current) {
            return;
        }
        const next = neighborTripInOperation(
            current,
            step,
            this.#tripOperationIndex(),
            this.diagramLines(),
        );
        if (next) {
            this.#selectAndCenter(next);
        }
    }

    /** 列車を選び、その線の始まりが画面の真ん中に来るよう跳ぶ。描かれていなければ false */
    #selectAndCenter(tripId: string): boolean {
        const line = this.diagramLines().find((l) => l.tripId === tripId);
        if (!line) {
            return false;
        }
        void this.onTripSelected(tripId);
        this.#requestJump(line.minMinute, 'center', line.segments[0]?.[0]?.y);
        return true;
    }

    onTripSearchEdit(): void {
        this.searchNotFound.set(false);
    }

    onJumpToNow(): void {
        this.#requestJump(railwayMinuteOfDay(new Date()), 'quarter');
    }

    onZoomStep(direction: 1 | -1): void {
        this.#store.setPxPerMinute(nextZoomStep(this.pxPerMinute(), direction));
    }

    /** G12: 空状態の次アクション。方向フィルタ「両方」+ 既定路線に戻して再表示する。 */
    onResetDiagramFilters(): void {
        this.#replaceViewParams({
            direction: 'both',
            route_ids: this.#defaultRouteIds().join(','),
        });
    }

    async onTripSelected(tripId: string | null): Promise<void> {
        this.searchNotFound.set(false);
        this.#store.setSelectedTripId(tripId);
        this.#writeTripIdToUrl();

        if (!tripId) {
            // 背景クリック等でカードが閉じるときも高さを 0 に戻す（onInfoPanelClosed と同様）。
            this.infoPanelHeight.set(0);
        }

        if (!tripId || !this.isTodaySelected()) {
            return;
        }

        const trip = this.#allTrips().find((t) => t.tripId === tripId);
        const operationNumber = pickTripOperationList(
            trip,
            this.#allowedOperationIds(),
        )?.operation?.operationNumber;

        if (
            operationNumber &&
            !this.operationSightingTimeCrossSections()[operationNumber]
        ) {
            // 目撃は Service Worker に残らないので、列車の保存とは別に、日付つきで保存する
            const conditions = {
                calendarId: this.#store.calendarId(),
                routeIds: [...this.#store.selectedRouteIds()].sort().join(','),
                date: railwayDateKey(),
            };
            try {
                await lastValueFrom(
                    this.#timetableDiagramService.fetchOperationSightingTimeCrossSection(
                        operationNumber,
                    ),
                );
            } catch (error) {
                // 通信できないときは、同じ日に保存した目撃を出す（すでに取れている目撃は残す）。
                // 戻す処理が壊れていても、取得の失敗をそのまま投げる
                try {
                    await this.#store.restoreOfflineSnapshot(
                        'sightings',
                        conditions,
                    );
                } catch {
                    // 保存した中身が壊れていても、取得の失敗を優先する
                }
                throw error;
            }
            void this.#store.saveOfflineSnapshot('sightings', conditions);
        }
    }

    /**
     * 投稿のあと、この画面がすでに取っている充当編成（運用ごとの目撃の断面）だけを取り直す。
     * 列車・ダイヤは取り直さない。今日のダイヤを出していないときは何もしない。
     * 投稿は 'sighting' のキャッシュを捨てるので、ここで最新が取れる。
     */
    async #refetchSightingsAfterPost(): Promise<void> {
        if (!this.showTodayParts()) return;
        const operationNumbers = Object.keys(
            this.operationSightingTimeCrossSections(),
        );
        if (!operationNumbers.length) return;

        const seq = this.#store.currentFetchSeq();
        const conditions = {
            calendarId: this.#store.calendarId(),
            routeIds: [...this.#store.selectedRouteIds()].sort().join(','),
            date: railwayDateKey(),
        };
        this.#store.enableLoading();
        try {
            const results = await Promise.allSettled(
                operationNumbers.map((operationNumber) =>
                    lastValueFrom(
                        this.#timetableDiagramService.fetchOperationSightingTimeCrossSection(
                            operationNumber,
                        ),
                    ),
                ),
            );
            const failure = results.find(
                (result): result is PromiseRejectedResult =>
                    result.status === 'rejected',
            );
            if (failure) {
                console.error(failure.reason);
                this.#notificationService.open(
                    'データを読み込めませんでした',
                    'OK',
                );
            } else if (this.#store.isLatestFetch(seq)) {
                void this.#store.saveOfflineSnapshot('sightings', conditions);
            }
        } finally {
            this.#store.disableLoading();
        }
    }

    onTripActivated(tripId: string): void {
        const trip = this.#allTrips().find((t) => t.tripId === tripId);
        if (!trip) {
            return;
        }
        this.#router.navigate([
            '/timetable',
            'all-line',
            {
                calendar_id:
                    this.calendarId() ?? this.#linkCalendarIdOf(trip) ?? '',
                ...(this.specialId() ? { special_id: this.specialId() } : {}),
                trip_direction: String(trip.tripDirection ?? ''),
                trip_block_id: trip.tripBlockId ?? '',
            },
        ]);
    }

    onInfoPanelClosed(): void {
        this.#store.setSelectedTripId(null);
        this.#writeTripIdToUrl();
        this.infoPanelHeight.set(0);
    }

    onInfoPanelHeightChange(height: number): void {
        this.infoPanelHeight.set(height);
    }

    /**
     * I1: scroll 由来の time 更新は Router を通らない（onLeftMinuteChange 参照）ため
     * route.snapshot.params.time は古いままになりうる。ここを通るナビゲーション
     * （カレンダーの変更）では #leftMinute があればそれで time を上書きし、最新の
     * スクロール位置を保つ。Router を通さず書き換えた路線・方向も載せる。
     */
    #navigate(
        overrides: Record<string, string>,
        removedKeys: readonly string[] = [],
    ): void {
        const params = { ...this.#currentParams(), ...overrides };
        for (const key of removedKeys) {
            if (!(key in overrides)) {
                delete params[key];
            }
        }
        this.searchNotFound.set(false);
        // ダイヤ・日付が変わると別の列車の集まりになる。選んだ列車は URL に持ち越さない
        delete params['trip_id'];
        this.#pendingTripId.set(null);
        this.#viewParamOverrides = {};
        this.#router.navigate(['/train-diagram', params]);
    }

    /**
     * 今の URL の matrix params。route.snapshot.params に、Router を通さず書き換えた
     * 路線・方向（#viewParamOverrides）と最新の左端の分（#leftMinute）を重ねる。
     */
    #currentParams(): Record<string, string> {
        const params: Record<string, string> = {
            ...this.#route.snapshot.params,
            ...this.#viewParamOverrides,
        };
        if (this.#leftMinute !== null) {
            params['time'] = formatTimeParam(this.#leftMinute);
        }
        // 選んだ列車（開くときに URL にあって、まだ選べていない列車を含む）。URL の古い値は使わない
        delete params['trip_id'];
        const tripId = this.#pendingTripId() ?? this.selectedTripId();
        if (tripId) {
            params['trip_id'] = tripId;
        }
        return params;
    }

    /**
     * 選んだ列車を URL の trip_id に書く（無ければ消す）。time と同じく Location.replaceState で、
     * 履歴は積まない。URL の trip_id で開いて、まだ選べていない間は書き換えない。
     */
    #writeTripIdToUrl(): void {
        if (this.#pendingTripId() !== null || this.#isServer) {
            return;
        }
        this.#replaceUrl(this.#currentParams());
    }

    #replaceUrl(params: Record<string, string>): void {
        const urlTree = this.#router.createUrlTree(['/train-diagram', params]);
        this.#location.replaceState(this.#router.serializeUrl(urlTree));
    }

    /**
     * 路線・方向の切り替え（データの取り直しが要らない）は Router を通さない。
     * Router.navigate だと画面全体のローディング表示（NavigationStart）が出て、
     * 何も読み込まないのに待たされて見えるため、ストアへ直接反映し、URL は
     * Location.replaceState で書き換えるだけにする（time のスクロールと同じ扱い）。
     */
    #replaceViewParams(overrides: {
        route_ids?: string;
        direction?: DiagramDirectionFilter;
    }): void {
        this.searchNotFound.set(false);
        // 見つからない表示のときは Router を通し、URL の値を確かめ直す（replaceState では paramMap が動かない）
        if (this.notFound()) {
            this.#navigate(overrides);
            return;
        }
        this.#viewParamOverrides = {
            ...this.#viewParamOverrides,
            ...overrides,
        };
        const params = this.#currentParams();
        const routeIds = (params['route_ids'] ?? '').split(',').filter(Boolean);
        const directionFilter = this.#parseDirectionFilter(
            params['direction'] ?? null,
        );
        // 同じ路線でも新しい配列を入れると駅軸から下を全部作り直すため、変わったときだけ入れる。
        if (this.#store.selectedRouteIds().join(',') !== routeIds.join(',')) {
            this.#store.setSelectedRouteIds(routeIds);
        }
        this.#store.setDirectionFilter(directionFilter);
        this.#store.setSelectedTripId(null);
        // 選びを外したので、trip_id も URL から消す
        this.#pendingTripId.set(null);
        delete params['trip_id'];
        this.#lastParamsKey = this.#paramsKey(
            this.#store.calendarId(),
            this.#store.specialId(),
            this.#store.date(),
            routeIds,
            directionFilter,
        );
        this.#replaceUrl(params);
    }
}
