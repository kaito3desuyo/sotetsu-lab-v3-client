import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    effect,
    inject,
    linkedSignal,
    signal,
} from '@angular/core';
import {
    takeUntilDestroyed,
    toObservable,
    toSignal,
} from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, map, switchMap } from 'rxjs/operators';
import { lastValueFrom, of } from 'rxjs';
import { calendarCacheTag } from 'src/app/core/ssr/cache-control';
import { afterFirstRender } from 'src/app/core/ssr/first-render';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { formatPageTitle } from 'src/app/core/utils/format-page-title.util';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { NotificationService } from 'src/app/core/services/notification.service';
import {
    formatCalendarSummaryLabel,
    formatCalendarSummaryPart,
} from 'src/app/core/utils/format-calendar-summary-label.util';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import {
    buildCalendarOptions,
    CalendarSelection,
    calendarSelectionUrlParams,
    decodeCalendarSelection,
    encodeCalendarSelection,
    isSameCalendarSelection,
    readCalendarSelectionParams,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import { joinSummaryParts } from 'src/app/shared/control-band/control-band-summary.util';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { parseUuid, readUrlParam } from 'src/app/shared/url-params/url-param';
import {
    findNeighborOperations,
    toOperationSelectOptions,
} from 'src/app/shared/operation-select-options.util';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { StepNavComponent } from 'src/app/shared/step-nav/step-nav.component';
import { StepTarget } from 'src/app/shared/step-nav/step-target.type';
import { TodayCalendarButtonComponent } from 'src/app/shared/today-calendar-button/today-calendar-button.component';
import { OperationRouteDiagramDrawingComponent } from './components/operation-route-diagram-drawing/operation-route-diagram-drawing.component';
import { OperationRouteDiagramRouteFilterComponent } from './components/operation-route-diagram-route-filter/operation-route-diagram-route-filter.component';
import { OperationRouteDiagramNavigateTimetable } from './interfaces/operation-route-diagram.interface';
import { OperationRouteDiagramService } from './services/operation-route-diagram.service';
import { OperationRouteDiagramStore } from './stores/operation-route-diagram.store';
import { buildItineraryLinkLabels } from 'src/app/libs/operation/usecase/build-itinerary-link-labels.util';
import {
    reconnectTripOperationLists,
    withOutsideStationColumns,
} from './utils/operation-route-diagram-reconnect-trip-operation-lists.util';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';
import { AdPlaceholderComponent } from 'src/app/shared/ad-placeholder/ad-placeholder.component';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';

@Component({
    selector: 'app-operation-route-diagram',
    templateUrl: './operation-route-diagram.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AdPlaceholderComponent,
        MatProgressBarModule,
        MatFormFieldModule,
        MatSelectModule,
        NgTemplateOutlet,
        DateFnsPipe,
        EmptyStateComponent,
        NotFoundContentComponent,
        OperationRouteDiagramRouteFilterComponent,
        OperationRouteDiagramDrawingComponent,
        SkeletonBarComponent,
        StepNavComponent,
        TodayCalendarButtonComponent,
        LazyOptionsDirective,
    ],
})
export class OperationRouteDiagramComponent {
    protected readonly adSlots = AD_SLOTS;
    readonly #destroyRef = inject(DestroyRef);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #operationRouteDiagramService = inject(
        OperationRouteDiagramService,
    );
    readonly #operationService = inject(OperationService);
    readonly #notification = inject(NotificationService);
    readonly #store = inject(OperationRouteDiagramStore);
    readonly #ssrResponse = inject(SsrResponse);
    readonly #pageMeta = inject(PageMeta);
    readonly #pageNotFound = inject(PageNotFound);

    /** URL に値があるのに不正、または存在しない運用のとき true（図の代わりに見つからない表示を出す） */
    readonly notFound = signal(false);
    readonly calendars = inject(CalendarListState).calendars;
    readonly specials = inject(SpecialCalendarListState).specials;
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    /** 今日の選択（臨時を含む）。サーバーは今日を取らないので、最初の描画は無い形（spec 5.2） */
    readonly #todaysSelection = afterFirstRender(
        this.#todaysCalendarListState.todaysSelection,
        null,
    );

    readonly isLoading = this.#store.isLoading;
    readonly isAwaitingOperationTrips = this.#store.isAwaitingOperationTrips;
    /** 骨組みの縦書きの駅名の列の数（スマホ幅で横にあふれない数） */
    readonly skeletonStationColumns = Array.from({ length: 8 }, (_, i) => i);
    /** 骨組みの列車の線の数 */
    readonly skeletonTripRows = Array.from({ length: 10 }, (_, i) => i);
    readonly calendar = this.#store.calendar;
    readonly operation = this.#store.operation;
    readonly special = this.#store.special;
    /** URL の運用。運用番号を外したら選択欄も空にする */
    readonly searchOperationId = this.#store.operationId;

    /**
     * 帯で選んでいるダイヤの組。値は `encodeCalendarSelection` の文字列（定期は `P`、臨時は `P:S`）。
     * - URL に special_id があるときは、その組で固定する（運用のダイヤが臨時でも親を決められる）
     * - 届いた運用のダイヤが替わったら、そのダイヤ（定期）にする（「戻る」で前の運用に戻ったときも）
     * - 運用を開いて取り終える前は、今日の選択に補わない（今日の一覧を余分に取らない）
     * - 運用が無いときは今日の選択。ダイヤだけ替えて同じ運用番号が無かったときは、選んだ組を残す
     */
    readonly selectedCalendarValue = linkedSignal<
        {
            urlSelection: CalendarSelection | null;
            calendarId: string | undefined;
            operationId: string | null;
            todaysSelection: CalendarSelection | null;
        },
        string | null
    >({
        source: () => ({
            urlSelection: this.#store.selection(),
            calendarId: this.calendar()?.calendarId,
            operationId: this.searchOperationId(),
            todaysSelection: this.#todaysSelection(),
        }),
        computation: (source, previous) => {
            if (source.urlSelection) {
                return encodeCalendarSelection(source.urlSelection);
            }
            // 同じ運用のまま臨時の組の URL から外れた（「戻る」）ときは、運用のダイヤ（定期）に戻す。
            // 別の運用へ移るとき（ダイヤを替えた直後）は、取り終えるまで選んだ組を残す
            if (
                previous?.source.urlSelection &&
                source.operationId === previous.source.operationId &&
                source.calendarId
            ) {
                return source.calendarId;
            }
            if (
                source.calendarId &&
                source.calendarId !== previous?.source.calendarId
            ) {
                return source.calendarId;
            }
            if (previous?.value) return previous.value;
            if (source.operationId) return source.calendarId ?? null;
            return source.todaysSelection
                ? encodeCalendarSelection(source.todaysSelection)
                : null;
        },
    });

    /** 帯で選んでいる組 */
    readonly selection = computed(() => {
        const value = this.selectedCalendarValue();
        return value ? decodeCalendarSelection(value) : null;
    });

    /** 欄の並び。運用表と同じ（buildCalendarOptions） */
    readonly calendarOptions = computed(() =>
        buildCalendarOptions(this.calendars(), this.specials()),
    );

    /** 帯で選んでいる欄の行。選択肢を作る前（lazy-options）の select の表示に使う。 */
    readonly selectedOption = computed(() => {
        const value = this.selectedCalendarValue();
        return this.calendarOptions().find((option) => option.value === value);
    });

    /** 選んでいる臨時ダイヤ（取った中身。まだなら一覧から）。定期なら null */
    readonly selectedSpecial = computed(() => {
        const specialId = this.selection()?.specialId;
        if (!specialId) return null;
        return (
            this.specials().find((s) => s.calendarId === specialId) ??
            (this.special()?.calendarId === specialId ? this.special() : null)
        );
    });

    /** 帯の運用番号の選択肢（検索カードと同じ並び）。 */
    readonly operationOptions = toSignal(
        toObservable(this.selection).pipe(
            switchMap((selection) =>
                selection
                    ? this.#operationService
                          .findManyByCalendarId({
                              calendarId: selection.calendarId,
                              asSpecial: selection.specialId ?? undefined,
                          })
                          .pipe(
                              // 選択肢が空のわけを知らせる（前後の運用への移動も出なくなる）
                              catchError(() => {
                                  this.#notification.open(
                                      '運用の一覧を取得できませんでした',
                                      'OK',
                                  );
                                  return of([]);
                              }),
                          )
                    : of([]),
            ),
            map(toOperationSelectOptions),
        ),
        { initialValue: [] },
    );

    readonly neighborOperations = computed(() =>
        findNeighborOperations(
            this.operationOptions(),
            this.searchOperationId(),
        ),
    );

    readonly #rawTripOperationLists = this.#store.tripOperationLists;
    // B5: 路線チップ絞り込み前の全駅順（再接続の基準になる）。
    readonly #allStations = this.#store.stations;
    // B5: 路線チップの選択状態で絞り込んだ表示駅リスト（縦軸）。
    readonly #visibleStations = this.#store.visibleStations;

    // B5: 路線チップ OFF で縦軸から消えた駅を始発/終着に持つ行路を、表示中の列へ
    // 付け替える。表示中の駅より外の駅は端の「図外」の列、間の駅はその位置の「図外」の列。
    // SVG 描画（drawing）の座標系・findById による index 計算は
    // 一切変更せず、その入力となる駅 ID をここで付け替えるだけに留める。
    readonly tripOperationLists = computed(() => {
        const raw = this.#rawTripOperationLists();
        if (!raw) return raw;

        return reconnectTripOperationLists(
            raw,
            this.#allStations() ?? [],
            this.#visibleStations() ?? [],
        );
    });

    // 縦軸。図外の列を使う行路があるときだけ、その位置に「図外」の列を足す。
    readonly stations = computed(() => {
        const visibleStations = this.#visibleStations();
        if (!visibleStations) return visibleStations;

        return withOutsideStationColumns(
            visibleStations,
            this.tripOperationLists() ?? [],
        );
    });

    readonly itineraryLinks = this.#store.itineraryLinks;

    /** 前後の運用の文言（運用表と同じ）。図の中の点の横に描く */
    readonly linkLabels = computed(() => {
        const operation = this.operation();
        const trips = this.#rawTripOperationLists() ?? [];
        if (!operation) return null;

        const stationNames = new Map(
            (this.#allStations() ?? []).map((s) => [
                s.stationId,
                s.stationName,
            ]),
        );
        return buildItineraryLinkLabels({
            operationId: operation.operationId,
            tripIds: trips.map(({ trip }) => trip.tripId),
            links: this.itineraryLinks(),
            stationNameById: (id) => stationNames.get(id) ?? '',
        });
    });

    readonly drawingDisplayed = computed(
        () =>
            !!this.calendar() &&
            !!this.operation() &&
            !!this.stations()?.length &&
            !!this.tripOperationLists(),
    );

    /** 要約の頭「43G運」「2026/3/14改正 平日」。運用が無いときは選んでいる組だけ */
    readonly summaryLead = computed(() => {
        const operationNumber = this.operation()?.operationNumber;
        const calendar =
            this.calendar() ??
            this.calendars().find(
                (c) => c.calendarId === this.selection()?.calendarId,
            );
        return joinSummaryParts([
            operationNumber ? `${operationNumber}運` : null,
            calendar ? formatCalendarSummaryPart(calendar) : null,
            this.#specialName(),
        ]);
    });

    /**
     * 選んでいる臨時の名前。運用のダイヤが臨時そのものなら、ダイヤの名前と重なるので足さない。
     * 並びと書き方は仮（Task 9 で決める）
     */
    #specialName(): string | null {
        const special = this.selectedSpecial();
        if (!special || special.calendarId === this.calendar()?.calendarId) {
            return null;
        }
        return special.calendarName;
    }

    /** 運用の URL に付ける引数。臨時を選んでいるときだけ、ダイヤの組も付ける（定期は運用だけ） */
    #operationParams(
        operationId: string,
        selection: CalendarSelection | null = this.selection(),
    ): Record<string, string> {
        return selection?.specialId
            ? {
                  operation_id: operationId,
                  ...calendarSelectionUrlParams(selection),
              }
            : { operation_id: operationId };
    }

    onOperationChange(operationId: string): void {
        notifyNavigationFailure(
            this.#router.navigate([
                '/operation/route-diagram',
                this.#operationParams(operationId),
            ]),
            this.#notification,
        );
    }

    onStep(target: StepTarget): void {
        this.onOperationChange(target.id);
    }

    /** 欄の値（`encodeCalendarSelection` の文字列）から組に直して替える */
    onCalendarValueChange(value: string): void {
        const selection = value ? decodeCalendarSelection(value) : null;
        if (selection) void this.onCalendarChange(selection);
    }

    /** 「今日」。ボタンが流す値は使わず、今日の選択（臨時を含む）へ移る */
    onSelectToday(): void {
        const selection = this.#todaysCalendarListState.todaysSelection();
        if (selection) void this.onCalendarChange(selection);
    }

    /**
     * 同じ運用番号が新しい組にあればその運用へ、無ければ運用番号を外す。
     * 運用を開いていないときは選択肢を替えるだけ（同じ URL へは移れない）
     */
    async onCalendarChange(selection: CalendarSelection): Promise<void> {
        const previousValue = this.selectedCalendarValue();
        // 同じ組の選び直しは弾く。親だけで比べない（臨時から同じ親の定期へ戻せなくなる）
        if (
            !selection.calendarId ||
            isSameCalendarSelection(selection, this.selection())
        ) {
            return;
        }
        // URL の運用の番号（読み込み中でも前の運用の番号で探さない）
        const operationId = this.searchOperationId();
        const operationNumber =
            this.operationOptions().find((o) => o.operationId === operationId)
                ?.operationNumber ??
            (this.operation()?.operationId === operationId
                ? this.operation()?.operationNumber
                : undefined);
        this.selectedCalendarValue.set(encodeCalendarSelection(selection));
        if (!operationNumber) return;

        // 続けて替えたとき、先に選んだ組の結果で移らない
        const seq = this.#store.nextCalendarChangeSeq();
        let operations: OperationDetailsDto[];
        try {
            operations = await lastValueFrom(
                this.#operationService.findManyByCalendarId({
                    calendarId: selection.calendarId,
                    asSpecial: selection.specialId ?? undefined,
                }),
            );
        } catch {
            if (!this.#store.isLatestCalendarChange(seq)) return;
            // 「その番号が無い」と取り違えないよう、移らずに知らせて選択を戻す
            this.selectedCalendarValue.set(previousValue);
            this.#notification.open('運用の一覧を取得できませんでした', 'OK');
            return;
        }
        if (!this.#store.isLatestCalendarChange(seq)) return;
        const same = operations.find(
            (o) => o.operationNumber === operationNumber,
        );
        notifyNavigationFailure(
            this.#router.navigate(
                same
                    ? [
                          '/operation/route-diagram',
                          this.#operationParams(same.operationId, selection),
                      ]
                    : ['/operation/route-diagram'],
            ),
            this.#notification,
        );
    }

    /** 題名。運用番号とダイヤは取ったデータから作る */
    readonly pageTitle = computed(() => {
        const calendar = this.calendar();
        return formatPageTitle('運用行路図', [
            this.operation()?.operationNumber,
            calendar ? formatCalendarSummaryLabel(calendar) : null,
            // 臨時の名前の並びは仮（Task 9 で決める）
            this.#specialName(),
        ]);
    });

    constructor() {
        // 取ったデータで題名を詳しくする（spec 5.1。題名のためだけに API を叩かない）
        // 見つからない間は動かさない（PageNotFound.mark() の題名を上書きしない）
        effect(() => {
            if (this.notFound()) return;
            this.#pageMeta.setTitle(this.pageTitle());
        });

        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const operationIdParam = readUrlParam(
                    paramMap.get('operation_id'),
                    parseUuid,
                );
                const calendarParams = readCalendarSelectionParams(paramMap);

                // 値があるのに不正（"undefined"・"abc"、calendar_id の無い special_id など）なら、
                // 見つからない表示にして取得しない
                if (
                    operationIdParam.kind === 'invalid' ||
                    calendarParams.kind === 'invalid'
                ) {
                    this.#markNotFound();
                    return;
                }
                if (this.notFound()) {
                    this.notFound.set(false);
                    this.#pageNotFound.clear();
                }

                const operationId =
                    operationIdParam.kind === 'ok'
                        ? operationIdParam.value
                        : null;

                // 臨時を選んでいる URL だけ、その組を持つ（定期の URL は届いた運用のダイヤで決める）
                this.#store.setSelection(
                    calendarParams.kind === 'ok' &&
                        calendarParams.value.specialId
                        ? calendarParams.value
                        : null,
                );
                this.#store.setOperationId(operationId);
                // 運用番号を外したとき（ダイヤを替えて同じ番号が無かった）、前の運用の図を残さない（2026-10-22）
                if (!operationId) this.#store.setOperationTrips(null);
                // 値が無いときは取得しないが、前の運用の取得の結果（無い・保存）を捨てる
                if (!operationId) this.#store.nextFetchSeq();
                this.fetchData();
            });
    }

    onClickNavigateTimetable(ev: OperationRouteDiagramNavigateTimetable): void {
        this.#router.navigate([
            '/timetable',
            'all-line',
            {
                calendar_id: this.#store.calendarId(),
                trip_block_id: ev.tripBlockId,
                trip_direction: ev.tripDirection,
            },
        ]);
    }

    /** G12: 空状態（運用番号未設定）の次アクション。運用表へ誘導する。 */
    onEmptyStateActionClick(): void {
        this.#router.navigate(['/operation/table']);
    }

    #markNotFound(): void {
        // 前の URL の取得が遅れて終わっても、保存や見つからない表示の決定に使わない
        this.#store.nextFetchSeq();
        this.notFound.set(true);
        this.#pageNotFound.mark();
    }

    async fetchData(): Promise<void> {
        if (!this.#store.operationId()) return;

        const seq = this.#store.nextFetchSeq();
        const conditions = {
            operationId: this.#store.operationId(),
            specialId: this.#store.selection()?.specialId ?? null,
        };
        this.#store.enableLoading();
        this.#store.setHasFetchedOperationTrips(false);

        // 列車と駅は互いに依存しないので並行に取る
        const results = await Promise.allSettled([
            lastValueFrom(
                this.#operationRouteDiagramService.fetchOperationTrips(),
            ),
            lastValueFrom(this.#operationRouteDiagramService.fetchStations()),
            lastValueFrom(this.#operationRouteDiagramService.fetchSpecial()),
        ]);

        // 前後の運用はダイヤが分かってから取る。取れなくても行路図は出す
        let hasFetchedItineraryLinks = true;
        try {
            await lastValueFrom(
                this.#operationRouteDiagramService.fetchItineraryLinks(),
            );
        } catch {
            hasFetchedItineraryLinks = false;
            this.#store.setItineraryLinks([]);
        }

        // api は無い運用に 404 でなく 200 と空の本文（null）を返す。取れて「無い」と分かったときだけ
        // 見つからない表示にする（失敗は下で今までどおり扱う）
        const operationMissing =
            results[0].status === 'fulfilled' && results[0].value === false;

        // 臨時が無い・親でない組（fetchSpecial が false）も見つからない表示にする。
        // 同じ組で api が返す 422 は別のエラーとして投げない（二重にしない）
        const specialMissing =
            results[2].status === 'fulfilled' && results[2].value === false;

        const failure = specialMissing
            ? undefined
            : results.find(
                  (result): result is PromiseRejectedResult =>
                      result.status === 'rejected',
              );
        if (failure) {
            // 通信できないときは、同じ運用で保存した中身を出す（古い取得の失敗では戻さない）。
            // 取得がすべて終わってから戻す（遅れて届いた成功が、戻した中身を上書きしないように）
            // 戻す処理が壊れていても、読み込み中は必ず解く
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
        } else if (
            !operationMissing &&
            !specialMissing &&
            hasFetchedItineraryLinks &&
            this.#store.isLatestFetch(seq)
        ) {
            // 取得がすべて成功した中身を、次に圏外のときのために保存する
            void this.#store.saveOfflineSnapshot('main', conditions);
        }

        // 取った運用のダイヤと、URL の組の親と臨時でタグを付ける（その時刻表が書き換わったら失効）
        const selection = this.#store.selection();
        const tagIds = new Set(
            [
                this.#store.calendarId(),
                selection?.calendarId,
                selection?.specialId,
            ].filter((id): id is string => !!id),
        );
        if (tagIds.size > 0) {
            this.#ssrResponse.addCacheTags(
                [...tagIds].map((id) => calendarCacheTag(id)),
            );
        }

        // 取得に失敗しても読み込み中を解く（進捗バーが出たまま止まらないように）
        this.#store.initializeSelectedRouteIds();
        this.#store.disableLoading();
        // 古い取得が先に終わっても骨組みを消さない（いちばん新しい取得だけが true にする）
        if (this.#store.isLatestFetch(seq)) {
            this.#store.setHasFetchedOperationTrips(true);
            // 取得を始めたときの運用の結果。URL が替わった後の古い取得では決めない
            if (operationMissing || specialMissing) this.#markNotFound();
        }

        if (failure) {
            throw failure.reason;
        }
    }
}
