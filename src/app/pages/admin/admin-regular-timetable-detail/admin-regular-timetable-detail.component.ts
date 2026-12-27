import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    Injector,
    PLATFORM_ID,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatDialog } from '@angular/material/dialog';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { switchMap } from 'rxjs/operators';
import { NotificationService } from 'src/app/core/services/notification.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { adminErrorMessage } from '../utils/admin-error-message.util';
import { formatSlashDate } from '../utils/format-date-key.util';
import { AdminRegularTimetableDetailAddComponent } from './components/admin-regular-timetable-detail-add/admin-regular-timetable-detail-add.component';
import { AdminRegularTimetableDetailService } from './services/admin-regular-timetable-detail.service';
import { AdminRegularTimetableDetailStore } from './stores/admin-regular-timetable-detail.store';
import { groupOperations } from './utils/group-operations.util';
import { diffOperationNumbers } from './utils/previous-calendar-diff.util';

/** 定期ダイヤ 1 つの運用の管理（編集者・管理者向け）。前のダイヤとの違いを出す */
@Component({
    selector: 'app-admin-regular-timetable-detail',
    templateUrl: './admin-regular-timetable-detail.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatCheckboxModule,
        MatProgressBarModule,
        RouterLink,
        EmptyStateComponent,
        NotFoundContentComponent,
        OperationNumberTagComponent,
    ],
})
export class AdminRegularTimetableDetailComponent {
    readonly #store = inject(AdminRegularTimetableDetailStore);
    readonly #service = inject(AdminRegularTimetableDetailService);
    readonly #notification = inject(NotificationService);
    readonly #route = inject(ActivatedRoute);
    readonly #dialog = inject(MatDialog);
    readonly #confirm = inject(ConfirmDialogService);
    readonly #injector = inject(Injector);

    protected readonly calendar = this.#store.calendar;
    protected readonly previous = this.#store.previous;
    protected readonly operations = this.#store.operations;
    protected readonly selectedIds = this.#store.selectedIds;
    protected readonly notFound = this.#store.notFound;
    protected readonly loaded = this.#store.loaded;
    protected readonly loadError = this.#store.loadError;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;
    protected readonly writeLocked = this.#store.writeLocked;
    protected readonly formatSlashDate = formatSlashDate;

    protected readonly allSelected = computed(
        () =>
            this.operations().length > 0 &&
            this.selectedIds().length === this.operations().length,
    );

    protected readonly groups = computed(() =>
        groupOperations(this.operations()),
    );

    protected readonly diff = computed(() =>
        this.previous()
            ? diffOperationNumbers(
                  this.operations().map((o) => o.operationNumber),
                  this.#store.previousNumbers(),
              )
            : null,
    );

    protected readonly period = computed(() => {
        const c = this.calendar();
        if (!c) return '';
        const start = formatSlashDate(c.startDate);
        return c.endDate
            ? `${start}〜${formatSlashDate(c.endDate)}`
            : `${start}〜`;
    });

    #calendarId = '';

    constructor() {
        if (isPlatformServer(inject(PLATFORM_ID))) return;
        this.#route.paramMap
            .pipe(
                switchMap((params) => {
                    this.#calendarId = params.get('calendarId') ?? '';
                    return this.#service.fetch(this.#calendarId);
                }),
                takeUntilDestroyed(inject(DestroyRef)),
            )
            .subscribe((result) => {
                if (result === 'failed') {
                    this.#notification.open(
                        'データを読み込めませんでした',
                        'OK',
                    );
                }
            });
    }

    protected reload(): void {
        this.#service.fetch(this.#calendarId).subscribe((result) => {
            if (result === 'failed') {
                this.#notification.open('データを読み込めませんでした', 'OK');
            }
        });
    }

    protected toggle(id: string): void {
        this.#store.toggle(id);
    }

    protected selectAll(on: boolean): void {
        this.#store.selectAll(on);
    }

    protected openAdd(): void {
        if (this.writeLocked()) return;
        this.#dialog.open<
            AdminRegularTimetableDetailAddComponent,
            void,
            boolean
        >(AdminRegularTimetableDetailAddComponent, {
            width: '480px',
            maxWidth: '100vw',
            autoFocus: 'dialog',
            injector: this.#injector,
        });
    }

    protected removeSelected(): void {
        const ids = this.selectedIds();
        if (this.writeLocked() || ids.length === 0) return;
        this.#confirm
            .open({
                data: {
                    title: '運用の削除',
                    html: `<p>選択した ${ids.length} 件の運用を削除します。</p>`,
                    cancelButtonText: 'キャンセル',
                    goButtonText: '削除',
                    goButtonColor: 'warn',
                },
            })
            .afterClosed()
            .subscribe((ok) => {
                if (!ok) return;
                this.#service.removeOperations(ids).subscribe({
                    next: () =>
                        this.#notification.open(
                            `運用を ${ids.length} 件削除しました`,
                            'OK',
                        ),
                    error: (error: unknown) => {
                        console.error(error);
                        this.#notification.open(
                            adminErrorMessage(error, {
                                fallback: '削除できませんでした',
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
