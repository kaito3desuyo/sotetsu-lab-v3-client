import { FetchError } from 'src/app/core/classes/custom-error';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    signal,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSlideToggleChange } from '@angular/material/slide-toggle';
import { MatSnackBar, MatSnackBarRef } from '@angular/material/snack-bar';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, lastValueFrom, Observable, of } from 'rxjs';
import { map } from 'rxjs/operators';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { ErrorHandlerService } from 'src/app/core/services/error-handler.service';
import { NotificationService } from 'src/app/core/services/notification.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { tryCatchAsync } from 'src/app/core/utils/error-handling';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { buildRouteChipOptions } from 'src/app/shared/route-chip-options.util';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { FilterChipOption } from 'src/app/shared/filter-chips/filter-chip-option.type';
import { ServiceListState } from 'src/app/global-states/service-list.state';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { CreateTripDto } from 'src/app/libs/trip/usecase/dtos/create-trip.dto';
import { ReplaceTripDto } from 'src/app/libs/trip/usecase/dtos/replace-trip.dto';
import { LoadingService } from 'src/app/shared/loading/loading.service';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { parseTripDirectionParam } from 'src/app/shared/trip-direction-param.util';
import { parseUuid, readUrlParam } from 'src/app/shared/url-params/url-param';
import { FilterChipValue } from 'src/app/shared/filter-chips/filter-chip-option.type';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { AdminTimetableEditFormCalendarBandComponent } from './components/admin-timetable-edit-form-calendar-band/admin-timetable-edit-form-calendar-band.component';
import { AdminTimetableEditFormDraftRestoreSnackBarComponent } from './components/admin-timetable-edit-form-draft-restore-snack-bar/admin-timetable-edit-form-draft-restore-snack-bar.component';
import { AdminTimetableEditFormTripsComponent } from './components/admin-timetable-edit-form-trips/admin-timetable-edit-form-trips.component';
import { AdminTimetableEditFormService } from './services/admin-timetable-edit-form.service';
import { IAdminTimetableEditFormTripValue } from './interfaces/admin-timetable-edit-form.interface';
import {
    EAdminTimetableEditFormMode,
    EAdminTimetableEditFormStopType,
} from './enums/admin-timetable-edit-form.enum';
import { AdminTimetableEditFormStore } from './stores/admin-timetable-edit-form.store';

@Component({
    selector: 'app-admin-timetable-edit-form',
    templateUrl: './admin-timetable-edit-form.component.html',
    styleUrl: './admin-timetable-edit-form.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatProgressBarModule,
        NotFoundContentComponent,
        SkeletonBarComponent,
        AdminTimetableEditFormTripsComponent,
        AdminTimetableEditFormCalendarBandComponent,
    ],
})
export class AdminTimetableEditFormComponent {
    readonly #destroyRef = inject(DestroyRef);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #confirmDialog = inject(ConfirmDialogService);
    readonly #snackBar = inject(MatSnackBar);
    readonly #loading = inject(LoadingService);
    readonly #error = inject(ErrorHandlerService);
    readonly #notification = inject(NotificationService);
    readonly #serviceListState = inject(ServiceListState);
    readonly #agencyListState = inject(AgencyListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #timetableEditFormService = inject(AdminTimetableEditFormService);
    readonly #store = inject(AdminTimetableEditFormStore);
    readonly #pageNotFound = inject(PageNotFound);

