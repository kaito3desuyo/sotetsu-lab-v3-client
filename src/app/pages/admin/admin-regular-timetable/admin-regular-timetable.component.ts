import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    PLATFORM_ID,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { RouterLink } from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { UserState } from 'src/app/global-states/user.state';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { formatSlashDate } from '../utils/format-date-key.util';
import { AdminRegularTimetableService } from './services/admin-regular-timetable.service';
import { AdminRegularTimetableStore } from './stores/admin-regular-timetable.store';
import { groupRevisions } from './utils/group-revisions.util';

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

    protected readonly isManager = inject(UserState).isManager;
    protected readonly loaded = this.#store.loaded;
    protected readonly loadError = this.#store.loadError;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;
    protected readonly groups = computed(() =>
        groupRevisions(this.#store.rows(), railwayDateKey()),
    );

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

    protected formatSlashDate = formatSlashDate;

    protected period(row: RegularTimetableDto): string {
        const start = formatSlashDate(row.startDate);
        return row.endDate
            ? `${start}〜${formatSlashDate(row.endDate)}`
            : `${start}〜`;
    }
}
