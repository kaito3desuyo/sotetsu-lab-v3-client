import { OperationTimetableLinkAt } from 'src/app/core/utils/operation-timetable-link';
import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    PLATFORM_ID,
    computed,
    inject,
    signal,
} from '@angular/core';
import { takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import {
    formatJst,
    railwayClock,
    railwayDateKey,
} from 'src/app/core/utils/railway-day';
import { runIntervalInBrowser } from 'src/app/core/utils/run-interval-in-browser';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { NotificationService } from 'src/app/core/services/notification.service';
import {
    calendarSelectionUrlParams,
    decodeCalendarSelection,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import { findSpecialOfCalendar } from 'src/app/shared/special-day/special-day-trips.util';
import { pickTripOperationList } from 'src/app/shared/pick-trip-operation-list.util';
import { OperationPostCardService } from 'src/app/shared/operation-post-card/operation-post-card.service';
import { AdPlaceholderComponent } from 'src/app/shared/ad-placeholder/ad-placeholder.component';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';
import { PartialFailureNoticeComponent } from 'src/app/shared/partial-failure-notice/partial-failure-notice.component';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { parseUuid, readUrlParam } from 'src/app/shared/url-params/url-param';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { buildStationNameById } from 'src/app/shared/station-name-by-id.util';
import {
    estimatePositions,
    findContinuations,
} from 'src/app/shared/train-position.util';
import { TrainLocationStationPanelComponent } from './components/train-location-station-panel/train-location-station-panel.component';
import { TrainLocationControllerComponent } from './components/train-location-controller/train-location-controller.component';
import { TrainLocationLineComponent } from './components/train-location-line/train-location-line.component';
import { TrainLocationService } from './services/train-location.service';
import {
    TrainLocationMode,
    TrainLocationStore,
} from './stores/train-location.store';
import { applyContinuationsToCards } from './utils/apply-continuations-to-cards.util';
import { buildInterchangeRoutesByStationId } from './utils/build-interchange-routes-by-station-id.util';
import {
    buildStationArrivals,
    STATION_ARRIVALS_LIMIT,
} from './utils/build-station-arrivals.util';
import { buildTrainLocationCards } from './utils/build-train-location-cards.util';
import { buildTrainLocationRows } from './utils/build-train-location-rows.util';
import { determineMajorStations } from './utils/determine-major-stations.util';
import { orientStationAxis } from './utils/orient-station-axis.util';
import {
    formatTimeParam,
    fromTimeInputValue,
    parseTimeParam,
    toDateWithTime,
    toTimeInputValue,
} from './utils/parse-time-param.util';
import {
    readRememberedStationId,
    writeRememberedStationId,
} from './utils/train-location-storage.util';
import { formatTrainLocationSummary } from './utils/train-location-summary.util';

const CURRENT_TIME_REFRESH_MS = 10_000;

function parseTimeValue(raw: string): string | null {
    return parseTimeParam(raw) ? raw : null;
}

@Component({
    selector: 'app-train-location',
    templateUrl: './train-location.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    // 枠だけのページ（spec 4 章）。保存した中身・ログイン状態で形が変わるので、
    // サーバーの HTML（読み込み中の骨組み）を引き継がず、ブラウザで描き直す
    host: { ngSkipHydration: 'true' },
    imports: [
        MatProgressBarModule,
        ControlBandComponent,
        EmptyStateComponent,
        NotFoundContentComponent,
        PartialFailureNoticeComponent,
        AdPlaceholderComponent,
        SkeletonBarComponent,
        TrainLocationControllerComponent,
        TrainLocationLineComponent,
        TrainLocationStationPanelComponent,
        RouterLink,
    ],
})
export class TrainLocationComponent {
    protected readonly adSlots = AD_SLOTS;
    readonly #destroyRef = inject(DestroyRef);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #trainLocationService = inject(TrainLocationService);
    readonly #store = inject(TrainLocationStore);
    readonly #operationPostCardService = inject(OperationPostCardService);
    readonly #notificationService = inject(NotificationService);
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #agencyListState = inject(AgencyListState);
    readonly #calendarListState = inject(CalendarListState);
    readonly #specialCalendarListState = inject(SpecialCalendarListState);
    readonly #pageNotFound = inject(PageNotFound);

    /** URL に値があるのに不正、または存在しないとき true（本体の代わりに見つからない表示を出す） */
    readonly notFound = signal(false);

    readonly isLoading = this.#store.isLoading;
    readonly hasFetchedTrainLocation = this.#store.hasFetchedTrainLocation;
    readonly partialFailure = this.#store.partialFailure;
    /** 骨組みの駅の行の数（画面 1 枚分を埋める数。あふれた分はカードが隠す） */
    readonly skeletonStationRows = Array.from({ length: 16 }, (_, i) => i);
    readonly calendarId = this.#store.calendarId;
    /** 時刻指定で選んでいる臨時ダイヤ（定期・現在時刻なら null） */
    readonly specialId = this.#store.specialId;
    /** ダイヤの欄に並べる臨時ダイヤ */
    readonly specials = this.#specialCalendarListState.specials;
    /** 選んでいる臨時ダイヤの名前（一覧に無ければ null） */
    readonly #specialName = computed(() => {
        const specialId = this.specialId();
        if (!specialId) return null;
        return (
            this.specials().find((s) => s.calendarId === specialId)
                ?.calendarName ?? null
        );
    });
    readonly selectedRouteId = this.#store.selectedRouteId;
    readonly mode = this.#store.mode;
    readonly specifiedTime = this.#store.specifiedTime;
    readonly stationAxisStations = this.#store.stationAxisStations;
    readonly tripBlocksByDirection = this.#store.tripBlocksByDirection;
    readonly #itineraryLinks = this.#store.itineraryLinks;
    readonly operationSightingTimeCrossSections =
        this.#store.operationSightingTimeCrossSections;

    readonly todaysCalendarIds =
        this.#todaysCalendarListState.todaysCalendarIds;
    readonly #operatingSystemEndsByRouteId =
        this.#routeStationListState.operatingSystemEndsByRouteId;
    readonly #routeStations = this.#routeStationListState.routeStations;
    readonly #agencies = this.#agencyListState.agencies;
    readonly #calendars = this.#calendarListState.calendars;
    readonly isTodaySelected = computed(() => {
        // 臨時を選んでいるときは、その臨時が今日走るときだけ今日（定期の親が今日でも、臨時の日とは限らない）
        const specialId = this.specialId();
        if (specialId) {
            return this.#todaysCalendarListState
                .todaysSpecialCalendarIds()
                .has(specialId);
        }
        return this.todaysCalendarIds().includes(this.calendarId() ?? '');
    });
    /** 運用番号のチップの開き方。今日のダイヤでなければ、見ているダイヤの形で開く */
    readonly operationLinkAt = computed<OperationTimetableLinkAt>(() =>
        this.isTodaySelected()
            ? 'today'
            : {
                  calendarId: this.calendarId(),
                  // 臨時 S を選んでいるときだけ（定期の形は今までどおり）
                  ...(this.specialId() ? { specialId: this.specialId() } : {}),
              },
    );

    /** 現在時刻モードの 10 秒周期追従用。時刻指定モードでは参照しない。 */
    readonly #now = signal(new Date());

    readonly at = computed<Date>(() => {
        if (this.mode() === 'specified') {
            const parsed = parseTimeParam(this.specifiedTime());
            return parsed ? toDateWithTime(new Date(), parsed) : new Date();
        }
        return this.#now();
    });

    /** 見ているダイヤの運用の id。列車の運用の行はこの中から選ぶ */
    readonly #allowedOperationIds = computed<ReadonlySet<string>>(
        () => new Set(this.#store.operationIds()),
    );

    readonly #allTripBlocks = computed(() =>
        Object.values(this.tripBlocksByDirection()).flat(),
    );

    readonly #majorStationIds = computed(() => {
        const axisStationIds = new Set(
            this.stationAxisStations().map((s) => s.stationId),
        );
        return determineMajorStations(this.#allTripBlocks(), axisStationIds);
    });

    readonly #stationNameById = computed(() =>
        buildStationNameById(this.#routeStations()),
    );

    /** stationId → その駅を含む路線名（図の外を走る列車の「いま ○○線内」に使う） */
    readonly #routeNamesByStationId = computed(() => {
        const map = new Map<string, string[]>();
        for (const route of this.#routeStations()) {
            if (!route.routeName) {
                continue;
            }
            for (const rsl of route.routeStationLists ?? []) {
                const stationId = rsl.station?.stationId;
                if (!stationId) {
                    continue;
                }
                const names = map.get(stationId) ?? [];
                if (!names.includes(route.routeName)) {
                    names.push(route.routeName);
                }
                map.set(stationId, names);
            }
        }
        return map;
    });

    /** 編成の所属会社名解決用（agencyId → agencyName）。グローバル AgencyList 由来。 */
    readonly #agencyNameById = computed(() => {
        const map = new Map<string, string>();
        for (const agency of this.#agencies()) {
            if (agency.agencyId && agency.agencyName) {
                map.set(agency.agencyId, agency.agencyName);
            }
        }
        return map;
    });

    readonly #cardsById = computed(() =>
        buildTrainLocationCards(
            this.#allTripBlocks(),
            this.operationSightingTimeCrossSections(),
            this.isTodaySelected(),
            this.calendarId() ?? '',
            this.#stationNameById(),
            this.#agencyNameById(),
            this.#allowedOperationIds(),
            this.specialId(),
        ),
    );

    readonly positions = computed(() =>
        estimatePositions(
            this.#allTripBlocks(),
            this.stationAxisStations(),
            this.at(),
            this.#itineraryLinks(),
            this.#allowedOperationIds(),
        ),
    );

    /** 選択中路線を除く、他ルートに属する乗換路線を stationId 別に引くためのマップ */
    readonly #interchangeRoutesByStationId = computed(() =>
        buildInterchangeRoutesByStationId(
            this.#routeStations(),
            this.selectedRouteId(),
        ),
    );

    /** 図の駅の並び。上りの列車がいつも図の上へ進む向き（新横浜線などは起点→終点を裏返す。向きは運行系統から） */
    readonly #orientedStationAxis = computed(() =>
        orientStationAxis(
            this.stationAxisStations(),
            this.#operatingSystemEndsByRouteId()[this.selectedRouteId() ?? ''],
        ),
    );

    /** 図のカード。種別が変わる駅に着いて停車中の列車は変更後の種別・列番 */
    readonly #mapCardsById = computed(() =>
        applyContinuationsToCards(
            this.#cardsById(),
            findContinuations(this.#allTripBlocks()),
            this.positions(),
        ),
    );

    readonly rows = computed(() =>
        buildTrainLocationRows(
            this.#orientedStationAxis(),
            this.positions(),
            this.#mapCardsById(),
            this.#majorStationIds(),
            this.#interchangeRoutesByStationId(),
        ),
    );

    /**
     * G12: ロード完了後に、その時刻に在線している列車（カード）が1本も無いか。
     * 駅軸（駅ライン）は残したまま、この状態のとき空文脈メッセージを重ねて表示する。
     * 単一路線選択で駅軸は常に非空のため「駅軸0件」ではなく「在線0本」で判定する。
     */
    readonly hasNoTrainsInService = computed(() => {
        if (!this.hasFetchedTrainLocation()) return false;
        return this.positions().length === 0;
    });
    /** 時刻指定モードのみ「現在時刻に戻す」を次アクションとして提示する。 */
    readonly emptyStateActionLabel = computed(() =>
        this.mode() === 'specified' ? '現在時刻を表示する' : undefined,
    );
    /** 時刻指定モードでは時刻変更を促す補足文を出す（現在時刻モードでは省略）。 */
    readonly emptyStateSubtitle = computed(() =>
        this.mode() === 'specified'
            ? '時刻を変更して、もう一度お試しください。'
            : undefined,
    );

    readonly clockText = computed(() => formatJst(this.at(), 'HH:mm:ss'));
    readonly timeInputValue = computed(() => {
        const parsed = parseTimeParam(this.specifiedTime());
        return parsed
            ? toTimeInputValue(parsed)
            : formatJst(new Date(), 'HH:mm');
    });

    /** 細帯の要約に出す路線名（選択中路線を #routeStations から引く） */
    readonly #routeName = computed(
        () =>
            this.#routeStations().find(
                (route) => route.routeId === this.selectedRouteId(),
            )?.routeName,
    );
    /** 細帯の要約に出すダイヤ名（calendarId() から calendars() を引く） */
    readonly #calendarName = computed(
        () =>
            this.#calendars().find(
                (calendar) => calendar.calendarId === this.calendarId(),
            )?.calendarName,
    );
    readonly bandSummary = computed(() =>
        formatTrainLocationSummary({
            routeName: this.#routeName(),
            mode: this.mode(),
            timeText: this.timeInputValue(),
            calendarName: this.#calendarName(),
            specialName: this.#specialName(),
        }),
    );

    readonly #selectedStationIdParam = this.#store.selectedStationId;

    /** 駅軸に無い駅（路線を変えた直後など）は未選択として扱う */
    readonly selectedStationId = computed(() => {
        const id = this.#selectedStationIdParam();
        return id && this.stationAxisStations().some((s) => s.stationId === id)
            ? id
            : null;
    });

    readonly selectedStationName = computed(() => {
        const id = this.selectedStationId();
        return id ? (this.#stationNameById().get(id) ?? '') : '';
    });

    readonly selectedStationInterchangeRoutes = computed(() => {
        const id = this.selectedStationId();
        return id ? (this.#interchangeRoutesByStationId().get(id) ?? []) : [];
    });

    readonly arrivals = computed(() => {
        const stationId = this.selectedStationId();
        if (!stationId) {
            return { inbound: [], outbound: [] };
        }
        return buildStationArrivals({
            tripBlocks: this.#allTripBlocks(),
            stationId,
            at: this.at(),
            positions: this.positions(),
            cardsById: this.#cardsById(),
            stationNameById: this.#stationNameById(),
            routeNamesByStationId: this.#routeNamesByStationId(),
            limit: STATION_ARRIVALS_LIMIT,
            allowedOperationIds: this.#allowedOperationIds(),
        });
    });

    /** 現在アクティブ（停車中/走行中）な trip の operationNumber 一覧（充当編成番号の背景取得対象）。 */
    readonly #activeOperationNumbers = computed<string[]>(() => {
        const activeTripIds = new Set(this.positions().map((p) => p.tripId));
        const numbers = new Set<string>();
        for (const block of this.#allTripBlocks()) {
            for (const trip of block.trips ?? []) {
                if (!trip.tripId || !activeTripIds.has(trip.tripId)) {
                    continue;
                }
                const operationNumber = pickTripOperationList(
                    trip,
                    this.#allowedOperationIds(),
                )?.operation?.operationNumber;
                if (operationNumber) {
                    numbers.add(operationNumber);
                }
            }
        }
        return Array.from(numbers);
    });

    readonly #firstLoadDone = signal(false);
    /**
     * ストアのダイヤと路線の組が、今の条件と合っているか。路線だけ・ダイヤだけの取り直しは、
     * この組が合っているときだけ圏外用に保存する（前の取得が失敗していると、新旧が混ざった中身になるため）
     */
    #storeInSync = false;
    /** ストアの前後の運用（つながり）が、取得の失敗で空のまま劣化しているか。取れたら消す */
    #isLinksDegraded = false;
    /**
     * 目撃を圏外用の保存から戻して知らせた条件（date を含む）。
     * 圏外の間は 10 秒ごとに取得に失敗するので、同じ条件では 1 回しか戻さず知らせない。
     * 目撃が取れたら消す（次に圏外になったらまた 1 回だけ知らせる）
     */
    #sightingsRestoredFor: string | null = null;

    constructor() {
        // ストアは訪問をまたいで残る。前の訪問の「取り終えた」で前の路線図が一瞬出ないようにする
        this.#store.setHasFetchedTrainLocation(false);

        runIntervalInBrowser(CURRENT_TIME_REFRESH_MS, () =>
            this.#now.set(new Date()),
        );

        const isServer = isPlatformServer(inject(PLATFORM_ID));

        // 枠だけのページ。中身は刻々と変わるので、サーバーでは URL を補わず取りもしない（spec 4 章）。
        // 見つからないかどうかだけは、ブラウザと同じ結果になるようサーバーでも決める
        if (!isServer) {
            toObservable(this.#activeOperationNumbers)
                .pipe(takeUntilDestroyed(this.#destroyRef))
                .subscribe((operationNumbers) => {
                    if (!this.isTodaySelected() || !operationNumbers.length) {
                        return;
                    }
                    void this.fetchOperationSightings(operationNumbers);
                });

            // 自分が運用目撃情報を投稿したとき、この画面の充当編成を取り直す
            this.#operationPostCardService.submitEvent$
                .pipe(takeUntilDestroyed(this.#destroyRef))
                .subscribe(() => void this.#refetchSightingsAfterPost());
        }

        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const routeIdParam = readUrlParam(
                    paramMap.get('route_id'),
                    parseUuid,
                    { emptyAsMissing: true },
                );
                const stationIdParam = readUrlParam(
                    paramMap.get('station_id'),
                    parseUuid,
                    { emptyAsMissing: true },
                );
                const timeParam = readUrlParam(
                    paramMap.get('time'),
                    parseTimeValue,
                    { emptyAsMissing: true },
                );
                const calendarIdParam = readUrlParam(
                    paramMap.get('calendar_id'),
                    parseUuid,
                    { emptyAsMissing: true },
                );
                // 臨時は時刻指定のときだけ読む（今の時刻は、その日のダイヤの組で取る）
                const specialIdParam =
                    timeParam.kind === 'ok'
                        ? readUrlParam(paramMap.get('special_id'), parseUuid, {
                              emptyAsMissing: true,
                          })
                        : { kind: 'missing' as const };
                const routeId =
                    routeIdParam.kind === 'ok'
                        ? routeIdParam.value
                        : this.#defaultRouteId();

                // 値があるのに不正、または路線・駅が一覧に無いなら、見つからない表示にして取得しない
                if (
                    [
                        routeIdParam,
                        stationIdParam,
                        timeParam,
                        calendarIdParam,
                        specialIdParam,
                    ].some((param) => param.kind === 'invalid') ||
                    // 臨時は親の定期ダイヤと一緒に指す。一覧が取れていて、S が無い・S の親に calendar_id が無い組も見つからない
                    (specialIdParam.kind === 'ok' &&
                        (calendarIdParam.kind !== 'ok' ||
                            (this.#specialCalendarListState.loaded() &&
                                !findSpecialOfCalendar(
                                    this.specials(),
                                    calendarIdParam.value,
                                    specialIdParam.value,
                                )))) ||
                    (routeIdParam.kind === 'ok' &&
                        !this.#isKnownRoute(routeIdParam.value)) ||
                    (stationIdParam.kind === 'ok' &&
                        !this.#isStationOnRoute(routeId, stationIdParam.value))
                ) {
                    this.#markNotFound();
                    return;
                }
                if (this.notFound()) {
                    this.notFound.set(false);
                    this.#pageNotFound.clear();
                }

                if (isServer) return;

                const rememberedStationId =
                    routeId && stationIdParam.kind === 'missing'
                        ? readRememberedStationId(routeId)
                        : null;
                // 覚えた駅がこの路線に無いときは、補わないだけ（URL に書かれた値ではないので 404 にはしない）
                const fillStationId =
                    rememberedStationId &&
                    this.#isStationOnRoute(routeId, rememberedStationId)
                        ? rememberedStationId
                        : null;

                if (
                    routeId &&
                    (routeIdParam.kind === 'missing' || fillStationId)
                ) {
                    // 取得を始めない遷移でも世代を進め、前の URL の遅れた取得の結果を捨てる
                    this.#store.nextFetchSeq();
                    this.#router.navigate(
                        [
                            '/train-location',
                            {
                                ...this.#route.snapshot.params,
                                route_id: routeId,
                                ...(fillStationId
                                    ? { station_id: fillStationId }
                                    : {}),
                            },
                        ],
                        { replaceUrl: true },
                    );
                    return;
                }

                const stationId =
                    stationIdParam.kind === 'ok' ? stationIdParam.value : null;
                const mode: TrainLocationMode =
                    timeParam.kind === 'ok' ? 'specified' : 'now';
                const todaysCalendarId =
                    this.#todaysCalendarListState.todaysCalendarId();
                const calendarFromUrl =
                    mode === 'specified' && calendarIdParam.kind === 'ok';
                const calendarId =
                    mode === 'specified' && calendarIdParam.kind === 'ok'
                        ? calendarIdParam.value
                        : todaysCalendarId;

                const specialId =
                    calendarFromUrl && specialIdParam.kind === 'ok'
                        ? specialIdParam.value
                        : null;

                const routeChanged =
                    this.#store.selectedRouteId() !== (routeId ?? null);
                const calendarChanged =
                    this.#store.calendarId() !== (calendarId ?? null) ||
                    this.#store.specialId() !== specialId;

                this.#store.setSelectedRouteId(routeId ?? null);
                this.#store.setSelectedStationId(stationId);
                this.#store.setCalendarId(calendarId ?? null);
                this.#store.setSpecialId(specialId);
                this.#store.setMode(mode);
                this.#store.setSpecifiedTime(
                    timeParam.kind === 'ok' ? timeParam.value : null,
                );

                // 取り終えていない（前の取得を捨てた・見つからない表示を挟んだ）ときは、同じ条件でも取り直す
                const notFetched = !this.#store.hasFetchedTrainLocation();
                const refetchTripBlocks =
                    calendarChanged || !this.#firstLoadDone() || notFetched;
                const refetchStationAxis =
                    routeChanged || !this.#firstLoadDone() || notFetched;
                if (refetchTripBlocks || refetchStationAxis) {
                    this.fetchData({
                        refetchTripBlocks,
                        refetchStationAxis,
                        verifyCalendar: calendarFromUrl && refetchTripBlocks,
                    });
                }
            });
    }

    /** 圏外用の保存の条件。臨時を選んだときだけ specialId を足す（定期の保存の鍵は今までどおり） */
    #offlineConditions(): Record<string, string | null> {
        const specialId = this.#store.specialId();
        return {
            calendarId: this.#store.calendarId(),
            ...(specialId ? { specialId } : {}),
            routeId: this.#store.selectedRouteId(),
        };
    }

    #markNotFound(): void {
        // 取得を始めない遷移でも世代を進め、前の URL の遅れた取得の結果を捨てる
        this.#store.nextFetchSeq();
        // 同じ条件の URL へ戻ったとき、取り直す
        this.#store.setHasFetchedTrainLocation(false);
        this.notFound.set(true);
        this.#pageNotFound.mark();
    }

    /** 路線の一覧がまだ空のときは確かめられないので、あるものとする */
    #isKnownRoute(routeId: string): boolean {
        const routes = this.#routeStations();
        return (
            routes.length === 0 ||
            routes.some((route) => route.routeId === routeId)
        );
    }

    /** その路線の駅の一覧がまだ空のときは確かめられないので、あるものとする */
    #isStationOnRoute(routeId: string | undefined, stationId: string): boolean {
        const route = this.#routeStations().find((r) => r.routeId === routeId);
        const lists = route?.routeStationLists ?? [];
        return (
            lists.length === 0 ||
            lists.some((rsl) => rsl.station?.stationId === stationId)
        );
    }

    #defaultRouteId(): string | undefined {
        return this.#routeStations()[0]?.routeId;
    }

    async fetchData(flags: {
        refetchTripBlocks: boolean;
        refetchStationAxis: boolean;
        /** URL の calendar_id が実在するかも確かめる（api は無い ID に 200 と空の本文を返す） */
        verifyCalendar?: boolean;
    }): Promise<void> {
        const seq = this.#store.nextFetchSeq();
        const conditions = this.#offlineConditions();
        this.#store.enableLoading();
        this.#store.setHasFetchedTrainLocation(false);
        // 取れて「無い」と分かったときだけ true（確認の失敗は図の失敗にしない）
        let calendarMissing = false;

        // フェッチ失敗（reject）時にも loadingQueue を必ず戻す
        // （finally が無いと isLoading が true のまま回復不能になる）
        try {
            // 運行は種別を貼り付けるので種別の後。駅軸はどちらにも依存しないので並行に取る
            const fetchTripBlocks = async (): Promise<void> => {
                if (!this.#firstLoadDone()) {
                    await lastValueFrom(
                        this.#trainLocationService.fetchTripClasses(),
                    );
                }
                if (flags.refetchTripBlocks) {
                    // 失敗を決める前に両方の終わりを待つ（遅れて届いた成功が、戻した中身を上書きしないように）
                    const results = await Promise.allSettled([
                        lastValueFrom(
                            this.#trainLocationService.fetchTripBlocks(),
                        ),
                        // 折返しの判定用。取れなくても空として扱うので路線図は止めない
                        lastValueFrom(
                            this.#trainLocationService.fetchItineraryLinks(),
                        ),
                        flags.verifyCalendar
                            ? lastValueFrom(
                                  this.#trainLocationService.fetchCalendar(),
                              )
                            : Promise.resolve(true),
                        // 列車の運用の行を選ぶ範囲。取れなくても先頭の行を使うので、失敗は無視する
                        lastValueFrom(
                            this.#trainLocationService.fetchOperationIds(),
                        ),
                    ]);
                    const calendarResult = results[2];
                    calendarMissing =
                        calendarResult.status === 'fulfilled' &&
                        calendarResult.value === false;
                    const rejected = results
                        .slice(0, 2)
                        .find(
                            (result): result is PromiseRejectedResult =>
                                result.status === 'rejected',
                        );
                    if (rejected) {
                        throw rejected.reason;
                    }
                    // 前後の運用が取れなかった中身は、圏外用に保存しない（良い保存を空のつながりで上書きしない）
                    const linksResult = results[1];
                    const hasLinksFailed =
                        linksResult.status === 'fulfilled' &&
                        !!linksResult.value?.failed;
                    // 取れなかったら、ストアのつながりは劣化したまま（路線だけの取り直しでも保存しない）。
                    // 古い取得が成功しても、新しい取得の印は消さない
                    if (hasLinksFailed) {
                        this.#isLinksDegraded = true;
                    } else if (this.#store.isLatestFetch(seq)) {
                        this.#isLinksDegraded = false;
                    }
                    // 知らせの帯も同じ決まりに合わせる（古い取得の成功で、新しい取得の失敗を消さない）
                    this.#store.setPartialFailure(this.#isLinksDegraded);
                }
            };
            const results = await Promise.allSettled([
                fetchTripBlocks(),
                flags.refetchStationAxis
                    ? lastValueFrom(
                          this.#trainLocationService.fetchStationAxis(),
                      )
                    : undefined,
            ]);
            const failure = results.find(
                (result): result is PromiseRejectedResult =>
                    result.status === 'rejected',
            );
            if (failure) {
                // 前の取得が失敗したら、ストアのダイヤと路線の組はずれているかもしれない
                this.#storeInSync = false;
                // 通信できないときは、同じ条件で保存した中身を出す（古い取得の失敗では戻さない）。
                // 戻す処理が壊れていても、取得の失敗をそのまま投げる（読み込み中は finally で解く）。
                // 戻したときは初回扱いのまま（次に通信できたら取り直す）
                if (this.#store.isLatestFetch(seq)) {
                    try {
                        await this.#store.restoreOfflineSnapshot(
                            'main',
                            conditions,
                        );
                    } catch {
                        // 保存した中身が壊れていても、取得の失敗を優先する
                    }
                }
                throw failure.reason;
            }
            // ダイヤと路線の両方を取り直したか、前の取得が成功していたときだけ、ストアの中身が条件と組になっている
            // 古い取得で終わったときは、新しい取得とのあいだで組がずれているかもしれない
            if (!this.#store.isLatestFetch(seq)) {
                this.#storeInSync = false;
            } else if (flags.refetchTripBlocks && flags.refetchStationAxis) {
                this.#storeInSync = true;
            }
            // 取得がすべて成功した中身を、次に圏外のときのために保存する
            if (
                !calendarMissing &&
                !this.#isLinksDegraded &&
                this.#storeInSync &&
                this.#store.isLatestFetch(seq)
            ) {
                void this.#store.saveOfflineSnapshot('main', conditions);
            }
            this.#firstLoadDone.set(true);
            // 取得を始めたときのダイヤで決める。古い取得の結果では見つからない表示にしない
            if (calendarMissing && this.#store.isLatestFetch(seq)) {
                this.#markNotFound();
            }
        } finally {
            this.#store.disableLoading();
            // 古い取得が先に終わっても骨組みを消さない（いちばん新しい取得だけが true にする）
            if (this.#store.isLatestFetch(seq)) {
                this.#store.setHasFetchedTrainLocation(true);
            }
        }
    }

    /**
     * 動いている列車の運用の目撃を、まだ取っていない分だけ取る。
     * 目撃は Service Worker に残らないので、列車の保存とは別に、日付つきで圏外用に保存する。
     * 取れなかったら同じ日の保存を戻し、失敗は今までどおり投げる（戻す処理が壊れていても同じ）。
     */
    async fetchOperationSightings(
        operationNumbers: readonly string[],
    ): Promise<void> {
        const conditions = {
            ...this.#offlineConditions(),
            date: railwayDateKey(),
        };
        let fetched: boolean;
        try {
            fetched = await lastValueFrom(
                this.#trainLocationService.fetchMissingOperationSightingTimeCrossSections(
                    operationNumbers,
                ),
            );
        } catch (error) {
            // すでに取れている目撃は残す。同じ条件ですでに戻して知らせていたら、失敗だけ投げる
            const restoredKey = JSON.stringify(conditions);
            if (this.#sightingsRestoredFor === restoredKey) {
                throw error;
            }
            this.#sightingsRestoredFor = restoredKey;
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
        if (fetched) {
            this.#sightingsRestoredFor = null;
            void this.#store.saveOfflineSnapshot('sightings', conditions);
        }
    }

    /**
     * 投稿のあと、いま動いている列車の運用の目撃（充当編成）だけを、取っている分も含めて取り直す。
     * 列車・駅は取り直さない。今日のダイヤでないときは何もしない。
     * 投稿は 'sighting' のキャッシュを捨てるので、ここで最新が取れる。
     */
    async #refetchSightingsAfterPost(): Promise<void> {
        if (!this.isTodaySelected()) return;
        const operationNumbers = this.#activeOperationNumbers();
        if (!operationNumbers.length) return;

        const conditions = {
            ...this.#offlineConditions(),
            date: railwayDateKey(),
        };
        this.#store.enableLoading();
        try {
            await lastValueFrom(
                this.#trainLocationService.fetchOperationSightingTimeCrossSections(
                    operationNumbers,
                ),
            );
            void this.#store.saveOfflineSnapshot('sightings', conditions);
        } catch (error) {
            console.error(error);
            this.#notificationService.open(
                'データを読み込めませんでした',
                'OK',
            );
        } finally {
            this.#store.disableLoading();
        }
    }

    /** ダイヤの欄の値（定期は `P`、臨時は `P:S`。`encodeCalendarSelection`） */
    onCalendarIdChange(value: string): void {
        if (this.mode() !== 'specified') {
            return;
        }
        const selection = decodeCalendarSelection(value);
        if (!selection) return;
        // 前の臨時を持ち越さない（臨時から親の定期へ戻れるように）
        this.#navigate(calendarSelectionUrlParams(selection), ['special_id']);
    }

    onRouteIdChange(routeId: string): void {
        const { station_id, ...rest } = this.#route.snapshot.params;
        void station_id;
        this.#router.navigate([
            '/train-location',
            { ...rest, route_id: routeId },
        ]);
    }

    onStationSelect(stationId: string): void {
        const routeId = this.selectedRouteId();
        if (routeId) {
            writeRememberedStationId(routeId, stationId);
        }
        this.#navigate({ station_id: stationId });
    }

    /** G12: 空状態の次アクション（時刻指定モード時のみ）。現在時刻モードへ戻す。 */
    onEmptyStateAction(): void {
        if (this.mode() !== 'specified') return;
        this.onModeChange('now');
    }

    onModeChange(mode: TrainLocationMode): void {
        if (mode === 'specified') {
            const { hours, minutes } = railwayClock(this.at());
            const timeValue = formatTimeParam({ hours, minutes });
            this.#navigate(
                {
                    time: timeValue,
                    calendar_id:
                        this.calendarId() ??
                        this.#todaysCalendarListState.todaysCalendarId() ??
                        '',
                },
                // 今の時刻から移るとき、URL に残った special_id は持ち込まない
                ['special_id'],
            );
            return;
        }
        this.#navigateWithoutTimeParams();
    }

    onTimeInputValueChange(value: string): void {
        const parsed = fromTimeInputValue(value);
        if (!parsed) {
            return;
        }
        this.#navigate({
            time: formatTimeParam(parsed),
            calendar_id:
                this.calendarId() ??
                this.#todaysCalendarListState.todaysCalendarId() ??
                '',
        });
    }

    #navigate(overrides: Record<string, string>, remove: string[] = []): void {
        const params = { ...this.#route.snapshot.params, ...overrides };
        for (const key of remove) {
            if (!(key in overrides)) delete params[key];
        }
        this.#router.navigate(['/train-location', params]);
    }

    #navigateWithoutTimeParams(): void {
        const { time, calendar_id, special_id, ...rest } =
            this.#route.snapshot.params;
        void time;
        void calendar_id;
        void special_id;
        this.#router.navigate(['/train-location', rest]);
    }
}
