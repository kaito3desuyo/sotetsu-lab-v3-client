import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
    viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
    FormControl,
    FormGroup,
    ReactiveFormsModule,
    Validators,
} from '@angular/forms';
import { MatDateFnsModule } from '@angular/material-date-fns-adapter';
import { DateAdapter, MAT_DATE_LOCALE } from '@angular/material/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatChipsModule } from '@angular/material/chips';
import { MatDatepickerModule } from '@angular/material/datepicker';
import {
    MAT_DIALOG_DATA,
    MatDialogModule,
    MatDialogRef,
} from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatRadioModule } from '@angular/material/radio';
import { MatSelectModule } from '@angular/material/select';
import { format, parse } from 'date-fns';
import { ja } from 'date-fns/locale';
import { Observable, startWith } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import {
    SpecialCalendarDetailsDto,
    SpecialOperationMode,
} from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { AdminSpecialTimetableService } from '../../services/admin-special-timetable.service';
import { AdminSpecialTimetableStore } from '../../stores/admin-special-timetable.store';
import { mergeOperatingDates } from '../../utils/expand-operating-dates.util';
import { adminErrorMessage } from 'src/app/pages/admin/utils/admin-error-message.util';
import { diffOperatingDates } from '../../utils/diff-operating-dates.util';
import { AdminSpecialTimetableDatesHelperComponent } from '../admin-special-timetable-dates-helper/admin-special-timetable-dates-helper.component';
import { CustomDateFnsAdapter } from 'src/app/shared/custom-date-fns-adapter';

export interface AdminSpecialTimetableFormData {
    /** 編集するときの臨時。作るときは null */
    special: SpecialCalendarDetailsDto | null;
}

export const OPERATION_MODE_OPTIONS: {
    value: SpecialOperationMode;
    label: string;
    hint: string;
}[] = [
    {
        value: 'replace',
        label: '置き換え',
        hint: '親のダイヤの運用を、この臨時ダイヤの運用に置き換えます。親のダイヤは 1 つのみ指定できます。',
    },
    {
        value: 'append',
        label: '追加',
        hint: '親のダイヤの運用に、この臨時ダイヤの運用を追加します。',
    },
    { value: 'none', label: '運用なし', hint: '運用を持ちません。' },
];

/** 臨時ダイヤの作成・編集ダイアログ。名前・親・運用の持ち方・運転日の 4 項目を送る */
@Component({
    selector: 'app-admin-special-timetable-form',
    templateUrl: './admin-special-timetable-form.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        MatIconModule,
        MatChipsModule,
        MatDatepickerModule,
        MatDateFnsModule,
        MatDialogModule,
        MatFormFieldModule,
        MatInputModule,
        MatRadioModule,
        MatSelectModule,
        AdminSpecialTimetableDatesHelperComponent,
    ],
    providers: [
        { provide: MAT_DATE_LOCALE, useValue: ja },
        { provide: DateAdapter, useClass: CustomDateFnsAdapter },
    ],
})
export class AdminSpecialTimetableFormComponent {
    readonly #dialogRef =
        inject<MatDialogRef<AdminSpecialTimetableFormComponent, boolean>>(
            MatDialogRef,
        );
    readonly #service = inject(AdminSpecialTimetableService);
    readonly #store = inject(AdminSpecialTimetableStore);
    readonly #notification = inject(NotificationService);
    protected readonly data =
        inject<AdminSpecialTimetableFormData>(MAT_DIALOG_DATA);

    protected readonly modeOptions = OPERATION_MODE_OPTIONS;
    protected readonly parents = this.#store.parents;
    protected readonly saving = this.#store.saving;
    protected readonly isEdit = this.data.special !== null;

    readonly form = new FormGroup({
        calendarName: new FormControl(this.data.special?.calendarName ?? '', {
            nonNullable: true,
            validators: [Validators.required],
        }),
        parentCalendarIds: new FormControl<string[]>(
            this.data.special?.parentCalendarIds ?? [],
            { nonNullable: true, validators: [Validators.required] },
        ),
        operationMode: new FormControl<SpecialOperationMode>(
            this.data.special?.operationMode ?? 'replace',
            { nonNullable: true },
        ),
    });
    readonly operatingDates = signal<string[]>(
        this.data.special?.operatingDates ?? [],
    );
    /** 開いたときの（失敗のあとは読み直した）運転日。保存はこことの差を、読み直した今の運転日に当てる */
    readonly baseline = signal<string[]>(
        this.data.special?.operatingDates ?? [],
    );
    readonly errorMessage = signal<string | null>(null);
    readonly singleDate = new FormControl<Date | null>(null);
    readonly helper = viewChild(AdminSpecialTimetableDatesHelperComponent);