    readonly isLoading = this.#store.isLoading;
    readonly hasFetchedEditForm = this.#store.hasFetchedEditForm;
    readonly mode = this.#store.mode;
    readonly EMode = EAdminTimetableEditFormMode;
    /** 骨組みの格子の行の数（画面 1 枚分を埋める数。あふれた分は箱が隠す） */
    readonly skeletonGridRows = Array.from({ length: 14 }, (_, i) => i);
    readonly serviceId = this.#serviceListState.serviceId;
    readonly calendarId = this.#store.calendarId;
    readonly tripDirection = this.#store.tripDirection;
    readonly calendar = this.#store.calendar;
    readonly routes = this.#store.routes;
    readonly selectedRouteIds = this.#store.selectedRouteIds;
    readonly stations = this.#store.sortedStations;
    readonly visibleStationIds = computed(() =>
        this.#store.sortedVisibleStations().map((s) => s.stationId),
    );
    readonly operationGroups = this.#store.operationGroups;
    readonly tripClasses = this.#store.tripClasses;
    readonly trips = this.#store.trips;
    readonly copySourceCandidates = this.#store.copySourceCandidates;
    readonly parentCalendars = this.#store.parentCalendars;
    readonly copySourceCalendarId = this.#store.copySourceCalendarId;
    readonly editableOperationIds = this.#store.editableOperationIds;
    readonly operationCalendarId = this.#store.operationCalendarId;
    readonly selectedTripBlockId = this.#store.tripBlockId;
    readonly isSaveTripsIndividually = this.#store.isSaveTripsIndividually;
    readonly lastSubmittedAt = toSignal(
        this.#timetableEditFormService
            .receiveSubmittedEvent()
            .pipe(map(() => new Date().getTime())),
    );

    readonly restoreTrips = signal<IAdminTimetableEditFormTripValue[] | null>(
        null,
    );

    /**
     * URL に値があるのに不正、または api が「無い」と返したダイヤ・列車のとき true
     * （フォームの代わりに見つからない表示を出す）。ブラウザで描くページなので 404 は返せない
     */
    readonly notFound = signal(false);

    /**
     * 追加で URL に calendar_id が無いとき true。操作帯だけを出し、フォームも骨組みも出さず、取得もしない
     * （今日のダイヤを選んでおくと、違うダイヤに入力するおそれがある）
     */
    readonly awaitingCalendar = signal(false);

    /** 操作帯の路線チップの選択肢。並びは全線時刻表と同じ関数で決める */
    readonly routeOptions = computed<FilterChipOption[]>(() =>
        buildRouteChipOptions(
            this.routes().map((route) => ({
                routeId: route.routeId,
                routeName:
                    route.routeName ?? route.routeNickName ?? route.routeId,
                agencyId: route.agencyId,
            })),
            this.#agencyListState.agencies(),
            this.#routeStationListState
                .routeStations()
                .map((route) => route.routeId),
        ),
    );

    private readonly band = viewChild(
        AdminTimetableEditFormCalendarBandComponent,
    );

    /**
     * 読み込んでから、利用者が手で入力した内容があるか。取り込んだ初期値（コピー元）や下書きの復元だけでは false。
     * フォームの dirty のときだけ onFormValueChange が呼ばれるので、そこで立て、読み込み直し・送信で下ろす
     */
    readonly hasUserInput = signal(false);

    /** 操作帯の上り・下りの表示。URL に向きが無いときは上り */
    readonly bandTripDirection = computed(
        () => this.#store.tripDirection() ?? ETripDirection.INBOUND,
    );

