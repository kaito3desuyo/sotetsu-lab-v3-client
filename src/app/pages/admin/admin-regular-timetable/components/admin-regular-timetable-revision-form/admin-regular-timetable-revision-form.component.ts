import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatDateFnsModule } from '@angular/material-date-fns-adapter';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { DateAdapter, MAT_DATE_LOCALE } from '@angular/material/core';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
    MAT_DIALOG_DATA,
    MatDialogModule,
    MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { ja } from 'date-fns/locale';
import { NotificationService } from 'src/app/core/services/notification.service';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { CustomDateFnsAdapter } from 'src/app/shared/custom-date-fns-adapter';
import { adminErrorMessage } from '../../../utils/admin-error-message.util';
import { formatSlashDate } from '../../../utils/format-date-key.util';
import { AdminRegularTimetableService } from '../../services/admin-regular-timetable.service';
import { RevisionGroup } from '../../utils/group-revisions.util';
import {
    addDaysKey,
    dateToKey,
    keyToDate,
    laterKey,
} from '../../utils/revision-dates.util';

export type AdminRegularTimetableRevisionFormData =
    | { mode: 'create'; previous: RevisionGroup }
    | {
          mode: 'move';
          target: RevisionGroup;
          previous: RevisionGroup | null;
      };

/** 日を動かせる範囲（API が 422 で断る日数） */
const MOVE_LIMIT_DAYS = 366;

/** 改正を作る・日を変更するダイアログ */
@Component({
    selector: 'app-admin-regular-timetable-revision-form',
    templateUrl: './admin-regular-timetable-revision-form.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        MatCheckboxModule,
        MatDatepickerModule,
        MatDateFnsModule,
        MatDialogModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
    ],
    providers: [
        { provide: MAT_DATE_LOCALE, useValue: ja },
        { provide: DateAdapter, useClass: CustomDateFnsAdapter },
    ],
})
export class AdminRegularTimetableRevisionFormComponent {
    readonly #dialogRef =
        inject<
            MatDialogRef<AdminRegularTimetableRevisionFormComponent, boolean>
        >(MatDialogRef);
    readonly #service = inject(AdminRegularTimetableService);
    readonly #notification = inject(NotificationService);
    protected readonly data =
        inject<AdminRegularTimetableRevisionFormData>(MAT_DIALOG_DATA);

    protected readonly isCreate = this.data.mode === 'create';
    protected readonly saving = signal(false);
    protected readonly errorMessage = signal<string | null>(null);

    readonly startDate = new FormControl<Date | null>(
        this.data.mode === 'move'
            ? keyToDate(this.data.target.startDate)
            : null,
    );
    readonly copyOperations = new FormControl(true, { nonNullable: true });
    readonly copyHolidays = new FormControl(true, { nonNullable: true });

    /** 選べる最初の日。今日（鉄道日）の翌日と、前のダイヤの始まりの翌日の遅いほう */
    protected readonly minDate = this.#computeMin();
    /** 動かすときだけ、今の日から 366 日まで */
    protected readonly maxDate: Date | null =
        this.data.mode === 'move'
            ? keyToDate(addDaysKey(this.data.target.startDate, MOVE_LIMIT_DAYS))
            : null;

    readonly #selected = toSignal(this.startDate.valueChanges, {
        initialValue: this.startDate.value,
    });
    protected readonly selectedKey = computed(() => {
        const value = this.#selected();
        return value ? dateToKey(value) : null;
    });

    protected readonly title = this.isCreate ? '改正を作る' : '改正の日の変更';
    protected readonly submitLabel = this.isCreate ? '作成' : '変更';

    protected readonly canSubmit = computed(() => {
        const key = this.selectedKey();
        if (!key || this.saving()) return false;
        if (this.data.mode === 'move' && key === this.data.target.startDate) {
            return false;
        }
        return (
            key >= dateToKey(this.minDate) &&
            (!this.maxDate || key <= dateToKey(this.maxDate))
        );
    });

    protected readonly previousNotice = computed(() => {
        const key = this.selectedKey();
        const previous = this.data.previous;
        if (!key || !previous) return null;
        return `前のダイヤ（平日ダイヤ・土休日ダイヤ ${formatSlashDate(previous.startDate)}〜）は、終わりの日が ${formatSlashDate(addDaysKey(key, -1))} になります。`;
    });

    protected submit(): void {
        const key = this.selectedKey();
        if (!key || !this.canSubmit()) return;
        this.errorMessage.set(null);
        this.saving.set(true);
        const data = this.data;
        const request$ =
            data.mode === 'create'
                ? this.#service.createRevision({
                      startDate: key,
                      copyOperations: this.copyOperations.value,
                      copyHolidays: this.copyHolidays.value,
                  })
                : this.#service.moveRevision(data.target.startDate, key);
        request$.subscribe({
            next: () => {
                this.#notification.open(
                    data.mode === 'create'
                        ? '改正を作成しました'
                        : '改正の日を変更しました',
                    'OK',
                );
                this.#dialogRef.close(true);
            },
            error: (error: unknown) => {
                console.error(error);
                this.saving.set(false);
                this.errorMessage.set(
                    adminErrorMessage(error, {
                        fallback:
                            data.mode === 'create'
                                ? '作成できませんでした'
                                : '変更できませんでした',
                        forbidden: '定期ダイヤを編集する権限がありません',
                    }),
                );
            },
        });
    }

    #computeMin(): Date {
        const tomorrow = addDaysKey(railwayDateKey(), 1);
        const previous = this.data.previous;
        return keyToDate(
            previous
                ? laterKey(tomorrow, addDaysKey(previous.startDate, 1))
                : tomorrow,
        );
    }
}