    readonly #value = toSignal(
        this.form.valueChanges.pipe(startWith(this.form.getRawValue())),
        { initialValue: this.form.getRawValue() },
    );
    protected readonly selectedParents = computed(() => {
        const ids = this.#value().parentCalendarIds ?? [];
        return this.parents().filter((p) => ids.includes(p.calendarId));
    });
    protected readonly modeHint = computed(
        () =>
            this.modeOptions.find(
                (o) => o.value === this.#value().operationMode,
            )?.hint ?? '',
    );
    /** 置き換えの親は 1 つだけ（API も 422 にする） */
    protected readonly replaceNeedsOneParent = computed(
        () =>
            this.#value().operationMode === 'replace' &&
            (this.#value().parentCalendarIds ?? []).length > 1,
    );
    /** 日付の口は 1 回に 1000 日まで（API の上限）。作成は API が別に検査する */
    protected readonly datesOverLimit = computed(
        () => this.isEdit && this.operatingDates().length > 1000,
    );
    protected readonly canSave = computed(
        () =>
            !this.datesOverLimit() &&
            !!this.#value().calendarName?.trim() &&
            (this.#value().parentCalendarIds ?? []).length > 0 &&
            !this.replaceNeedsOneParent() &&
            this.operatingDates().length > 0 &&
            !this.saving(),
    );

    protected parentLabel(calendarName: string, startDate: string): string {
        const label = format(
            parse(startDate, 'yyyy-MM-dd', new Date()),
            'yyyy/M/d',
        );
        return `${calendarName}（${label}改正）`;
    }

    addDates(dates: string[]): void {
        this.operatingDates.update((current) =>
            mergeOperatingDates(current, dates),
        );
    }

    addSingleDate(date: Date | null): void {
        if (!date) return;
        this.addDates([format(date, 'yyyy-MM-dd')]);
        this.singleDate.reset();
    }

    removeDate(date: string): void {
        this.operatingDates.update((current) =>
            current.filter((d) => d !== date),
        );
    }

    clearDates(): void {
        this.operatingDates.set([]);
    }

    /** 開いたとき（失敗のあとは読み直したとき）からの差。変わっていなければ null */
    #datesDiff(): { added: string[]; removed: string[] } | null {
        const diff = diffOperatingDates(this.baseline(), this.operatingDates());
        return diff.added.length > 0 || diff.removed.length > 0 ? diff : null;
    }

    save(): void {
        if (!this.canSave()) return;
        this.errorMessage.set(null);
        const raw = this.form.getRawValue();
        const special = this.data.special;
        const name = raw.calendarName.trim();
        const request$: Observable<unknown> = special
            ? this.#service.update(special.calendarId, {
                  body:
                      name === special.calendarName &&
                      raw.operationMode === special.operationMode &&
                      sameIds(raw.parentCalendarIds, special.parentCalendarIds)
                          ? null
                          : {
                                calendarName: name,
                                parentCalendarIds: raw.parentCalendarIds,
                                operationMode: raw.operationMode,
                            },
                  datesDiff: this.#datesDiff(),
              })
            : this.#service.create({
                  calendarName: name,
                  parentCalendarIds: raw.parentCalendarIds,
                  operationMode: raw.operationMode,
                  operatingDates: this.operatingDates(),
              });
        request$.subscribe({
            next: () => {
                this.#notification.open(
                    special
                        ? '臨時ダイヤを更新しました'
                        : '臨時ダイヤを作成しました',
                    'OK',
                );
                this.#dialogRef.close(true);
            },
            error: (error: unknown) => {
                console.error(error);
                const message = adminErrorMessage(error, {
                    fallback: '保存できませんでした',
                    forbidden: '臨時ダイヤを編集する権限がありません',
                });
                if (!special) {
                    this.#notification.open(message, 'OK');
                    return;
                }
                this.errorMessage.set(message);
                const latest = this.#store
                    .specials()
                    .find((s) => s.calendarId === special.calendarId);
                if (latest) this.baseline.set([...latest.operatingDates]);
            },
        });
    }
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
    return (
        a.length === b.length && [...a].sort().join() === [...b].sort().join()
    );
}
