import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    inject,
    PLATFORM_ID,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { NotificationService } from 'src/app/core/services/notification.service';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { formatMonthDayWeek } from '../utils/format-date-key.util';
import { AdminHolidaysService } from './services/admin-holidays.service';
import { AdminHolidaysStore } from './stores/admin-holidays.store';
import { holidayStatusMessage } from './utils/holiday-status-message.util';

/** 祝日の管理（管理者向け）。平日ダイヤと土休日ダイヤの祝日を日ごとに突き合わせて並べる */
@Component({
    selector: 'app-admin-holidays',
    templateUrl: './admin-holidays.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatIconModule,
        MatProgressBarModule,
        EmptyStateComponent,
    ],
})
export class AdminHolidaysComponent {
    readonly #store = inject(AdminHolidaysStore);
    readonly #service = inject(AdminHolidaysService);
    readonly #notification = inject(NotificationService);

    protected readonly year = this.#store.year;
    protected readonly holidays = this.#store.holidays;
    protected readonly loaded = this.#store.loaded;
    protected readonly loadError = this.#store.loadError;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;

    protected readonly formatMonthDayWeek = formatMonthDayWeek;
    protected readonly statusMessage = holidayStatusMessage;

    constructor() {
        if (!isPlatformServer(inject(PLATFORM_ID))) {
            this.reload();
        }
    }

    protected reload(): void {
        this.#service.fetch().subscribe((result) => {
            if (result === 'failed') {
                this.#notification.open('データの取得に失敗しました', 'OK');
            }
        });
    }

    protected moveYear(diff: -1 | 1): void {
        this.#store.setYear(this.#store.year() + diff);
        this.reload();
    }
}
