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
import { isPlatformServer } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { calendarCacheTag } from 'src/app/core/ssr/cache-control';
import { afterFirstRender } from 'src/app/core/ssr/first-render';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { formatCalendarSummaryLabel } from 'src/app/core/utils/format-calendar-summary-label.util';
import { formatPageTitle } from 'src/app/core/utils/format-page-title.util';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { NotificationService } from 'src/app/core/services/notification.service';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import {
    CalendarSelection,
    calendarSelectionUrlParams,
    isSameCalendarSelection,
    readCalendarSelectionParams,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { OperationTableCardComponent } from './components/operation-table-card/operation-table-card.component';
import { OperationTableFilterComponent } from './components/operation-table-filter/operation-table-filter.component';
import { OperationTableService } from './services/operation-table.service';
import { OperationTableStore } from './stores/operation-table.store';
import {
    deriveGroupName,
    matchesGroupFilter,
} from 'src/app/shared/operation-group.util';
import { buildItineraryLinkLabels } from 'src/app/libs/operation/usecase/build-itinerary-link-labels.util';
import { isTransferEnd } from 'src/app/libs/operation/usecase/transfer-marker.util';
import { formatOperationTableSummary } from './utils/operation-table-summary.util';
import { SERVER_RENDERED_CARDS } from './utils/prune-operation-trips.util';
import { AdPlaceholderComponent } from 'src/app/shared/ad-placeholder/ad-placeholder.component';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';

/** 絞り込み無し。fallback を毎回作らないよう 1 つに */
const NO_GROUP_NAMES: string[] = [];

@Component({
    selector: 'app-operation-table',
    templateUrl: './operation-table.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        AdPlaceholderComponent,
        MatProgressBarModule,
        ControlBandComponent,
        EmptyStateComponent,
        NotFoundContentComponent,
        OperationTableFilterComponent,
        OperationTableCardComponent,
        SkeletonBarComponent,
    ],
})
export class OperationTableComponent {
    protected readonly adSlots = AD_SLOTS;
    readonly #destroyRef = inject(DestroyRef);
    readonly #injector = inject(Injector);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #notificationService = inject(NotificationService);
    readonly #store = inject(OperationTableStore);
    readonly #operationTableService = inject(OperationTableService);
    readonly #calendarListState = inject(CalendarListState);
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly #specialCalendarListState = inject(SpecialCalendarListState);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));
    /** 引数なしで取り始めた今日の選択。移った先の emission が同じ組なら取り直さないために覚える */
    #handoffSelection: CalendarSelection | null = null;
    readonly #ssrResponse = inject(SsrResponse);
    readonly #pageMeta = inject(PageMeta);
    readonly #pageNotFound = inject(PageNotFound);

    /** URL に値があるのに不正、または存在しないダイヤのとき true（本体の代わりに見つからない表示を出す） */
    readonly notFound = signal(false);

    readonly isLoading = this.#store.isLoading;
    readonly calendarId = this.#store.calendarId;
    readonly specialId = this.#store.specialId;
    readonly special = this.#store.special;
    readonly calendar = this.#store.calendar;
    readonly calendars = this.#calendarListState.calendars;
    readonly specials = this.#specialCalendarListState.specials;
    readonly operationTrips = this.#store.sortedOperationTrips;
    readonly itineraryLinks = this.#store.itineraryLinks;
    readonly stations = this.#store.stations;
    readonly tripClasses = this.#store.tripClasses;
    /** 端末に保存した運用群の絞り込み。サーバーは保存を読めないので、最初の描画は絞らない形（spec 13.2） */
    readonly selectedGroupNames = afterFirstRender(
        this.#store.normalizedSelectedGroupNames,
        NO_GROUP_NAMES,
    );

    readonly hasFetchedOperationTrips = this.#store.hasFetchedOperationTrips;
    /** 骨組みのカードの数。1440px で 4 面 × 2 段あれば画面 1 枚分を埋める */
    readonly skeletonCards = Array.from({ length: 8 }, (_, i) => i);
    /** サーバーで中身まで描くカードの数（値と理由は prune-operation-trips.util） */
    readonly SERVER_RENDERED_CARDS = SERVER_RENDERED_CARDS;
    /** 5 枚目からの運用の列車が削ってある間は true。届くまで、5 枚目からのカードは場所取りのまま描かない */
    readonly isPartial = this.#store.isPartial;
    /** 骨組みのカード 1 枚の列車の行の数 */
    readonly skeletonRows = Array.from({ length: 12 }, (_, i) => i);

