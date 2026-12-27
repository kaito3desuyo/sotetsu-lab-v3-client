import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    Injector,
    computed,
    effect,
    inject,
    PLATFORM_ID,
    signal,
} from '@angular/core';
import { isPlatformServer, NgTemplateOutlet } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatDividerModule } from '@angular/material/divider';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { OperationPostCardService } from 'src/app/shared/operation-post-card/operation-post-card.service';
import { PartialFailureNoticeComponent } from 'src/app/shared/partial-failure-notice/partial-failure-notice.component';
import { OfflineConditions } from 'src/app/core/offline/offline-snapshots';
import { NotificationService } from 'src/app/core/services/notification.service';
import { calendarCacheTag } from 'src/app/core/ssr/cache-control';
import { afterFirstRender } from 'src/app/core/ssr/first-render';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { formatCalendarSummaryLabel } from 'src/app/core/utils/format-calendar-summary-label.util';
import { formatPageTitle } from 'src/app/core/utils/format-page-title.util';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { tripDirectionLabel } from 'src/app/libs/trip/usecase/constants/trip.constant';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { parseTripDirectionParam } from 'src/app/shared/trip-direction-param.util';
import {
    omitNullishParams,
    parseUuid,
    readUrlParam,
} from 'src/app/shared/url-params/url-param';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import {
    buildStationGroups,
    findNeighborStations,
} from 'src/app/shared/station-groups.util';
import {
    buildCalendarOptions,
    calendarSelectionUrlParams,
    decodeCalendarSelection,
    encodeCalendarSelection,
    isSameCalendarSelection,
    readCalendarSelectionParams,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import { narrowContextToSpecial } from 'src/app/shared/special-day/special-day-trips.util';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { findInboundDirection } from 'src/app/shared/inbound-direction.util';
import { SpecialTripNoteComponent } from 'src/app/shared/special-trip-note/special-trip-note.component';
import { buildSpecialTripMarks } from 'src/app/shared/special-trip-note/special-trip-note.util';
import { StepNavComponent } from 'src/app/shared/step-nav/step-nav.component';
import { StepTarget } from 'src/app/shared/step-nav/step-target.type';
import { StickyDirectionToggleComponent } from 'src/app/shared/sticky-direction-toggle/sticky-direction-toggle.component';
import { TodayCalendarButtonComponent } from 'src/app/shared/today-calendar-button/today-calendar-button.component';
import { TimetableStationTableComponent } from './components/timetable-station-table/timetable-station-table.component';
import { TimetableStationService } from './services/timetable-station.service';
import { TimetableStationStore } from './stores/timetable-station.store';
import { formatTimetableStationSummary } from './utils/timetable-station-summary.util';
import { AdPlaceholderComponent } from 'src/app/shared/ad-placeholder/ad-placeholder.component';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';

/** 駅の選択欄の先頭の「全線（駅を選ばない）」の値。選ぶと全線時刻表へ移る（2026-10-22） */
export const ALL_LINE_OPTION = '__all-line__';

@Component({
    selector: 'app-timetable-station',
    templateUrl: './timetable-station.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AdPlaceholderComponent,
        MatDividerModule,
        MatFormFieldModule,
        MatProgressBarModule,
        MatSelectModule,
        NgTemplateOutlet,
        DateFnsPipe,
        ControlBandComponent,
        EmptyStateComponent,
        LazyOptionsDirective,
        NotFoundContentComponent,
        SkeletonBarComponent,
        SpecialTripNoteComponent,
        PartialFailureNoticeComponent,
        StepNavComponent,
        StickyDirectionToggleComponent,
        TimetableStationTableComponent,
        TodayCalendarButtonComponent,
    ],
})
export class TimetableStationComponent {
    protected readonly adSlots = AD_SLOTS;
    readonly #destroyRef = inject(DestroyRef);
    readonly #injector = inject(Injector);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #notificationService = inject(NotificationService);
    readonly #store = inject(TimetableStationStore);
    readonly #operationPostCardService = inject(OperationPostCardService);
    readonly #timetableStationService = inject(TimetableStationService);
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly #calendarListState = inject(CalendarListState);
    readonly #specialCalendarListState = inject(SpecialCalendarListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #agencyListState = inject(AgencyListState);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));
    readonly #ssrResponse = inject(SsrResponse);
    readonly #pageMeta = inject(PageMeta);
    readonly #pageNotFound = inject(PageNotFound);

