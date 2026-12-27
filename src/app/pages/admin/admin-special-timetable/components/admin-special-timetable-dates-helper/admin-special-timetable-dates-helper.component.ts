import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    inject,
    input,
    output,
    signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { format } from 'date-fns';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { AdminSpecialTimetableService } from '../../services/admin-special-timetable.service';
import {
    expandOperatingDates,
    OperatingDayKind,
} from '../../utils/expand-operating-dates.util';

/** 期間と「平日・土休日・毎日」を選んで、運転日をまとめて入れる補助。保存はせず、日付を親へ返す */
@Component({
    selector: 'app-admin-special-timetable-dates-helper',
    templateUrl: './admin-special-timetable-dates-helper.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        SegmentToggleComponent,
        MatDatepickerModule,
        MatFormFieldModule,
        MatInputModule,
    ],
})
export class AdminSpecialTimetableDatesHelperComponent {
    readonly #service = inject(AdminSpecialTimetableService);
    readonly #notification = inject(NotificationService);
    readonly #destroyRef = inject(DestroyRef);

    /** 選んでいる親の定期ダイヤ */
    readonly parents = input.required<CalendarDetailsDto[]>();
    readonly datesAdded = output<string[]>();

    readonly from = new FormControl<Date | null>(null);
    readonly to = new FormControl<Date | null>(null);
    readonly kind = new FormControl<OperatingDayKind>('everyday', {
        nonNullable: true,
    });
    protected readonly kindOptions = [
        { value: 'weekday', label: '平日' },
        { value: 'holiday', label: '土休日' },
        { value: 'everyday', label: '毎日' },
    ] as const satisfies readonly { value: OperatingDayKind; label: string }[];
    protected readonly busy = signal(false);

    add(): void {
        const from = this.from.value;
        const to = this.to.value;
        const parents = this.parents();
        if (!from || !to || parents.length === 0 || this.busy()) {
            return;
        }
        const fromKey = format(from, 'yyyy-MM-dd');
        const toKey = format(to, 'yyyy-MM-dd');
        const kind = this.kind.value;
        this.busy.set(true);
        this.#service
            .fetchOperatingDatesParents({
                parents,
                from: fromKey,
                to: toKey,
            })
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe({
                next: (expandedParents) => {
                    this.busy.set(false);
                    const dates = expandOperatingDates({
                        from: fromKey,
                        to: toKey,
                        kind,
                        parents: expandedParents,
                    });
                    if (dates.length === 0) {
                        this.#notification.open(
                            '追加できる日がありません',
                            'OK',
                        );
                        return;
                    }
                    this.datesAdded.emit(dates);
                },
                error: (error: unknown) => {
                    console.error(error);
                    this.busy.set(false);
                    this.#notification.open('祝日を読み込めませんでした', 'OK');
                },
            });
    }
}
