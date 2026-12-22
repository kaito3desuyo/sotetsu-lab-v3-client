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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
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
import { TripClassChipComponent } from 'src/app/shared/trip-class-chip/trip-class-chip.component';
import { parseTripDirectionParam } from 'src/app/shared/trip-direction-param.util';
import { parseUuid, readUrlParam } from 'src/app/shared/url-params/url-param';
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
    AdminTripsCalendarOption,
    buildAdminTripsCalendarOptions,
} from './utils/admin-trips-list.util';
import {
    addTripCommands,
    copyTripCommands,
    editTripCommands,
} from './utils/admin-trips-navigation.util';

const EMPTY_TIME = '—';
/** 列車番号の入力が止まってから URL に反映するまでの待ち（打鍵ごとに画面の取得が走らないように） */
const QUERY_URL_DEBOUNCE_MS = 300;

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
        NotFoundContentComponent,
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
    protected readonly tripNumberQuery = this.#store.tripNumberQuery;
    protected readonly trips = this.#store.trips;
    protected readonly filteredTrips = this.#store.filteredTrips;
    protected readonly isLoading = this.#store.isLoading;

    protected readonly notFound = signal(false);
    /** 取得に成功した（空の表示は、取り終えてから出す） */
    protected readonly loaded = signal(false);
    protected readonly loadError = signal(false);

    protected readonly directionOptions: readonly SegmentToggleOption[] = [
        { value: ETripDirection.INBOUND, label: '上り' },
        { value: ETripDirection.OUTBOUND, label: '下り' },
    ];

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
        const direction = tripDirectionLabel.get(
            this.tripDirection() as ETripDirection,
        );
        const query = this.tripNumberQuery().trim();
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
            option ? formatFilterPart(query === '' ? [] : [query]) : null,
        ]);
    });

    protected readonly filterActive = computed(
        () => this.tripNumberQuery().trim() !== '',
    );

    protected readonly countText = computed(() => {
        const direction =
            tripDirectionLabel.get(this.tripDirection() as ETripDirection) ??
            '';
        const total = this.trips().length;
        const shown = this.filteredTrips().length;
        return shown === total
            ? `${direction} ${total} 本`
            : `${direction} ${total} 本中 ${shown} 本`;
    });

    #fetchedKey: string | null = null;
    #queryTimer: ReturnType<typeof setTimeout> | null = null;

    constructor() {
        // 管理のページはサーバーで描かない（ブラウザで取る）
        if (isPlatformServer(inject(PLATFORM_ID))) return;
        inject(DestroyRef).onDestroy(() => this.#clearQueryTimer());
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

                // ダイヤが無ければ、欄の先頭（今日の定期ダイヤがあればそれ）に置き換える
                if (calendarParam.kind === 'missing') {
                    const first = this.#defaultCalendarId(options);
                    if (first === null) return;
                    this.#navigate(
                        first,
                        directionParam.kind === 'ok'
                            ? directionParam.value
                            : ETripDirection.INBOUND,
                        paramMap.get('trip_number') ?? '',
                        true,
                    );
                    return;
                }
                if (directionParam.kind === 'missing') {
                    this.#navigate(
                        calendarParam.value,
                        ETripDirection.INBOUND,
                        paramMap.get('trip_number') ?? '',
                        true,
                    );
                    return;
                }

                const key = `${calendarParam.value}/${directionParam.value}`;
                // ダイヤか向きが変わったら、待っている URL の更新は古い条件のものなので捨てる
                if (key !== this.#fetchedKey) this.#clearQueryTimer();
                // 入力の途中（URL への反映待ち）は、打ち込んだ文字を URL の古い値で戻さない
                this.#store.setCondition({
                    calendarId: calendarParam.value,
                    tripDirection: directionParam.value,
                    tripNumberQuery:
                        this.#queryTimer !== null
                            ? this.tripNumberQuery()
                            : (paramMap.get('trip_number') ?? ''),
                });
                // 絞り込みの文字だけが変わったときは取り直さない
                if (key === this.#fetchedKey) return;
                this.#fetchedKey = key;
                this.#store.setTrips([]);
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
            .fetch(calendarId, this.tripDirection(), forceReload)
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

    protected reload(): void {
        this.#fetch(true);
    }

    #navigate(
        calendarId: string,
        tripDirection: number,
        tripNumber: string,
        replaceUrl: boolean,
    ): void {
        this.#clearQueryTimer();
        notifyNavigationFailure(
            this.#router.navigate(
                [
                    '/admin/trips',
                    {
                        calendar_id: calendarId,
                        trip_direction: tripDirection,
                        ...(tripNumber !== ''
                            ? { trip_number: tripNumber }
                            : {}),
                    },
                ],
                { replaceUrl },
            ),
            this.#notification,
        );
    }

    protected onCalendarChange(calendarId: string): void {
        this.#navigate(
            calendarId,
            this.tripDirection(),
            this.tripNumberQuery(),
            false,
        );
    }

    protected onDirectionChange(value: string | number): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        this.#navigate(
            calendarId,
            Number(value),
            this.tripNumberQuery(),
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

    /** 操作帯の「解除」。列車番号の絞り込みを空にする */
    protected onClearFilter(): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        this.#store.setCondition({
            calendarId,
            tripDirection: this.tripDirection(),
            tripNumberQuery: '',
        });
        this.#navigate(calendarId, this.tripDirection(), '', true);
    }

    protected onQueryInput(event: Event): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        const text = (event.target as HTMLInputElement).value;
        // 画面は先に絞り、URL は履歴を積まずに置き換える
        this.#store.setCondition({
            calendarId,
            tripDirection: this.tripDirection(),
            tripNumberQuery: text,
        });
        // URL は入力が止まってから、履歴を積まずに置き換える
        this.#clearQueryTimer();
        this.#queryTimer = setTimeout(() => {
            this.#queryTimer = null;
            this.#navigate(calendarId, this.tripDirection(), text, true);
        }, QUERY_URL_DEBOUNCE_MS);
    }

    protected addTrip(): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        notifyNavigationFailure(
            this.#router.navigate(
                addTripCommands(calendarId, this.tripDirection()),
            ),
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

    /** "HH:mm:ss" の先頭 5 文字。日をまたぐ列車も、全線時刻表と同じくそのまま出す */
    protected formatTime(time: string | null): string {
        return time === null ? EMPTY_TIME : time.slice(0, 5);
    }

    protected edit(trip: TripSummaryDto): void {
        const calendarId = this.calendarId();
        if (!calendarId) return;
        const isSpecial = this.calendarOptions().some(
            (o) => o.calendarId === calendarId && o.isSpecial,
        );
        notifyNavigationFailure(
            this.#router.navigate(
                editTripCommands(trip, { calendarId, isSpecial }),
            ),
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
                data: { trip, candidates: this.trips() },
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
