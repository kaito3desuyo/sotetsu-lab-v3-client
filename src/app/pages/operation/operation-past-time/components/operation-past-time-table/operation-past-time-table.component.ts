import { operationTimetableLink } from 'src/app/core/utils/operation-timetable-link';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
} from '@angular/core';
import { Router } from '@angular/router';
import { format, parseISO, subDays } from 'date-fns';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { FindByIdPipe } from 'src/app/core/pipes/find-by-id.pipe';
import { NotificationService } from 'src/app/core/services/notification.service';
import { tryCatchAsync } from 'src/app/core/utils/error-handling';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { UserState } from 'src/app/global-states/user.state';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { SkeletonBarComponent } from 'src/app/shared/skeleton/skeleton-bar.component';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';
import { OperationNumberTagContextMenu } from 'src/app/shared/operation-number-tag/operation-number-tag-context-menu.type';
import { OperationSightingInvalidationDialogService } from 'src/app/shared/operation-sighting-invalidation-dialog/operation-sighting-invalidation-dialog.service';
import { OperationSightingRestorationDialogService } from 'src/app/shared/operation-sighting-restoration-dialog/operation-sighting-restoration-dialog.service';
import { OperationPastTimeService } from '../../services/operation-past-time.service';
import { OperationPastTimeStore } from '../../stores/operation-past-time.store';
import { matchesAgencyFilter } from '../../utils/operation-past-time-filter.util';
import { collapseRepeatedSightings } from '../../utils/collapse-repeated-sightings.util';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import { FormationNumberLinkComponent } from 'src/app/shared/formation-number-link/formation-number-link.component';

const INVALIDATED_BORDER_COLOR = 'var(--color-danger)';

