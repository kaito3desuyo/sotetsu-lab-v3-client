import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    inject,
    Injector,
    PLATFORM_ID,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Router } from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { UserState } from 'src/app/global-states/user.state';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import {
    OPERATION_MODE_OPTIONS,
    AdminSpecialTimetableFormComponent,
    AdminSpecialTimetableFormData,
} from './components/admin-special-timetable-form/admin-special-timetable-form.component';
import {
    AdminSpecialTimetableOperationsComponent,
    AdminSpecialTimetableOperationsData,
} from './components/admin-special-timetable-operations/admin-special-timetable-operations.component';
import {
    AdminSpecialTimetableReplacedTripsComponent,
    AdminSpecialTimetableReplacedTripsData,
} from './components/admin-special-timetable-replaced-trips/admin-special-timetable-replaced-trips.component';
import { AdminSpecialTimetableService } from './services/admin-special-timetable.service';
import { AdminSpecialTimetableStore } from './stores/admin-special-timetable.store';
import { adminErrorMessage } from '../utils/admin-error-message.util';
import { formatSlashDate } from '../utils/format-date-key.util';

const DIALOG_CONFIG: MatDialogConfig = {
    width: '720px',
    maxWidth: '100vw',
    autoFocus: 'dialog',
};

const escapeHtml = (text: string): string =>
    text
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');

/** 臨時ダイヤの管理（編集者・管理者向け）。一覧と、作成・編集・置き換える列車・運用のダイアログ */
@Component({
    selector: 'app-admin-special-timetable',
    templateUrl: './admin-special-timetable.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatIconModule,
        MatMenuModule,
        MatProgressBarModule,
        EmptyStateComponent,
    ],
})
export class AdminSpecialTimetableComponent {
    readonly #store = inject(AdminSpecialTimetableStore);
    readonly #service = inject(AdminSpecialTimetableService);
    readonly #dialog = inject(MatDialog);
    readonly #confirm = inject(ConfirmDialogService);
    readonly #notification = inject(NotificationService);
    readonly #injector = inject(Injector);
    readonly #router = inject(Router);

    protected readonly isManager = inject(UserState).isManager;
    protected readonly specials = this.#store.specials;
    protected readonly loaded = this.#store.loaded;
    protected readonly loadError = this.#store.loadError;
    protected readonly tripDirection = ETripDirection;
    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;

    constructor() {
        if (!isPlatformServer(inject(PLATFORM_ID))) {
            this.reload();
        }
    }

