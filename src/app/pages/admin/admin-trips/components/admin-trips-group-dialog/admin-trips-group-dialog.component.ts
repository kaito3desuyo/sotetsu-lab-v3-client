import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    OnInit,
    computed,
    inject,
    signal,
} from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Observable, lastValueFrom } from 'rxjs';
import { ErrorHandlerService } from 'src/app/core/services/error-handler.service';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { LoadingService } from 'src/app/shared/loading/loading.service';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';
import { TripClassChipComponent } from 'src/app/shared/trip-class-chip/trip-class-chip.component';
import { adminErrorMessage } from '../../../utils/admin-error-message.util';
import {
    EMPTY_ADMIN_TRIPS_FILTER,
    filterAdminTrips,
    operationNumbersOf,
} from '../../utils/admin-trips-filter.util';
import {
    GroupCandidate,
    findGroupCandidates,
} from '../../utils/admin-trips-group-candidates.util';

const EMPTY_TIME = '—';
/** 候補は描く本数を絞る（平日ダイヤは 900 本ほどある） */
const MAX_OPTIONS = 30;

export interface AdminTripsGroupDialogData {
    trip: TripSummaryDto;
    /** ページの一覧（同じダイヤ・向きの列車） */
    candidates: TripSummaryDto[];
    /** 運用 id → 運用番号（ページのストアの値）。無ければ運用の札は出さない */
    operationNumbers?: Record<string, string>;
}

/** 閉じるとき、グループを変えていれば changed が true */
export interface AdminTripsGroupDialogResult {
    changed: boolean;
}

/** 列車 1 本のグループ（同じ運行ブロックの列車）を見て、足す・外す窓 */
@Component({
    selector: 'app-admin-trips-group-dialog',
    templateUrl: './admin-trips-group-dialog.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatAutocompleteModule,
        MatButtonModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        NgTemplateOutlet,
        OperationNumberTagComponent,
        TripClassChipComponent,
    ],
})
export class AdminTripsGroupDialogComponent implements OnInit {
    protected readonly data =
        inject<AdminTripsGroupDialogData>(MAT_DIALOG_DATA);
    readonly #dialogRef =
        inject<
            MatDialogRef<
                AdminTripsGroupDialogComponent,
                AdminTripsGroupDialogResult
            >
        >(MatDialogRef);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #confirm = inject(ConfirmDialogService);
    readonly #loading = inject(LoadingService);
    readonly #notification = inject(NotificationService);
    readonly #error = inject(ErrorHandlerService);
    readonly #stations = inject(RouteStationListState);

    protected readonly loaded = signal(false);
    protected readonly loadError = signal(false);
    readonly #members = signal<TripSummaryDto[]>([]);
    /** この窓で足した列車。取り直しに失敗しても、候補に戻さない */
    readonly #added = signal<ReadonlySet<string>>(new Set());
    protected readonly query = signal('');
    protected readonly selectedTripId = signal<string | null>(null);
    /** 追加の候補の元。同じダイヤ・向きの、停車駅で絞っていない一覧。取れなければ null */
    readonly #connectSource = signal<TripSummaryDto[] | null>(null);
    #changed = false;

    protected readonly connect = computed<{
        before: GroupCandidate[];
        after: GroupCandidate[];
    } | null>(() => {
        const source = this.#connectSource();
        if (source === null) return null;
        const inGroup = new Set([
            ...this.#members().map((t) => t.tripId),
            ...this.#added(),
        ]);
        return findGroupCandidates(this.data.trip, source, inGroup);
    });

    protected readonly firstStationName = computed(() =>
        this.#stationName(this.data.trip.firstStationId),
    );
    protected readonly lastStationName = computed(() =>
        this.#stationName(this.data.trip.lastStationId),
    );

    /** 開いた列車を先頭に、あとは取れた順 */
    protected readonly members = computed(() => {
        const base = this.data.trip.tripId;
        const all = this.#members();
        return [
            ...all.filter((t) => t.tripId === base),
            ...all.filter((t) => t.tripId !== base),
        ];
    });

    protected readonly options = computed(() => {
        const inGroup = new Set([
            ...this.#members().map((t) => t.tripId),
            ...this.#added(),
        ]);
        const rest = this.data.candidates.filter((t) => !inGroup.has(t.tripId));
        return filterAdminTrips(
            rest,
            { ...EMPTY_ADMIN_TRIPS_FILTER, tripNumber: this.query() },
            new Map(),
        ).slice(0, MAX_OPTIONS);
    });