@Component({
    selector: 'app-operation-past-time-table',
    templateUrl: './operation-past-time-table.component.html',
    styleUrl: './operation-past-time-table.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        FormationNumberLinkComponent,
        OperationNumberTagComponent,
        DateFnsPipe,
        FindByIdPipe,
        EmptyStateComponent,
        SkeletonBarComponent,
    ],
})
export class OperationPastTimeTableComponent {
    /** 運用番号のチップから、その日の運用別時刻表へ */
    protected readonly operationTimetableLink = operationTimetableLink;
    readonly #store = inject(OperationPastTimeStore);
    readonly #router = inject(Router);
    readonly #userState = inject(UserState);
    readonly #operationPastTimeService = inject(OperationPastTimeService);
    readonly #operationSightingService = inject(OperationSightingService);
    readonly #notificationService = inject(NotificationService);
    readonly #operationSightingInvalidationDialogService = inject(
        OperationSightingInvalidationDialogService,
    );
    readonly #operationSightingRestorationDialogService = inject(
        OperationSightingRestorationDialogService,
    );

    readonly invalidatedBorderColor = INVALIDATED_BORDER_COLOR;

    readonly userRole = this.#userState.role;
    readonly referenceDate = this.#store.referenceDate;
    readonly days = this.#store.days;
    readonly calendars = this.#store.calendars;
    readonly operations = this.#store.operations;
    readonly formations = this.#store.formations;
    readonly selectedAgencyIds = this.#store.selectedAgencyIds;
    // state の operationSightings（取得した一覧）ではなく、編成と運行日で分けた派生を読む
    readonly operationSightings = this.#store.operationSightingsGroupedByDate;
    /** 表のマスに出す目撃。続けて同じ運用の写しは 1 件にまとめる */
    readonly cellSightings = computed(() => {
        const numbers = new Map(
            this.operations().map((o) => [o.operationId, o.operationNumber]),
        );
        const numberOf = (s: OperationSightingDetailsDto) =>
            numbers.get(s.operationId) ?? s.operationId;
        return Object.fromEntries(
            Object.entries(this.operationSightings()).map(
                ([formationId, byDate]) => [
                    formationId,
                    Object.fromEntries(
                        Object.entries(byDate).map(([date, sightings]) => [
                            date,
                            collapseRepeatedSightings(sightings, numberOf),
                        ]),
                    ),
                ],
            ),
        );
    });
    readonly hasFetchedPastTime = this.#store.hasFetchedPastTime;
    /** 骨組みの行の数（画面 1 枚分を埋める数。あふれた分は箱が隠す） */
    readonly skeletonRows = Array.from({ length: 24 }, (_, i) => i);
    /** 骨組みの日付の列の数（7 日分） */
    readonly skeletonDays = Array.from({ length: 7 }, (_, i) => i);

    readonly tableDisplayed = computed(() => {
        const referenceDate = this.referenceDate();
        const days = this.days();
        return !!referenceDate && !!days;
    });
    readonly contextMenuDisabled = computed(() => {
        const role = this.userRole();
        return role !== 'manager' && role !== 'editor';
    });
    /** 投稿者のページへの入口は editor・manager にだけ出す（reporter・viewer・ゲストには項目ごと出さない） */
    readonly canModerate = this.#userState.canModerate;
    readonly visibleFormations = computed(() => {
        const selectedAgencyIds = this.selectedAgencyIds();
        return this.formations().filter((formation: FormationDetailsDto) =>
            matchesAgencyFilter(formation.agencyId, selectedAgencyIds),
        );
    });
    /**
     * G12: 検索条件（基準日+日数）は揃っているが、絞り込み等の結果 0 件になっているか。
     * 表示フィルタ（会社チップ）が全編成を除外した場合と、そもそも対象期間に
     * 編成データが無い場合の両方をカバーする。
     */
    readonly hasResults = computed(
        () =>
            this.calendars().length > 0 && this.visibleFormations().length > 0,
    );

    generateOnClickInvalidateCallback(
        sighting: OperationSightingDetailsDto,
    ): () => void {
        return () => {
            const dialogRef =
                this.#operationSightingInvalidationDialogService.open({
                    operationSightingId: sighting.operationSightingId,
                });

            dialogRef.afterClosed().subscribe(async (result) => {
                if (result) {
                    await tryCatchAsync(
                        this.#operationPastTimeService.fetchOperationSightingsV3(),
                    );
                }
            });
        };
    }

    generateOnClickRestoreCallback(
        sighting: OperationSightingDetailsDto,
    ): () => void {
        return () => {
            const dialogRef =
                this.#operationSightingRestorationDialogService.open({
                    operationSightingId: sighting.operationSightingId,
                });

            dialogRef.afterClosed().subscribe(async (result) => {
                if (result) {
                    await tryCatchAsync(
                        this.#operationPastTimeService.fetchOperationSightingsV3(),
                    );
                }
            });
        };
    }

    /** 無効化・復元の後ろに「この投稿者を見る」を足す。権限が無ければ足さない。 */
    withAuthorMenu(
        menus: OperationNumberTagContextMenu[],
        sighting: OperationSightingDetailsDto,
    ): OperationNumberTagContextMenu[] {
        if (!this.canModerate()) return menus;
        return menus.concat({
            icon: 'person_search',
            text: 'この投稿者を見る',
            disabled: !!sighting.sightedAsOperation,
            onClick: () => this.#viewAuthor(sighting),
        });
    }

    #viewAuthor(sighting: OperationSightingDetailsDto): void {
        this.#operationSightingService
            .findAuthor(sighting.operationSightingId)
            .subscribe({
                next: ({ userId }) => {
                    if (userId) {
                        this.#router.navigate([
                            '/admin/moderation/users',
                            userId,
                        ]);
                    } else {
                        this.#notificationService.open(
                            'ゲストの投稿です',
                            'OK',
                        );
                    }
                },
                error: () =>
                    this.#notificationService.open(
                        '投稿者を取得できませんでした',
                        'OK',
                    ),
            });
    }

    /** G12: 0件空状態の次アクション。会社チップの絞り込み（表示フィルタ）を解除する。 */
    onResetAgencyFilter(): void {
        this.#store.setSelectedAgencyIds([]);
    }

    /**
     * G12: 検索前空状態の次アクション。直近 7 日間（6 日前〜本日）を検索する。
     *
     * 日付は基準日から先へ並ぶので、本日を基準日にすると本日以外の 6 日が未来で
     * 空になっていた（ユーザー指摘 2026-09-24）。基準日を 6 日前にする。
     * 「本日」は運行日で数える。目撃の日付と同じく 4 時までは前日とみなす
     * （0〜4 時に押すと、まだ何も無い暦の翌日が最後の列になっていた）。
     */
    onDefaultSearch(): void {
        const operatingDay = parseISO(railwayDateKey());
        const referenceDate = format(subDays(operatingDay, 6), 'yyyy-MM-dd');
        this.#router.navigate([
            'operation',
            'past-time',
            { reference_date: referenceDate, days: 7 },
        ]);
    }
}