    constructor() {
        // ストアは訪問をまたいで残る。前の訪問の「取り終えた」で前のフォームが一瞬出ないようにする
        this.#store.setHasFetchedEditForm(false);

        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const mode = this.#route.snapshot.data
                    .mode as EAdminTimetableEditFormMode;
                const calendarIdParam = readUrlParam(
                    paramMap.get('calendar_id'),
                    parseUuid,
                );
                const tripDirectionParam = readUrlParam(
                    paramMap.get('trip_direction'),
                    parseTripDirectionParam,
                );
                const tripBlockIdParam = readUrlParam(
                    paramMap.get('trip_block_id'),
                    parseUuid,
                );
                const operationCalendarIdParam = readUrlParam(
                    paramMap.get('operation_calendar_id'),
                    parseUuid,
                );

                // 値があるのに不正（"undefined"・"abc" など）なら、見つからない表示にして取得しない。
                // 下書き・設定は消さない。前の URL の取得の結果が今の URL に効かないよう世代を進める
                if (
                    calendarIdParam.kind === 'invalid' ||
                    tripDirectionParam.kind === 'invalid' ||
                    tripBlockIdParam.kind === 'invalid' ||
                    operationCalendarIdParam.kind === 'invalid'
                ) {
                    this.#store.nextFetchSeq();
                    this.#store.setMode(mode);
                    this.#draftRestoreRef?.dismiss();
                    this.awaitingCalendar.set(false);
                    this.#markNotFound();
                    return;
                }
                this.#unmarkNotFound();
                this.#draftRestoreRef?.dismiss();
                this.restoreTrips.set(null);
                this.hasUserInput.set(false);

                if (
                    mode === EAdminTimetableEditFormMode.ADD &&
                    calendarIdParam.kind === 'missing'
                ) {
                    this.#store.nextFetchSeq();
                    this.#store.disableLoading();
                    this.#store.resetForNewSession();
                    this.#store.setMode(mode);
                    this.#store.setCalendarId(null);
                    this.#draftRestoreRef?.dismiss();
                    this.awaitingCalendar.set(true);
                    return;
                }
                this.awaitingCalendar.set(false);

                // 値が無いものは今までどおり（ダイヤ・向き・列車を決めないまま取得する）
                const calendarId =
                    calendarIdParam.kind === 'ok'
                        ? calendarIdParam.value
                        : null;
                const tripDirection =
                    tripDirectionParam.kind === 'ok'
                        ? tripDirectionParam.value
                        : null;
                const tripBlockId =
                    tripBlockIdParam.kind === 'ok'
                        ? tripBlockIdParam.value
                        : null;

                this.#store.resetForNewSession();
                this.#store.setMode(mode);
                this.#store.setCalendarId(calendarId);
                this.#store.setOperationCalendarId(
                    operationCalendarIdParam.kind === 'ok'
                        ? operationCalendarIdParam.value
                        : null,
                );
                if (tripDirection !== null) {
                    this.#store.setTripDirection(tripDirection);
                }
                if (tripBlockId) {
                    this.#store.setTripBlockId(tripBlockId);
                }

