import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { Observable, Subject, of } from 'rxjs';
import {
    catchError,
    debounceTime,
    filter,
    switchMap,
    tap,
} from 'rxjs/operators';
import { NotificationService } from 'src/app/core/services/notification.service';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import {
    formatSlashDate,
    formatSlashDateWeek,
} from '../../../utils/format-date-key.util';
import {
    AdminHolidaysService,
    HolidayAdditionPreview,
} from '../../services/admin-holidays.service';
import { holidayWriteNotice } from '../../utils/holiday-write-notice.util';
import {
    ParsedHolidayLines,
    parseHolidayLines,
} from '../../utils/parse-holiday-lines.util';

interface PreviewLine {
    date: string;
    memo: string | null;
    startDate: string;
}

/** 祝日を貼り付けてまとめて足すダイアログ */
@Component({
    selector: 'app-admin-holidays-add',
    templateUrl: './admin-holidays-add.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatDialogModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
    ],
})
export class AdminHolidaysAddComponent {
    readonly #dialogRef =
        inject<MatDialogRef<AdminHolidaysAddComponent, boolean>>(MatDialogRef);
    readonly #service = inject(AdminHolidaysService);
    readonly #notification = inject(NotificationService);
    readonly #confirm = inject(ConfirmDialogService);
    readonly #inputs$ = new Subject<ParsedHolidayLines>();

    protected readonly formatSlashDate = formatSlashDate;
    protected readonly formatSlashDateWeek = formatSlashDateWeek;
    protected readonly parsed = signal<ParsedHolidayLines>(
        parseHolidayLines(''),
    );
    protected readonly preview = signal<
        HolidayAdditionPreview | 'range-too-wide' | null
    >(null);
    protected readonly previewFailed = signal(false);
    protected readonly saving = signal(false);

    /** 追加する日を日付順に。1 行ずつ、入る組の改正日を添えて出す */
    protected readonly lines = computed<PreviewLine[]>(() => {
        const p = this.preview();
        if (!p || p === 'range-too-wide') return [];
        const byDate = new Map<string, PreviewLine>();
        for (const batch of p.batches) {
            for (const d of [...batch.holidayDates, ...batch.weekdayDates]) {
                if (byDate.has(d.date)) continue;
                byDate.set(d.date, {
                    date: d.date,
                    memo: d.memo,
                    startDate: batch.pair.holiday.startDate,
                });
            }
        }
        return [...byDate.values()].sort((a, b) =>
            a.date.localeCompare(b.date),
        );
    });
    protected readonly detail = computed(() => {
        const p = this.preview();
        return p && p !== 'range-too-wide' ? p : null;
    });
    protected readonly canSubmit = computed(
        () =>
            this.detail() !== null &&
            this.parsed().invalidLines.length === 0 &&
            this.lines().length > 0 &&
            !this.detail()?.overLimit &&
            !this.saving(),
    );

    constructor() {
        this.#inputs$
            .pipe(
                debounceTime(300),
                switchMap((p) =>
                    this.#service.previewAdditions(p.entries).pipe(
                        catchError((error: unknown) => {
                            console.error(error);
                            this.previewFailed.set(true);
                            return of(null);
                        }),
                    ),
                ),
                takeUntilDestroyed(),
            )
            .subscribe((result) => this.preview.set(result));
    }

    protected onInput(event: Event): void {
        const parsed = parseHolidayLines(
            (event.target as HTMLTextAreaElement).value,
        );
        this.parsed.set(parsed);
        this.preview.set(null);
        this.previewFailed.set(false);
        this.#inputs$.next(parsed);
    }

    protected submit(): void {
        const plan = this.detail();
        if (!plan || !this.canSubmit()) return;
        const today = railwayDateKey();
        const confirmed$: Observable<boolean | undefined> = this.lines().some(
            (l) => l.date < today,
        )
            ? this.#confirm
                  .open({
                      data: {
                          title: '祝日の追加',
                          html: '<p>過去の日付が含まれています。過去の運用情報の表示が変わります。</p>',
                          cancelButtonText: 'キャンセル',
                          goButtonText: '追加',
                      },
                  })
                  .afterClosed()
            : of(true);
        confirmed$
            .pipe(
                filter(Boolean),
                tap(() => this.saving.set(true)),
                switchMap(() => this.#service.addHolidays(plan)),
            )
            .subscribe({
                next: (result) => {
                    this.#notification.open(
                        holidayWriteNotice(result, {
                            success: `祝日を ${result.ok ? result.count : 0} 日追加しました`,
                            fallback: '追加できませんでした',
                        }),
                        'OK',
                    );
                    if (result.ok || result.partial) {
                        this.#dialogRef.close(result.ok);
                    } else {
                        this.saving.set(false);
                    }
                },
                error: (error: unknown) => {
                    console.error(error);
                    this.saving.set(false);
                    this.#notification.open('追加できませんでした', 'OK');
                },
            });
    }
}