    /** URL に値があるのに不正、または存在しない ID のとき true（本体の代わりに見つからない表示を出す） */
    readonly notFound = signal(false);

    readonly calendars = this.#calendarListState.calendars;
    readonly stationOptions = this.#routeStationListState.stations;
    readonly #routeStations = this.#routeStationListState.routeStations;
    readonly #agencies = this.#agencyListState.agencies;

    /** 駅 select の選択肢（「会社名 路線名」でまとめる。検索カードと共通）。 */
    readonly stationGroups = computed(() =>
        buildStationGroups(this.#routeStations(), this.#agencies()),
    );

    readonly allLineOption = ALL_LINE_OPTION;

    readonly #operatingSystemEndsByRouteId =
        this.#routeStationListState.operatingSystemEndsByRouteId;

    /**
     * 前後の駅（分岐駅は隣を全部）。右が上り側・左が下り側（2026-10-23）。docs/design.md「前後へ送る」
     * 路線ごとの上りの向きは運行系統の始点側（列車位置情報の図の向きと同じ）
     */
    readonly neighborStations = computed(() => {
        const endsByRouteId = this.#operatingSystemEndsByRouteId();
        return findNeighborStations(
            this.stationGroups(),
            this.stationId(),
            (group) =>
                findInboundDirection(
                    group.stations.map((station) => station.stationId),
                    endsByRouteId[group.routeId],
                ),
        );
    });

    /** 上り/下り 全幅2セグメントトグルの選択肢（98 G0-3・mockup-01） */

    readonly isLoading = this.#store.isLoading;
    readonly hasFetchedTimetable = this.#store.hasFetchedTimetable;
    readonly partialFailure = this.#store.partialFailure;
    /** 骨組みの時の行の数と、1 行の列車のセルの数 */
    readonly skeletonHours = Array.from({ length: 4 }, (_, i) => i);
    readonly skeletonCells = Array.from({ length: 6 }, (_, i) => i);
    readonly calendarId = this.#store.calendarId;
    /** 選んでいる臨時ダイヤ（定期なら null） */
    readonly specialId = this.#store.specialId;
    readonly stationId = this.#store.stationId;
    readonly tripDirection = this.#store.tripDirection;
    readonly calendar = this.#store.calendar;
    readonly timetableData = this.#store.timetableData;
    readonly todaysCalendarIds =
        this.#todaysCalendarListState.todaysCalendarIds;

    /**
     * B7: 表示中 calendar が「今日有効なダイヤ集合」に含まれるか。
     * resolver/ストアに新規状態を足さず、コンポーネント内の派生値として持つ。
     */
    readonly isTodaysCalendar = computed(() => {
        const calendarId = this.calendarId();
        return !!calendarId && this.todaysCalendarIds().includes(calendarId);
    });

    /**
     * 各列車の充当編成を出すか。セルの @if で要素が増えるので、サーバーと同じ false で最初の描画をしてから切り替える（spec 5.3）。
     * 取得するかの判断（isTodaysCalendar）は最初の描画を待たない。
     */
    readonly showCurrentFormation = afterFirstRender(
        this.isTodaysCalendar,
        false,
    );

    /** 駅 select の選択中の駅。選択肢を作る前（lazy-options）の表示に使う。 */
    readonly selectedStation = computed(() =>
        this.stationOptions().find(
            (station) => station.stationId === this.stationId(),
        ),
    );

    /** ダイヤ select の選択中表示（改正日 + ダイヤ名）に使う。 */
    readonly selectedCalendar = computed(() =>
        this.calendars().find(
            (calendar) => calendar.calendarId === this.calendarId(),
        ),
    );

    readonly specials = this.#specialCalendarListState.specials;
    /** ダイヤの欄の並び（定期の直後にその臨時）。運用表と同じ */
    readonly calendarOptions = computed(() =>
        buildCalendarOptions(this.calendars(), this.specials()),
    );
    /** ダイヤの欄の値（`encodeCalendarSelection`） */
    readonly selectedCalendarValue = computed(() => {
        const calendarId = this.calendarId();
        return calendarId === null
            ? null
            : encodeCalendarSelection({
                  calendarId,
                  specialId: this.specialId(),
              });
    });
    /** 選択肢を作る前（lazy-options）の欄の表示に使う、選んでいる行 */
    readonly selectedCalendarOption = computed(() => {
        const value = this.selectedCalendarValue();
        return this.calendarOptions().find((option) => option.value === value);
    });
    /** 選んでいる臨時ダイヤの名前。一覧に無ければ文脈から引く */
    readonly specialName = computed(() => {
        const specialId = this.specialId();
        if (!specialId) return null;
        return (
            this.specials().find((s) => s.calendarId === specialId)
                ?.calendarName ??
            this.#store
                .specialTripContext()
                ?.specials.find((s) => s.calendarId === specialId)
                ?.calendarName ??
            null
        );
    });

    /** 題名。駅名・方向・ダイヤは取ったデータから作る（題名のためだけに API を叩かない） */
    readonly pageTitle = computed(() => {
        const stationName = this.stationOptions().find(
            (station) => station.stationId === this.stationId(),
        )?.stationName;
        const calendar = this.selectedCalendar();
        return formatPageTitle(
            stationName ? `${stationName}駅 時刻表` : '駅別時刻表',
            [
                tripDirectionLabel.get(this.tripDirection()),
                calendar ? formatCalendarSummaryLabel(calendar) : null,
                this.specialName(),
            ],
        );
    });

    /**
     * 印と注記に使う臨時の文脈。臨時 S を選んでいるときは S の 1 つに絞る（◇ は出さない）。
     * 文脈が取れていない間は null（親の定期の姿）
     */
    readonly #specialContext = computed(() =>
        narrowContextToSpecial(
            this.#store.specialTripContext(),
            this.specialId(),
        ),
    );

