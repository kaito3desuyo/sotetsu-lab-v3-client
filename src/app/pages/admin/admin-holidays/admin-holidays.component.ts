import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    inject,
    Injector,
    PLATFORM_ID,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { Observable } from 'rxjs';
import { filter, switchMap } from 'rxjs/operators';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { NotificationService } from 'src/app/core/services/notification.service';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { HolidayDto } from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import {
    formatSlashDate,
    splitMonthDayWeek,
} from '../utils/format-date-key.util';
import { AdminHolidaysAddComponent } from './components/admin-holidays-add/admin-holidays-add.component';
import {
    AdminHolidaysService,
    HolidayWriteResult,
} from './services/admin-holidays.service';
import { AdminHolidaysStore } from './stores/admin-holidays.store';
import { holidayStatusMessage } from './utils/holiday-status-message.util';
import { holidayWriteNotice } from './utils/holiday-write-notice.util';
import { planHolidayAlign } from './utils/plan-holiday-writes.util';

const PAST_DATE_NOTICE =
    '過去の日付が含まれています。過去の運用情報の表示が変わります。';

/** 祝日の管理（管理者向け）。平日ダイヤと土休日ダイヤの祝日を日ごとに突き合わせて並べる */
@Component({
    selector: 'app-admin-holidays',
    templateUrl: './admin-holidays.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatIconModule,
        MatMenuModule,
        MatProgressBarModule,
        EmptyStateComponent,
    ],
})
export class AdminHolidaysComponent {
    readonly #store = inject(AdminHolidaysStore);
    readonly #service = inject(AdminHolidaysService);
    readonly #notification = inject(NotificationService);
    readonly #dialog = inject(MatDialog);
    readonly #confirm = inject(ConfirmDialogService);
    readonly #injector = inject(Injector);

    protected readonly year = this.#store.year;
    protected readonly holidays = this.#store.holidays;
    protected readonly loaded = this.#store.loaded;
    protected readonly loadError = this.#store.loadError;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;

    protected readonly splitDate = splitMonthDayWeek;
    protected readonly statusMessage = holidayStatusMessage;

    constructor() {
        if (!isPlatformServer(inject(PLATFORM_ID))) {
            this.#store.resetView();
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

    /** 年を移る。見出しの年は、取得に成功してから変わる */
    protected moveYear(diff: -1 | 1): void {
        if (this.isLoading()) return;
        this.#service.fetch(this.#store.year() + diff).subscribe((result) => {
            if (result === 'failed') {
                this.#notification.open('データを読み込めませんでした', 'OK');
            }
        });
    }

    /** 土は青、日は赤、ほかは muted */
    protected weekdayClass(dayOfWeek: number): string {
        if (dayOfWeek === 6) return 'tw-text-saturday';
        if (dayOfWeek === 0) return 'tw-text-sunday';
        return 'tw-text-muted';
    }

    /** 「そろえる」は、片側だけの日で、足す先のダイヤがあるときだけ */
    protected canAlign(holiday: HolidayDto): boolean {
        return planHolidayAlign(holiday) !== null;
    }

    protected openAdd(): void {
        this.#dialog.open<AdminHolidaysAddComponent, void, boolean>(
            AdminHolidaysAddComponent,
            {
                width: '480px',
                maxWidth: '100vw',
                autoFocus: 'dialog',
                injector: this.#injector,
            },
        );
    }

    protected remove(holiday: HolidayDto): void {
        this.#confirmAndRun(
            holiday,
            {
                title: '祝日の削除',
                line: `${formatSlashDate(holiday.date)} の祝日を削除します。`,
                goButtonText: '削除',
                goButtonColor: 'warn',
            },
            () => this.#service.removeHoliday(holiday),
            { success: '祝日を削除しました', fallback: '削除できませんでした' },
        );
    }

    protected align(holiday: HolidayDto): void {
        this.#confirmAndRun(
            holiday,
            {
                title: '祝日をそろえる',
                line: `${formatSlashDate(holiday.date)} の祝日を、登録のない側のダイヤにも登録します。`,
                goButtonText: 'そろえる',
            },
            () => this.#service.alignHoliday(holiday),
            {
                success: '祝日をそろえました',
                fallback: 'そろえられませんでした',
            },
        );
    }

    /** 確認を出してから書く。過ぎた日なら、確認に過去の日付の注意を添える */
    #confirmAndRun(
        holiday: HolidayDto,
        dialog: {
            title: string;
            line: string;
            goButtonText: string;
            goButtonColor?: string;
        },
        run: () => Observable<HolidayWriteResult>,
        messages: { success: string; fallback: string },
    ): void {
        if (this.saving()) return;
        const past = holiday.date < railwayDateKey();
        this.#confirm
            .open({
                data: {
                    title: dialog.title,
                    html: `<p>${dialog.line}</p>${past ? `<p>${PAST_DATE_NOTICE}</p>` : ''}`,
                    cancelButtonText: 'キャンセル',
                    goButtonText: dialog.goButtonText,
                    goButtonColor: dialog.goButtonColor,
                },
            })
            .afterClosed()
            .pipe(
                filter(Boolean),
                switchMap(() => run()),
            )
            .subscribe({
                next: (result) =>
                    this.#notification.open(
                        holidayWriteNotice(result, messages),
                        'OK',
                    ),
                error: (error: unknown) => {
                    console.error(error);
                    this.#notification.open(messages.fallback, 'OK');
                },
            });
    }
}