                this.fetchData();
            });
    }

    /**
     * 操作帯でダイヤを選んだとき。追加は向きも URL に書く（切り替えの表示と URL をそろえる）。
     * コピーは向きがコピー元で決まり URL に無いので、calendar_id だけ書き換える（trip_block_id は保つ）
     */
    onBandCalendarChange(calendarId: string): void {
        this.#confirmSwitch('ダイヤを切り替えますか？', () =>
            this.onBandChange(
                this.mode() === EAdminTimetableEditFormMode.ADD
                    ? {
                          calendar_id: calendarId,
                          trip_direction: this.bandTripDirection(),
                      }
                    : { calendar_id: calendarId },
            ),
        );
    }

    /** 操作帯で向きを選んだとき */
    onBandTripDirectionChange(tripDirection: number): void {
        this.#confirmSwitch('向きを切り替えますか？', () =>
            this.onBandChange({ trip_direction: tripDirection }),
        );
    }

    /**
     * 入力の途中なら確認してから切り替える。確認でキャンセルしたら操作帯の表示を元に戻す。
     * 下書きは直近の 1 件だけなので、切り替えた先で入力すると今の入力が消える
     */
    #confirmSwitch(title: string, run: () => void): void {
        if (!this.hasUserInput()) {
            run();
            return;
        }
        this.#confirmDialog
            .open({
                width: '480px',
                data: {
                    title,
                    html: '<p>入力中の内容は下書きに残ります。ただし、切り替えた先で入力すると消えます。</p>',
                    cancelButtonText: 'キャンセル',
                    goButtonText: '切り替える',
                },
            })
            .afterClosed()
            .subscribe((done) => {
                if (done) {
                    run();
                } else {
                    this.band()?.revert();
                }
            });
    }

    /** 操作帯の選び替え。今の matrix param を保ち、片方だけ書き換えて同じ画面を開き直す */
    onBandChange(change: {
        calendar_id?: string;
        trip_direction?: number;
    }): void {
        // 下書きは store の中ですでに最新（withSettingsStorage の debounce は端末への書き出しだけを遅らせ、
        // store は root なので遷移しても書き出しは走る）。遷移の前に確定させる処理は要らない
        notifyNavigationFailure(
            this.#router.navigate([
                '/admin/timetable',
                this.mode() ?? EAdminTimetableEditFormMode.ADD,
                { ...this.#route.snapshot.params, ...change },
            ]),
            this.#notification,
        );
    }

    #markNotFound(): void {
        this.notFound.set(true);
        this.#pageNotFound.mark();
    }

    /** 見つからない表示から戻るとき、mark() が入れた題名をルートの題名へ戻す */
    #unmarkNotFound(): void {
        if (!this.notFound()) return;
        this.notFound.set(false);
        this.#pageNotFound.clear();
    }

    async fetchData(): Promise<void> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        this.#store.setHasFetchedEditForm(false);

        try {
            // 5 本は互いに依存しないので同時に投げる
            const [, , , , calendarFound] = await lastValueFrom(
                forkJoin([
                    this.#timetableEditFormService.fetchStations(),
                    this.#timetableEditFormService.fetchRoutes(),
                    this.#timetableEditFormService.fetchOperations(),
                    this.#timetableEditFormService.fetchTripClasses(),
                    this.#timetableEditFormService.fetchCalendar(),
                ]),
            );
            // 前の URL の取得なら、決めることも続きを取ることもしない
            if (!this.#store.isLatestFetch(seq)) return;
            // api が「無い」と返した（失敗ではない）ときだけ、見つからない表示にする
            if (calendarFound === false) {
                this.#markNotFound();
                return;
            }

            if (this.mode() === EAdminTimetableEditFormMode.UPDATE) {
                const found = await lastValueFrom(
                    this.#timetableEditFormService.fetchTargetTripBlock(),
                );
                if (!this.#store.isLatestFetch(seq)) return;
                if (found === false) {
                    this.#markNotFound();
                    return;
                }
            } else {
                // COPY のコピー元は別のダイヤの列車でもよい。先に ID で取り、
                // フォームに入れると同時に向きを決める（URL に向きは無い）。
                if (this.mode() === EAdminTimetableEditFormMode.COPY) {
                    const found = await lastValueFrom(
                        this.#timetableEditFormService.fetchTargetTripBlock(),
                    );
                    if (!this.#store.isLatestFetch(seq)) return;
                    if (found === false) {
                        this.#markNotFound();
                        return;
                    }
                }
                // G9: ADD/COPY 両モードで「既存列車からコピー」を提供するため、
                // コピー元候補（同一ダイヤ・同一方向の trip-block 一覧）を取得する。
                await lastValueFrom(
                    this.#timetableEditFormService.fetchCopySourceCandidates(),
                );
            }
        } finally {
            this.#store.disableLoading();
            // 古い取得が先に終わっても骨組みを消さない（いちばん新しい取得だけが true にする）
            if (this.#store.isLatestFetch(seq)) {
                this.#store.setHasFetchedEditForm(true);
            }
        }

        if (this.notFound() || !this.#store.isLatestFetch(seq)) return;
        this.#proposeDraftRestoreIfAny();
    }

    onSelectCopySource(tripBlockId: string): void {
        lastValueFrom(
            this.#timetableEditFormService.selectCopySource(tripBlockId),
        );
    }

    onSelectCopySourceCalendar(calendarId: string): void {
        lastValueFrom(
            this.#timetableEditFormService.selectCopySourceCalendar(calendarId),
        );
    }

    onRouteFilterChange(values: FilterChipValue[]): void {
        this.#store.setSelectedRouteIds(values as string[]);
    }

    onToggleIsSaveTripsIndividually(ev: MatSlideToggleChange): void {
        this.#store.setIsSaveTripsIndividually(ev.checked);
    }

    onFormValueChange(trips: unknown[]): void {
        this.hasUserInput.set(true);
        this.#timetableEditFormService.saveDraft(trips);
    }

    onDraftRestored(): void {
        this.restoreTrips.set(null);
    }

    /** G9: sticky 下部バー「下書き保存」の明示クリック時のフィードバック（保存自体は自動保存と同経路） */
    onSaveDraftClick(): void {
        this.#notification.open('下書きを保存しました', 'OK');
    }

    async onReceiveClickSubmit(
        trips: CreateTripDto[] | ReplaceTripDto[],
    ): Promise<void> {
        const isCreateTripDto = (_: unknown): _ is CreateTripDto[] => {
            return (
                this.mode() === EAdminTimetableEditFormMode.ADD ||
                this.mode() === EAdminTimetableEditFormMode.COPY
            );
        };

        const isReplaceTripDto = (_: unknown): _ is ReplaceTripDto[] => {
            return this.mode() === EAdminTimetableEditFormMode.UPDATE;
        };

        const fn = (
            trips: CreateTripDto[] | ReplaceTripDto[],
        ): Observable<void> => {
            if (isCreateTripDto(trips)) {
                return this.#timetableEditFormService.createTripBlocks(trips);
            } else if (isReplaceTripDto(trips)) {
                return this.#timetableEditFormService.replaceTripBlock(trips);
            }
            return of(undefined);
        };

        this.#loading.open();

        const result = await tryCatchAsync(fn(trips), (e) => e as FetchError);

        this.#loading.close();

        if (result.isFailure()) {
            const e = result.error;
            this.#error.handleError(e);
            this.#notification.open(e.message, 'OK');
            return;
        }

        const message = () => {
            switch (this.mode()) {
                case EAdminTimetableEditFormMode.ADD:
                    return '列車を追加しました';
                case EAdminTimetableEditFormMode.COPY:
                    return '列車をコピーして追加しました';
                case EAdminTimetableEditFormMode.UPDATE:
                    return '列車を更新しました';
            }
        };

        this.#draftRestoreRef?.dismiss();
        this.#notification.open(message() ?? '', 'OK');
        this.#timetableEditFormService.clearDraft();
        this.hasUserInput.set(false);
        this.#timetableEditFormService.emitSubmittedEvent();
    }

    #draftRestoreRef: MatSnackBarRef<AdminTimetableEditFormDraftRestoreSnackBarComponent> | null =
        null;

    #proposeDraftRestoreIfAny(): void {
        const draft = this.#timetableEditFormService.getMatchingDraft();
        if (!draft || draft.trips.length === 0) return;

        // 自動では消さない（8 秒で消えると見逃して戻せなかった）。閉じるか復元するまで残す
        const ref = this.#snackBar.openFromComponent(
            AdminTimetableEditFormDraftRestoreSnackBarComponent,
        );
        this.#draftRestoreRef = ref;
        this.#destroyRef.onDestroy(() => ref.dismiss());

        ref.onAction().subscribe(() => {
            const trips = draft.trips as IAdminTimetableEditFormTripValue[];
            this.#timetableEditFormService.selectRoutesTraversedBy(
                trips.map((trip) =>
                    (trip.times ?? [])
                        .filter(
                            (time) =>
                                time.stopType !==
                                EAdminTimetableEditFormStopType.NOT_GOING_THROUGH,
                        )
                        .map((time) => time.stationId),
                ),
            );
            this.restoreTrips.set(trips);
        });
    }
}
