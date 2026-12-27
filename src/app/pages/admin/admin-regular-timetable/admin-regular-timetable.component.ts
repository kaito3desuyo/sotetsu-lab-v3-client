import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    Injector,
    PLATFORM_ID,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { UserState } from 'src/app/global-states/user.state';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { adminErrorMessage } from '../utils/admin-error-message.util';
import { formatSlashDate } from '../utils/format-date-key.util';
import {
    AdminRegularTimetableRevisionFormComponent,
    AdminRegularTimetableRevisionFormData,
} from './components/admin-regular-timetable-revision-form/admin-regular-timetable-revision-form.component';
import { AdminRegularTimetableService } from './services/admin-regular-timetable.service';
import { AdminRegularTimetableStore } from './stores/admin-regular-timetable.store';
import {
    groupRevisions,
    RevisionGroup,
    RevisionStatus,
} from './utils/group-revisions.util';
import { buildWeekdayStrip } from './utils/weekday-strip.util';

const DIALOG_CONFIG = {
    width: '480px',
    maxWidth: '100vw',
    autoFocus: 'dialog',
} as const;

const STATUS_LABEL: Record<RevisionStatus, string> = {
    planned: '予定',
    running: '運転中',
    ended: '終了',
};

const STATUS_CLASS: Record<RevisionStatus, string> = {
    planned: 'tw-border-structure tw-text-structure',
    running: 'tw-border-accent-deep tw-text-accent-deep',
    ended: 'tw-border-muted tw-text-muted',
};

/** 定期ダイヤの管理（編集者・管理者向け）。改正ごとに並べた一覧 */
@Component({
    selector: 'app-admin-regular-timetable',
    templateUrl: './admin-regular-timetable.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatIconModule,
        MatMenuModule,
        MatProgressBarModule,
        RouterLink,
        EmptyStateComponent,
    ],
})
export class AdminRegularTimetableComponent {
    readonly #store = inject(AdminRegularTimetableStore);
    readonly #service = inject(AdminRegularTimetableService);
    readonly #notification = inject(NotificationService);
    readonly #dialog = inject(MatDialog);
    readonly #confirm = inject(ConfirmDialogService);
    readonly #injector = inject(Injector);

    protected readonly isManager = inject(UserState).isManager;
    protected readonly loaded = this.#store.loaded;
    protected readonly loadError = this.#store.loadError;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;
    protected readonly groups = computed(() =>
        groupRevisions(this.#store.rows(), railwayDateKey()),
    );
    /** いちばん新しい改正にすでに終わりの日があれば、次の改正は作れない */
    protected readonly canCreate = computed(
        () => this.groups()[0]?.isLatest === true,
    );

    constructor() {
        if (!isPlatformServer(inject(PLATFORM_ID))) {
            this.reload();
        }
    }

    protected reload(): void {
        this.#service.fetch().subscribe((result) => {
            if (result === 'failed') {
                this.#notification.open('データを読み込めませんでした', 'OK');
            }
        });
    }

    protected formatSlashDate = formatSlashDate;

    protected readonly strip = buildWeekdayStrip;

    protected statusLabel(status: RevisionStatus): string {
        return STATUS_LABEL[status];
    }

    protected statusClass(status: RevisionStatus): string {
        return STATUS_CLASS[status];
    }

    protected cellClass(on: boolean): string {
        return on
            ? 'tw-bg-structure tw-text-paper tw-border-structure'
            : 'tw-border-rule tw-bg-white tw-text-muted tw-opacity-50';
    }

    protected period(row: RegularTimetableDto): string {
        const start = formatSlashDate(row.startDate);
        return row.endDate
            ? `${start}〜${formatSlashDate(row.endDate)}`
            : `${start}〜`;
    }

    #open(data: AdminRegularTimetableRevisionFormData): void {
        this.#dialog.open<
            AdminRegularTimetableRevisionFormComponent,
            AdminRegularTimetableRevisionFormData,
            boolean
        >(AdminRegularTimetableRevisionFormComponent, {
            ...DIALOG_CONFIG,
            data,
            injector: this.#injector,
        });
    }

    protected openCreate(): void {
        const previous = this.groups()[0];
        if (!previous || !previous.isLatest) return;
        this.#open({ mode: 'create', previous });
    }

    protected openMove(target: RevisionGroup): void {
        const previous = this.groups().find(
            (g) => g.startDate < target.startDate,
        );
        this.#open({ mode: 'move', target, previous: previous ?? null });
    }

    protected cancel(target: RevisionGroup): void {
        if (this.saving() || !target.canCancel) return;
        this.#confirm
            .open({
                data: {
                    title: '改正の取り消し',
                    html: `<p>${formatSlashDate(target.startDate)} 改正を取り消します。平日ダイヤと土休日ダイヤ、その運用と祝日を削除し、前のダイヤの終わりの日を空にします。</p>`,
                    cancelButtonText: 'キャンセル',
                    goButtonText: '取り消す',
                    goButtonColor: 'warn',
                },
            })
            .afterClosed()
            .subscribe((ok) => {
                if (!ok) return;
                this.#service.cancelRevision(target.startDate).subscribe({
                    next: () =>
                        this.#notification.open('改正を取り消しました', 'OK'),
                    error: (error: unknown) => {
                        console.error(error);
                        this.#notification.open(
                            adminErrorMessage(error, {
                                fallback: '取り消せませんでした',
                                forbidden:
                                    '定期ダイヤを編集する権限がありません',
                            }),
                            'OK',
                        );
                    },
                });
            });
    }
}
