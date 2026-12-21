import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    PLATFORM_ID,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute } from '@angular/router';
import { switchMap } from 'rxjs/operators';
import { NotificationService } from 'src/app/core/services/notification.service';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { NotFoundContentComponent } from 'src/app/shared/not-found-content/not-found-content.component';
import { formatSlashDate } from '../utils/format-date-key.util';
import { AdminRegularTimetableDetailService } from './services/admin-regular-timetable-detail.service';
import { AdminRegularTimetableDetailStore } from './stores/admin-regular-timetable-detail.store';
import { diffOperationNumbers } from './utils/previous-calendar-diff.util';

/** 定期ダイヤ 1 つの運用の管理（編集者・管理者向け）。前のダイヤとの違いを出す */
@Component({
    selector: 'app-admin-regular-timetable-detail',
    templateUrl: './admin-regular-timetable-detail.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatCheckboxModule,
        MatProgressBarModule,
        EmptyStateComponent,
        NotFoundContentComponent,
    ],
})
export class AdminRegularTimetableDetailComponent {
    readonly #store = inject(AdminRegularTimetableDetailStore);
    readonly #service = inject(AdminRegularTimetableDetailService);
    readonly #notification = inject(NotificationService);
    readonly #route = inject(ActivatedRoute);

    protected readonly calendar = this.#store.calendar;
    protected readonly previous = this.#store.previous;
    protected readonly operations = this.#store.operations;
    protected readonly selectedIds = this.#store.selectedIds;
    protected readonly notFound = this.#store.notFound;
    protected readonly loaded = this.#store.loaded;
    protected readonly loadError = this.#store.loadError;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;
    protected readonly formatSlashDate = formatSlashDate;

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
                    this.#notification.open('データの取得に失敗しました', 'OK');
                }
            });
    }

    protected reload(): void {
        this.#service.fetch(this.#calendarId).subscribe((result) => {
            if (result === 'failed') {
                this.#notification.open('データの取得に失敗しました', 'OK');
            }
        });
    }

    protected toggle(id: string): void {
        this.#store.toggle(id);
    }
}