    protected reload(): void {
        this.#service.fetch(true).subscribe((result) => {
            if (result === 'failed') {
                this.#notification.open('データの取得に失敗しました', 'OK');
            }
        });
    }

    protected modeLabel(special: SpecialCalendarDetailsDto): string {
        return (
            OPERATION_MODE_OPTIONS.find(
                (o) => o.value === special.operationMode,
            )?.label ?? ''
        );
    }

    /** 運用の持ち方の札の色。クラスは全文を書く（Tailwind が拾えるように） */
    protected modeClass(special: SpecialCalendarDetailsDto): string {
        switch (special.operationMode) {
            case 'append':
                return 'tw-border-blue-700 tw-text-blue-700';
            case 'replace':
                return 'tw-border-orange-800 tw-text-orange-800';
            default:
                return 'tw-border-grey-700 tw-text-grey-700';
        }
    }

    protected parentNames(special: SpecialCalendarDetailsDto): string {
        const parents = this.#store.parents();
        return special.parentCalendarIds
            .map(
                (id) =>
                    parents.find((p) => p.calendarId === id)?.calendarName ??
                    '',
            )
            .filter((name) => name !== '')
            .join('・');
    }

    /** 「運用を割り当てる」の行き先。親が複数ならそれぞれに 1 項目 */
    protected assignTargets(
        special: SpecialCalendarDetailsDto,
    ): { calendarId: string; label: string }[] {
        const parents = this.#store.parents();
        const multiple = special.parentCalendarIds.length > 1;
        return special.parentCalendarIds.map((calendarId) => {
            const name =
                parents.find((p) => p.calendarId === calendarId)
                    ?.calendarName ?? '';
            return {
                calendarId,
                label:
                    multiple && name !== ''
                        ? `運用を割り当てる（${name}）`
                        : '運用を割り当てる',
            };
        });
    }

    protected addTrip(
        special: SpecialCalendarDetailsDto,
        tripDirection: ETripDirection,
    ): void {
        notifyNavigationFailure(
            this.#router.navigate([
                '/admin/timetable',
                'add',
                {
                    calendar_id: special.calendarId,
                    trip_direction: tripDirection,
                },
            ]),
            this.#notification,
        );
    }

    protected openTrips(special: SpecialCalendarDetailsDto): void {
        notifyNavigationFailure(
            this.#router.navigate([
                '/admin/trips',
                { calendar_id: special.calendarId },
            ]),
            this.#notification,
        );
    }

    protected assignOperations(
        special: SpecialCalendarDetailsDto,
        parentCalendarId: string,
    ): void {
        notifyNavigationFailure(
            this.#router.navigate([
                'timetable',
                'all-line',
                {
                    calendar_id: parentCalendarId,
                    trip_direction: 0,
                    operation_calendar_id: special.calendarId,
                },
            ]),
            this.#notification,
        );
    }

    /** 運転日の範囲。「2026/4/18〜5/2」。同じ年なら終わりの年を省く */
    protected dateRange(special: SpecialCalendarDetailsDto): string {
        const dates = special.operatingDates;
        if (dates.length === 0) return '';
        const sorted = [...dates].sort();
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        if (first === last) return formatSlashDate(first);
        return first.slice(0, 4) === last.slice(0, 4)
            ? `${formatSlashDate(first)}〜${formatSlashDate(last).slice(5)}`
            : `${formatSlashDate(first)}〜${formatSlashDate(last)}`;
    }

    #open<C, D>(component: new (...args: never[]) => C, data: D): void {
        this.#dialog.open<C, D>(component, {
            ...DIALOG_CONFIG,
            data,
            injector: this.#injector,
        });
    }

    protected openCreate(): void {
        this.#open<
            AdminSpecialTimetableFormComponent,
            AdminSpecialTimetableFormData
        >(AdminSpecialTimetableFormComponent, { special: null });
    }

    protected openEdit(special: SpecialCalendarDetailsDto): void {
        this.#open<
            AdminSpecialTimetableFormComponent,
            AdminSpecialTimetableFormData
        >(AdminSpecialTimetableFormComponent, { special });
    }

    protected openReplacedTrips(special: SpecialCalendarDetailsDto): void {
        this.#open<
            AdminSpecialTimetableReplacedTripsComponent,
            AdminSpecialTimetableReplacedTripsData
        >(AdminSpecialTimetableReplacedTripsComponent, { special });
    }

    protected openOperations(special: SpecialCalendarDetailsDto): void {
        this.#open<
            AdminSpecialTimetableOperationsComponent,
            AdminSpecialTimetableOperationsData
        >(AdminSpecialTimetableOperationsComponent, { special });
    }

    protected remove(special: SpecialCalendarDetailsDto): void {
        if (this.saving()) return;
        this.#confirm
            .open({
                data: {
                    title: '臨時ダイヤの削除',
                    html: `<p>「${escapeHtml(special.calendarName)}」を削除します。置き換えていた列車は、親のダイヤへ戻ります。</p>`,
                    cancelButtonText: 'キャンセル',
                    goButtonText: '削除',
                    goButtonColor: 'warn',
                },
            })
            .afterClosed()
            .subscribe((ok) => {
                if (!ok) return;
                this.#service.delete(special.calendarId).subscribe({
                    next: () =>
                        this.#notification.open(
                            '臨時ダイヤを削除しました',
                            'OK',
                        ),
                    error: (error: unknown) => {
                        console.error(error);
                        this.#notification.open(
                            adminErrorMessage(error, {
                                fallback: '削除できませんでした',
                                forbidden:
                                    '臨時ダイヤを編集する権限がありません',
                            }),
                            'OK',
                        );
                    },
                });
            });
    }
}