    /** 表に出ている列車の ◆ と、表の下の注記（臨時の運転日・運休日） */
    readonly #specialTrips = computed(() =>
        buildSpecialTripMarks(
            this.#specialContext(),
            this.#store.visibleTrips(),
            this.calendarId(),
        ),
    );
    readonly specialMarks = computed(() => this.#specialTrips().marks);
    readonly specialNotes = computed(() => this.#specialTrips().notes);

    readonly isEmpty = computed(
        () => !!this.calendar() && this.timetableData().length === 0,
    );

    /** 細帯の要約（絞り込みはこのページに無いので常に表示）。 */
    readonly bandSummary = computed(() =>
        formatTimetableStationSummary({
            stationName: this.stationOptions().find(
                (station) => station.stationId === this.stationId(),
            )?.stationName,
            calendar: this.selectedCalendar(),
            special: this.specialName()
                ? { calendarName: this.specialName()! }
                : null,
            directionLabel: tripDirectionLabel.get(this.tripDirection()),
        }),
    );

    /** G12: 空状態の次アクション（反対方向へ切り替え）に使う方向・ラベル（mockup-07 準拠）。 */
    readonly oppositeDirection = computed(() =>
        this.tripDirection() === ETripDirection.INBOUND
            ? ETripDirection.OUTBOUND
            : ETripDirection.INBOUND,
    );
    readonly oppositeDirectionActionLabel = computed(
        () =>
            `${this.oppositeDirection() === ETripDirection.OUTBOUND ? '下り' : '上り'}時刻表を表示する`,
    );

    constructor() {
        // 取ったデータで題名を詳しくする（spec 5.1。題名のためだけに API を叩かない）
        // 見つからない間は動かさない（PageNotFound.mark() の題名を上書きしない）
        effect(() => {
            if (this.notFound()) return;
            this.#pageMeta.setTitle(this.pageTitle());
        });

        // 自分が運用目撃情報を投稿したとき、この画面の充当編成を取り直す
        this.#operationPostCardService.submitEvent$
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe(() => void this.#refetchSightingsAfterPost());

        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const selectionParams = readCalendarSelectionParams(paramMap);
                const stationIdParam = readUrlParam(
                    paramMap.get('station_id'),
                    parseUuid,
                );
                const tripDirectionParam = readUrlParam(
                    paramMap.get('trip_direction'),
                    parseTripDirectionParam,
                );

                // 値があるのに不正（"undefined"・"abc" など）、または駅の一覧に無い駅なら、
                // 見つからない表示にして取得しない。駅の一覧は pageResolver が初期化を待つので追加の取得は要らない
                // （一覧が空のときは、読み込みの失敗と区別できないので判定しない）
                const stations = this.stationOptions();
                if (
                    selectionParams.kind === 'invalid' ||
                    stationIdParam.kind === 'invalid' ||
                    tripDirectionParam.kind === 'invalid' ||
                    (stationIdParam.kind === 'ok' &&
                        stations.length > 0 &&
                        !stations.some(
                            (station) =>
                                station.stationId === stationIdParam.value,
                        ))
                ) {
                    this.#markNotFound();
                    return;
                }
                if (this.notFound()) {
                    this.notFound.set(false);
                    this.#pageNotFound.clear();
                }

                // 値が無いものは今までどおり補う
                const urlSelection =
                    selectionParams.kind === 'ok'
                        ? selectionParams.value
                        : null;
                const rawCalendarId = urlSelection?.calendarId ?? null;
                const rawStationId =
                    stationIdParam.kind === 'ok' ? stationIdParam.value : null;
                const tripDirection =
                    tripDirectionParam.kind === 'ok'
                        ? tripDirectionParam.value
                        : null;

                // 既定表示（mockup-01）: パラメータ不足時は 横浜 / 今日のダイヤ / 上り へ補完
                if (!rawCalendarId || !rawStationId || tripDirection === null) {
                    // サーバーでは補わない。補う先は今日のダイヤなので、CDN に置く HTML に今日を入れない。
                    // 骨組みのまま返し、ブラウザで起動した後に補う（spec 13.2）
                    if (this.#isServer) return;

                    const defaultCalendarId =
                        rawCalendarId ??
                        this.#todaysCalendarListState.todaysCalendarId();
                    const defaultStationId =
                        rawStationId ??
                        this.stationOptions().find(
                            (s) => s.stationName === '横浜',
                        )?.stationId ??
                        this.stationOptions()[0]?.stationId;
                    const defaultTripDirection = String(
                        tripDirection ?? ETripDirection.INBOUND,
                    );

                    if (defaultCalendarId && defaultStationId) {
                        this.#router.navigate(
                            [
                                'timetable',
                                'station',
                                {
                                    calendar_id: defaultCalendarId,
                                    station_id: defaultStationId,
                                    trip_direction: defaultTripDirection,
                                },
                            ],
                            { replaceUrl: true },
                        );
                        return;
                    }
                }

                const calendarId = rawCalendarId;
                const stationId = rawStationId;

                if (calendarId) {
                    this.#ssrResponse.addCacheTags(
                        urlSelection?.specialId
                            ? [
                                  calendarCacheTag(calendarId),
                                  calendarCacheTag(urlSelection.specialId),
                              ]
                            : [calendarCacheTag(calendarId)],
                    );
                }
                this.#store.setCalendarSelection(
                    calendarId
                        ? {
                              calendarId,
                              specialId: urlSelection?.specialId ?? null,
                          }
                        : null,
                );
                this.#store.setStationId(stationId);
                this.#store.setTripDirection(tripDirection);

                this.fetchData();
            });
    }

    #markNotFound(): void {
        // 取得中の古い結果が、見つからない表示のあとで何かを書かないようにする
        this.#store.nextFetchSeq();
        this.notFound.set(true);
        this.#pageNotFound.mark();
    }

    async fetchData(): Promise<void> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        this.#store.setHasFetchedTimetable(false);

        try {
            const requestedSpecialId = this.#store.specialId();
            // 圏外用の保存の鍵。定期のときは前と同じ形にする（S のときだけ specialId を足す）
            const conditions = {
                calendarId: this.#store.calendarId(),
                ...(requestedSpecialId
                    ? { specialId: requestedSpecialId }
                    : {}),
                stationId: this.#store.stationId(),
                tripDirection: this.#store.tripDirection(),
            };

            // 互いに依存しないので並行に取る（以前は 1 本ずつ待っていた）
            // 失敗を決める前に全部の終わりを待つ（遅れて届いた成功が、戻した中身を上書きしないように）
            const results = await Promise.allSettled([
                lastValueFrom(this.#timetableStationService.fetchCalendar()),
                lastValueFrom(this.#timetableStationService.fetchTrips()),
                lastValueFrom(this.#timetableStationService.fetchTripClasses()),
                lastValueFrom(this.#timetableStationService.fetchOperations()),
                lastValueFrom(
                    this.#timetableStationService.fetchSpecialTripContext(
                        this.selectedCalendar(),
                    ),
                ),
            ]);
            const failure = results.find(
                (result) => result.status === 'rejected',
            );
            if (failure) {
                // 通信できないときは、同じ条件で保存した中身を出す（古い取得の失敗では戻さない）
                if (this.#store.isLatestFetch(seq)) {
                    try {
                        await this.#store.restoreOfflineSnapshot(
                            'main',
                            conditions,
                        );
                    } catch {
                        // 保存した中身が壊れていても、取得の失敗をそのまま投げる
                    }
                }
                throw failure.reason;
            }
            // ダイヤの取得が成功して「無い」（null）と返ったときだけ、見つからない表示にする
            // （失敗は上で今までどおり扱っている）
            if (
                this.#store.isLatestFetch(seq) &&
                results[0].status === 'fulfilled' &&
                results[0].value === false
            ) {
                this.#markNotFound();
                return;
            }
            // 臨時 S を指す URL で、文脈が届いたのに S が一覧に無いときは、見つからない表示にする
            // （文脈が取れなかった null は親の定期の姿で出す）
            const context = this.#store.specialTripContext();
            if (
                this.#store.isLatestFetch(seq) &&
                requestedSpecialId &&
                context &&
                !context.specials.some(
                    (s) => s.calendarId === requestedSpecialId,
                )
            ) {
                this.#markNotFound();
                return;
            }
            // 取得がすべて成功した中身を、次に圏外のときのために保存する。
            // サーバーの削った運行で描いた回は全量でないので保存せず、全量を取り直したあとに保存する
            if (this.#store.isLatestFetch(seq)) {
                if (this.#timetableStationService.usedTransferredTrips()) {
                    this.#scheduleFullTripsRefetch(seq, conditions);
                } else {
                    void this.#store.saveOfflineSnapshot('main', conditions);
                }
            }
            // 時刻表はここで描ける。充当編成はセルの中だけなので、待たずに出す
            // 古い取得が先に終わっても骨組みを消さない（いちばん新しい取得だけが true にする）
            if (this.#store.isLatestFetch(seq)) {
                this.#store.setHasFetchedTimetable(true);
            }

            // 充当編成は列車の運用番号とダイヤ（今日かどうか）が揃ってから取る。
            // B7: 過去ダイヤ表示時は編成関連のフェッチ自体をスキップする
            if (this.isTodaysCalendar()) {
                const sightingsFetched = await lastValueFrom(
                    this.#timetableStationService.fetchOperationSightingTimeCrossSections(),
                );
                // 目撃は Service Worker に残らないので、時刻表とは別に、日付つきで保存する
                if (this.#store.isLatestFetch(seq)) {
                    // 前に保存した分に戻したときも、取れなかったことは知らせる
                    this.#store.setPartialFailure(!sightingsFetched);
                    await this.#saveOrRestoreSightings({
                        conditions: {
                            ...conditions,
                            date: railwayDateKey(),
                        },
                        fetched: sightingsFetched,
                    });
                }
            } else {
                this.#store.resetOperationSightingTimeCrossSections();
                this.#store.setPartialFailure(false);
            }
        } finally {
            // 途中の reject でローディングバーと骨組みが永久残留しないことを保証する
            if (this.#store.isLatestFetch(seq)) {
                this.#store.setHasFetchedTimetable(true);
            }
            this.#store.disableLoading();
        }
    }

    /**
     * サーバーの削った運行で描いた回だけ、描き終えたあとの idle に全量を取り直して入れ替える。
     * 取り直しの前に駅などを替えたら（世代が進む、または鍵を使った印が外れる）何もしない。
     */
    #scheduleFullTripsRefetch(
        seq: number,
        conditions: OfflineConditions,
    ): void {
        afterNextRender(
            () => {
                const run = () => void this.#refetchFullTrips(seq, conditions);
                if (typeof requestIdleCallback === 'function') {
                    requestIdleCallback(run);
                } else {
                    setTimeout(run, 0);
                }
            },
            { injector: this.#injector },
        );
    }

    async #refetchFullTrips(
        seq: number,
        conditions: OfflineConditions,
    ): Promise<void> {
        if (
            !this.#store.isLatestFetch(seq) ||
            !this.#timetableStationService.usedTransferredTrips()
        ) {
            return;
        }
        try {
            await lastValueFrom(this.#timetableStationService.fetchTrips());
        } catch {
            // 取れなくても、削った運行でこの駅の行は正しく描けている。そのままにする
            return;
        }
        if (this.#store.isLatestFetch(seq)) {
            void this.#store.saveOfflineSnapshot('main', conditions);
        }
    }

    /**
     * 投稿のあと、この画面の充当編成（目撃の断面）だけを取り直す。
     * 時刻表・ダイヤ・駅は取り直さない。充当編成を出していない（今日のダイヤでない）ときは何もしない。
     * 投稿は 'sighting' のキャッシュを捨てるので、ここで最新が取れる。
     */
    async #refetchSightingsAfterPost(): Promise<void> {
        if (!this.showCurrentFormation()) return;

        const seq = this.#store.currentFetchSeq();
        const conditions = {
            calendarId: this.#store.calendarId(),
            ...(this.#store.specialId()
                ? { specialId: this.#store.specialId() }
                : {}),
            stationId: this.#store.stationId(),
            tripDirection: this.#store.tripDirection(),
            date: railwayDateKey(),
        };
        this.#store.enableLoading();
        try {
            const fetched = await lastValueFrom(
                this.#timetableStationService.fetchOperationSightingTimeCrossSections(),
            );
            if (!fetched) {
                this.#notificationService.open(
                    'データを読み込めませんでした',
                    'OK',
                );
            } else if (this.#store.isLatestFetch(seq)) {
                void this.#store.saveOfflineSnapshot('sightings', conditions);
            }
            if (this.#store.isLatestFetch(seq)) {
                this.#store.setPartialFailure(!fetched);
            }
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

    /** 充当編成が取れたら保存し、取れなかったら同じ日の保存を戻す（戻せなければ今のまま） */
    async #saveOrRestoreSightings(params: {
        conditions: OfflineConditions;
        fetched: boolean;
    }): Promise<void> {
        if (params.fetched) {
            void this.#store.saveOfflineSnapshot(
                'sightings',
                params.conditions,
            );
            return;
        }
        try {
            await this.#store.restoreOfflineSnapshot(
                'sightings',
                params.conditions,
            );
        } catch {
            // 保存した中身が壊れていても、従来どおり充当編成を出さないだけにする
        }
    }

    onStationChange(stationId: string): void {
        if (stationId === ALL_LINE_OPTION) {
            this.#handleNavigationResult(
                this.#router.navigate([
                    ...omitNullishParams([
                        'timetable',
                        'all-line',
                        {
                            calendar_id: this.calendarId(),
                            special_id: this.specialId(),
                            trip_direction: this.tripDirection(),
                        },
                    ]),
                ]),
            );
            return;
        }
        if (stationId === this.stationId()) return;
        const navigation = this.#router.navigate([
            ...omitNullishParams([
                'timetable',
                'station',
                {
                    calendar_id: this.calendarId(),
                    special_id: this.specialId(),
                    station_id: stationId,
                    trip_direction: this.tripDirection(),
                },
            ]),
        ]);
        this.#handleNavigationResult(navigation);
    }

    /** ダイヤの欄の値（`encodeCalendarSelection`）。「今日」の ID だけの値も同じに読める */
    onCalendarChange(value: string): void {
        const selection = value ? decodeCalendarSelection(value) : null;
        if (!selection) return;
        const calendarId = this.calendarId();
        const current =
            calendarId === null
                ? null
                : { calendarId, specialId: this.specialId() };
        if (isSameCalendarSelection(selection, current)) return;
        const navigation = this.#router.navigate([
            ...omitNullishParams([
                'timetable',
                'station',
                {
                    // 前の臨時を持ち越さない（臨時から親の定期へ戻れるように）
                    special_id: null,
                    ...calendarSelectionUrlParams(selection),
                    station_id: this.stationId(),
                    trip_direction: this.tripDirection(),
                },
            ]),
        ]);
        this.#handleNavigationResult(navigation);
    }

    onStep(target: StepTarget): void {
        this.onStationChange(target.id);
    }

    onDirectionChange(value: number | string): void {
        const tripDirection = Number(value) as ETripDirection;
        if (tripDirection === this.tripDirection()) return;

        const navigation = this.#router.navigate([
            ...omitNullishParams([
                'timetable',
                'station',
                {
                    calendar_id: this.calendarId(),
                    special_id: this.specialId(),
                    station_id: this.stationId(),
                    trip_direction: tripDirection,
                },
            ]),
        ]);

        this.#handleNavigationResult(navigation);
    }

    #handleNavigationResult(navigation: Promise<boolean>): void {
        navigation
            .then((succeeded) => {
                if (!succeeded) {
                    console.error('timetable navigation did not complete');
                    this.#notificationService.open(
                        'ページを移動できませんでした',
                        'OK',
                    );
                }
            })
            .catch((error) => {
                console.error('timetable navigation failed', error);
                this.#notificationService.open(
                    'ページを移動できませんでした',
                    'OK',
                );
            });
    }
}