    readonly isEmpty = computed(
        () =>
            this.hasFetchedOperationTrips() &&
            !!this.calendar() &&
            this.operationTrips().length === 0,
    );

    readonly filterActive = computed(
        () => this.selectedGroupNames().length > 0,
    );
    readonly bandSummary = computed(() => {
        const trips = this.operationTrips();
        const shown = trips.filter((t) =>
            matchesGroupFilter(
                t.operation.operationNumber,
                this.selectedGroupNames(),
            ),
        ).length;
        return formatOperationTableSummary({
            calendar: this.calendar(),
            special: this.special(),
            selectedGroupNames: this.selectedGroupNames(),
            shown,
            total: trips.length,
        });
    });

    onClearFilter(): void {
        this.#store.setSelectedGroupNames([]);
    }

    /** 題名。ダイヤは取ったデータから作る */
    readonly pageTitle = computed(() => {
        const calendar = this.calendar();
        return formatPageTitle('運用表', [
            calendar ? formatCalendarSummaryLabel(calendar) : null,
            // 臨時の名前の並びは仮（Task 9 で決める）
            this.special()?.calendarName,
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
                const params = readCalendarSelectionParams(paramMap);

                // 値があるのに不正（"undefined"・"abc"、calendar_id の無い special_id など）なら、
                // 見つからない表示にして取得しない
                if (params.kind === 'invalid') {
                    this.#handoffSelection = null;
                    this.#markNotFound();
                    return;
                }
                if (this.notFound()) {
                    this.notFound.set(false);
                    this.#pageNotFound.clear();
                }

                const urlSelection = params.kind === 'ok' ? params.value : null;

                const selection =
                    urlSelection ??
                    this.#todaysCalendarListState.todaysSelection();

                // サーバーは URL を移さず、今日の選択のまま描く（todaysCalendarOnServerResolver が取ってある）。
                // 今日のダイヤが無ければ、取りにも行かず骨組みのまま返す
                if (this.#isServer && !urlSelection && !selection) return;

                // 引数なしで開いた直後の replaceUrl で来た emission は、取り始めた組と同じなら取り直さない
                // （取り直すと hydration の描画が骨組みに戻る）。別の組なら通常どおり取る
                const handoffSelection = this.#handoffSelection;
                this.#handoffSelection = null;
                if (
                    handoffSelection !== null &&
                    isSameCalendarSelection(handoffSelection, selection)
                ) {
                    return;
                }

                // モック 03: 無パラメータ時は今日の選択へフォールバックし、
                // 初回からカードを表示する（train-diagram と同一の replaceUrl 方式）。
                // サーバーが今日の選択で描いた HTML と合わせるため、移る前に同じ条件で取り始める
                if (!this.#isServer && !urlSelection && selection) {
                    this.#handoffSelection = selection;
                    this.#store.setCalendarSelection(selection);
                    this.fetchData();
                    this.#handleNavigationResult(
                        this.#router.navigate(
                            [
                                '/operation/table',
                                calendarSelectionUrlParams(selection),
                            ],
                            { replaceUrl: true },
                        ),
                    );
                    return;
                }

                if (selection) {
                    this.#ssrResponse.addCacheTags(
                        selection.specialId
                            ? [
                                  calendarCacheTag(selection.calendarId),
                                  calendarCacheTag(selection.specialId),
                              ]
                            : [calendarCacheTag(selection.calendarId)],
                    );
                }
                this.#store.setCalendarSelection(selection);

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
        const conditions = {
            calendarId: this.#store.calendarId(),
            specialId: this.#store.specialId(),
        };
        this.#store.enableLoading();
        this.#store.setHasFetchedOperationTrips(false);

        // 4 つは互いに依存しないので並行に取る。カードは全部そろってから 1 回だけ描く
        // （順に取ると、届くたびに 104 枚・2,500 行余りを描き直していた）
        const results = await Promise.allSettled([
            lastValueFrom(this.#operationTableService.fetchCalendar()),
            lastValueFrom(this.#operationTableService.fetchOperationTrips()),
            lastValueFrom(this.#operationTableService.fetchTripClasses()),
            lastValueFrom(this.#operationTableService.fetchSpecial()),
        ]);
        // 前後の運用が取れなくても運用表は出す（つながりを出さないだけ）。
        // 上の 4 つとは別に取り、失敗しても throw の対象にしない
        let hasFetchedItineraryLinks = true;
        const linksPromise = lastValueFrom(
            this.#operationTableService.fetchItineraryLinks(),
        ).catch(() => {
            hasFetchedItineraryLinks = false;
        });

        // api は無いダイヤに 404 でなく 200 と空の本文（null）を返す。取れて「無い」と分かったときだけ
        // 見つからない表示にする（失敗は下で今までどおり扱う）。取得を始めたときのダイヤで決める
        // 臨時が無い・親でない組（fetchSpecial が false）も同じ扱い
        const calendarMissing = [results[0], results[3]].some(
            (result) => result.status === 'fulfilled' && result.value === false,
        );

        // 臨時が無い・親でない組は、同じ組で api が返す 422 を別のエラーとして投げない（二重にしない）
        const specialMissing =
            results[3].status === 'fulfilled' && results[3].value === false;
        const failure = specialMissing
            ? undefined
            : results.find(
                  (result): result is PromiseRejectedResult =>
                      result.status === 'rejected',
              );

        // 取得に失敗しても読み込み中を解く。取れなかったときは、同じダイヤで保存した中身で
        // カードを出す（取得がすべて終わってから戻す。遅れて届いた成功が戻した中身を上書きしないように）
        await linksPromise;
        if (failure) {
            // 古い取得の失敗では戻さない。戻す処理が壊れていても、読み込み中は必ず解く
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
        }
        // 取得がすべて成功した中身を、次に圏外のときのために保存する。
        // サーバーの削った列車で描いた回は全量でないので保存せず、全量を取り直したあとに保存する
        const canSave =
            !failure && !calendarMissing && hasFetchedItineraryLinks;
        if (this.#store.isLatestFetch(seq)) {
            if (
                this.#operationTableService.usedTransferredTrips() &&
                this.#store.isPartial()
            ) {
                this.#scheduleFullTripsRefetch(seq, conditions, canSave);
            } else if (canSave) {
                void this.#store.saveOfflineSnapshot('main', conditions);
            }
        }
        this.#store.disableLoading();
        // 古い取得が先に終わっても骨組みを消さない（いちばん新しい取得だけが true にする）
        if (this.#store.isLatestFetch(seq)) {
            this.#store.setHasFetchedOperationTrips(true);
            if (calendarMissing) this.#markNotFound();
        }

        if (failure) {
            throw failure.reason;
        }
    }

    /**
     * サーバーの削った列車で描いた回だけ、hydration の直後（次の描画のあと）に全量を取り始める。
     * 5 枚目からのカードを早く出すため、idle は待たない。
     */
    #scheduleFullTripsRefetch(
        seq: number,
        conditions: { calendarId: string | null; specialId: string | null },
        canSave: boolean,
    ): void {
        afterNextRender(
            () => void this.#refetchFullTrips(seq, conditions, canSave),
            { injector: this.#injector },
        );
    }

    async #refetchFullTrips(
        seq: number,
        conditions: { calendarId: string | null; specialId: string | null },
        canSave: boolean,
    ): Promise<void> {
        // 取り直しの前にダイヤを替えたら（世代が進む）、新しい取得が全量を取るので何もしない
        if (!this.#store.isLatestFetch(seq) || !this.#store.isPartial()) {
            return;
        }
        try {
            await lastValueFrom(
                this.#operationTableService.fetchOperationTrips(),
            );
        } catch (error) {
            // 先頭のカードは削らない中身で描けている。5 枚目からは届くまで場所取りのまま
            console.error('operation table full trips fetch failed', error);
            this.#notificationService.open(
                error instanceof Error
                    ? error.message
                    : '運用表を読み込めませんでした',
                'OK',
            );
            return;
        }
        if (
            canSave &&
            this.#store.isLatestFetch(seq) &&
            !this.#store.isPartial()
        ) {
            void this.#store.saveOfflineSnapshot('main', conditions);
        }
    }

    /**
     * 運用群はリアルタイム運用情報と同じく運用番号から導く（shared/operation-group.util）。
     * API `/v3/operations/groups` は 15 群のうち 5 群しか返さないので使わない。
     */
    isCardVisible(operationNumber: string): boolean {
        return matchesGroupFilter(operationNumber, this.selectedGroupNames());
    }

    /**
     * @defer の場所取りの高さ。カードと同じく、見出しと上下の余白（計 63px）+ 列車 1 本 32px
     * + 同じ向きへ続けて走る所のつなぎの行 8px（operation-table-card と同じ判定）。
     * 前後の運用の文言（text-xs = 行の高さ 16px。カードと同じ buildItineraryLinkLabels で数える）:
     * 頭 = 上余白 8px（pt-2）+ 16px = 24px、末尾 = 下余白 8px（pb-2）+ 16px = 24px、
     * 列車の途中の切り替え = 下余白 4px（pb-1）+ 16px = 20px を 1 件ごと。
     */
    placeholderHeight(operationTrip: OperationTripsDto): number {
        const trips = operationTrip.trips.map(({ trip }) => trip);
        const itineraryLinks = this.itineraryLinks();
        const transferAt = (index: number, side: 'in' | 'out'): boolean =>
            isTransferEnd({
                side,
                tripOperationListId:
                    operationTrip.trips[index].tripOperationListId,
                tripId: trips[index].tripId,
                links: itineraryLinks,
            });
        const links = trips.filter((trip, index) => {
            const next = trips[index + 1];
            return (
                !!next &&
                !trip.depotIn &&
                !next.depotOut &&
                !transferAt(index, 'in') &&
                !transferAt(index + 1, 'out') &&
                next.tripDirection === trip.tripDirection
            );
        }).length;
        const labels = buildItineraryLinkLabels({
            operationId: operationTrip.operation.operationId,
            tripIds: trips.map((trip) => trip.tripId),
            links: itineraryLinks,
            stationNameById: () => '',
        });
        const labelHeight =
            (labels.from ? 24 : 0) +
            (labels.to ? 24 : 0) +
            Object.values(labels.midTrip).reduce(
                (sum, mid) => sum + (mid.from ? 20 : 0) + (mid.to ? 20 : 0),
                0,
            );
        return 63 + trips.length * 32 + links * 8 + labelHeight;
    }

    /** カードヘッダの群バッジ。導けない運用番号なら undefined（バッジ非表示）。 */
    groupNameFor(operationNumber: string): string | undefined {
        return deriveGroupName(operationNumber) ?? undefined;
    }

    /** ダイヤ select 変更で calendar_id を差し替えて再取得する（モック 03） */
    onCalendarChange(selection: CalendarSelection): void {
        // 同じ組の選び直しはフィルターが弾く。ここでは親だけで比べない（臨時から同じ親の定期へ戻せなくなる）
        if (!selection.calendarId) return;

        this.#handleNavigationResult(
            this.#router.navigate([
                '/operation/table',
                calendarSelectionUrlParams(selection),
            ]),
        );
    }

    /** 「今日」。ボタンが流す値は使わず、今日の選択（臨時を含む）へ移る */
    onSelectToday(): void {
        const selection = this.#todaysCalendarListState.todaysSelection();
        if (selection) this.onCalendarChange(selection);
    }

    #handleNavigationResult(navigation: Promise<boolean>): void {
        navigation
            .then((succeeded) => {
                if (!succeeded) {
                    // 移れなかったので、あとの同じ条件の emission は取り直す
                    this.#handoffSelection = null;
                    console.error(
                        'operation table navigation did not complete',
                    );
                    this.#notificationService.open(
                        'ページを移動できませんでした',
                        'OK',
                    );
                }
            })
            .catch((error) => {
                this.#handoffSelection = null;
                console.error('operation table navigation failed', error);
                this.#notificationService.open(
                    'ページを移動できませんでした',
                    'OK',
                );
            });
    }
}