    readonly #stationNames = computed(
        () =>
            new Map(
                this.#stations
                    .stations()
                    .map((s) => [s.stationId, s.stationName] as const),
            ),
    );

    ngOnInit(): void {
        void this.#load(false);
        void this.#loadConnectSource(false);
    }

    #stationName(stationId: string | null): string {
        return stationId === null
            ? EMPTY_TIME
            : (this.#stationNames().get(stationId) ?? EMPTY_TIME);
    }

    /** 追加の候補の元を取る。失敗しても窓の他の操作は止めず、候補の欄だけ出さない */
    async #loadConnectSource(forceReload: boolean): Promise<void> {
        const { calendarId, tripDirection } = this.data.trip;
        if (calendarId === null) return;
        try {
            this.#connectSource.set(
                await lastValueFrom(
                    this.#tripBlockService.findTripSummaries({
                        calendarId,
                        tripDirection,
                        forceReload,
                    }),
                ),
            );
        } catch (error) {
            console.error(error);
        }
    }

    async #load(forceReload: boolean, notify = true): Promise<boolean> {
        try {
            const trips = await lastValueFrom(
                this.#tripBlockService.findTripSummariesByTripBlockId(
                    this.data.trip.tripBlockId,
                    { forceReload },
                ),
            );
            this.#members.set(trips);
            this.loaded.set(true);
            this.loadError.set(false);
            return true;
        } catch (error) {
            console.error(error);
            if (!this.loaded()) this.loadError.set(true);
            if (notify) {
                this.#notification.open(
                    'グループの列車を取得できませんでした',
                    'OK',
                );
            }
            return false;
        }
    }

    /** 駅名。駅が無ければ「—」 */
    protected stationName(stationId: string | null): string {
        return this.#stationName(stationId);
    }

    /** 時刻だけ（"HH:mm"）。駅が無ければ空 */
    protected stationTimeOnly(
        stationId: string | null,
        time: string | null,
    ): string {
        if (stationId === null) return '';
        return time === null ? EMPTY_TIME : time.slice(0, 5);
    }

    /** 行の運用番号。operationIds の順で、引けない id は飛ばす */
    protected operationsOf(trip: TripSummaryDto): string[] {
        return operationNumbersOf(
            trip,
            new Map(Object.entries(this.data.operationNumbers ?? {})),
        );
    }

    protected stationTime(
        stationId: string | null,
        time: string | null,
    ): string {
        if (stationId === null) return EMPTY_TIME;
        const name = this.#stationNames().get(stationId) ?? EMPTY_TIME;
        return `${name} ${time === null ? EMPTY_TIME : time.slice(0, 5)}`;
    }

    protected optionLabel = (tripId: string | null): string =>
        this.data.candidates.find((t) => t.tripId === tripId)?.tripNumber ?? '';

    protected onQueryInput(event: Event): void {
        this.query.set((event.target as HTMLInputElement).value);
        this.selectedTripId.set(null);
    }

    protected onSelected(tripId: string): void {
        this.selectedTripId.set(tripId);
    }

    protected close(): void {
        this.#dialogRef.close({ changed: this.#changed });
    }

    protected remove(target: TripSummaryDto): void {
        const base = this.data.trip;
        this.#confirm
            .open({
                width: '480px',
                data: {
                    title: 'グループから除外する',
                    html: `<p>${target.tripNumber}列車を${base.tripNumber}列車が所属するグループから除外しますか？</p>`,
                    cancelButtonText: 'キャンセル',
                    goButtonText: '除外する',
                    goButtonColor: 'warn',
                },
            })
            .afterClosed()
            .subscribe((done) => {
                if (!done) return;
                void this.#write(
                    () =>
                        this.#tripBlockService.deleteTripFromTripBlock(
                            base.tripBlockId,
                            {
                                tripId: target.tripId,
                                holdAsAnotherTripBlock: true,
                            },
                        ),
                    'グループから除外しました',
                ).then((ok) => {
                    if (!ok) return;
                    this.#added.update((set) => {
                        const next = new Set(set);
                        next.delete(target.tripId);
                        return next;
                    });
                });
            });
    }

    protected add(): void {
        const target = this.data.candidates.find(
            (t) => t.tripId === this.selectedTripId(),
        );
        if (!target) return;
        this.#confirmAdd(target, () => {
            this.query.set('');
            this.selectedTripId.set(null);
        });
    }

    /** 候補のボタン。「グループに追加」と同じ確認と書き込みを使う */
    protected connectTo(target: TripSummaryDto): void {
        this.#confirmAdd(target);
    }

    #confirmAdd(target: TripSummaryDto, onAdded?: () => void): void {
        const base = this.data.trip;
        this.#confirm
            .open({
                width: '480px',
                data: {
                    title: 'グループに追加する',
                    html: `<p>${target.tripNumber}列車を${base.tripNumber}列車が所属するグループに追加しますか？</p>`,
                    cancelButtonText: 'キャンセル',
                    goButtonText: '追加する',
                    goButtonColor: 'primary',
                },
            })
            .afterClosed()
            .subscribe((done) => {
                if (!done) return;
                void this.#write(
                    () =>
                        this.#tripBlockService.addTripToTripBlock(
                            base.tripBlockId,
                            { tripId: target.tripId },
                        ),
                    'グループに追加しました',
                ).then((ok) => {
                    if (!ok) return;
                    this.#added.update((set) =>
                        new Set(set).add(target.tripId),
                    );
                    onAdded?.();
                });
            });
    }

    /** 書き込んで、窓の一覧を取り直す。書き込みが失敗したら、通知して一覧はそのまま */
    async #write(
        run: () => Observable<unknown>,
        successMessage: string,
    ): Promise<boolean> {
        this.#loading.open();
        try {
            await lastValueFrom(run());
        } catch (error) {
            this.#loading.close();
            this.#error.handleError(error as Error);
            this.#notification.open(
                adminErrorMessage(error, {
                    fallback: 'グループを変更できませんでした',
                    forbidden: 'グループを変更する権限がありません',
                }),
                'OK',
            );
            return false;
        }
        this.#changed = true;
        // 取り直しの失敗の通知と成功の通知を別々に出すと、あとの 1 枚しか残らない。1 本にまとめる
        const [reloaded] = await Promise.all([
            this.#load(true, false),
            this.#loadConnectSource(true),
        ]);
        this.#loading.close();
        this.#notification.open(
            reloaded
                ? successMessage
                : `${successMessage}。一覧を取得できませんでした`,
            'OK',
        );
        return true;
    }
}
