import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
    FormBuilder,
    FormControl,
    FormGroup,
    ReactiveFormsModule,
    Validators,
} from '@angular/forms';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { catchError, of } from 'rxjs';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { AppButtonComponent } from 'src/app/shared/app-button/app-button.component';
import { PanelCardComponent } from 'src/app/shared/panel-card/panel-card.component';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { SegmentToggleOption } from 'src/app/shared/segment-toggle/segment-toggle-option.type';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';

type Form = FormGroup<{
    calendarId: FormControl<string>;
    tripDirection: FormControl<number>;
}>;

@Component({
    selector: 'app-admin-timetable',
    templateUrl: './admin-timetable.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        MatSelectModule,
        DateFnsPipe,
        AppButtonComponent,
        PanelCardComponent,
        SegmentToggleComponent,
        LazyOptionsDirective,
    ],
})
export class AdminTimetableComponent {
    readonly #fb = inject(FormBuilder).nonNullable;
    readonly #router = inject(Router);
    readonly #notificationService = inject(NotificationService);

    readonly form: Form = this.#fb.group({
        calendarId: this.#fb.control('', [Validators.required]),
        tripDirection: this.#fb.control(ETripDirection.INBOUND as number, [
            Validators.required,
        ]),
    });

    /** 上り/下り 全幅2セグメントトグルの選択肢（時刻表検索カードと同じ） */
    readonly tripDirectionOptions: readonly [
        SegmentToggleOption,
        SegmentToggleOption,
    ] = [
        { value: ETripDirection.INBOUND, label: '上り' },
        { value: ETripDirection.OUTBOUND, label: '下り' },
    ];

    readonly tripDirection = toSignal(
        this.form.controls.tripDirection.valueChanges,
        { initialValue: this.form.controls.tripDirection.value },
    );

    readonly #calendarListState = inject(CalendarListState);

    /** 臨時ダイヤ。定期ダイヤの一覧（CalendarListState）に入る保証が無いので別に取る */
    readonly specialCalendars = toSignal(
        inject(CalendarService)
            .findManySpecial()
            .pipe(catchError(() => of([] as SpecialCalendarDetailsDto[]))),
        { initialValue: [] as SpecialCalendarDetailsDto[] },
    );

    /** 定期ダイヤ。一覧に臨時が混ざっていても臨時の側だけに出す */
    readonly regularCalendars = computed(() => {
        const specialIds = new Set(
            this.specialCalendars().map((calendar) => calendar.calendarId),
        );
        return this.#calendarListState
            .calendars()
            .filter((calendar) => !specialIds.has(calendar.calendarId));
    });

    /** 選んでいるダイヤ。選択肢を作る前（lazy-options）の select の表示に使う。 */
    readonly #selectedCalendarId = toSignal(
        this.form.controls.calendarId.valueChanges,
        { initialValue: this.form.controls.calendarId.value },
    );
    readonly selectedRegularCalendar = computed(() =>
        this.regularCalendars().find(
            (c) => c.calendarId === this.#selectedCalendarId(),
        ),
    );
    readonly selectedSpecialCalendar = computed(() =>
        this.specialCalendars().find(
            (c) => c.calendarId === this.#selectedCalendarId(),
        ),
    );

    onTripDirectionChange(value: number): void {
        this.form.controls.tripDirection.setValue(value);
    }

    submit(): void {
        const { calendarId, tripDirection } = this.form.getRawValue();
        notifyNavigationFailure(
            this.#router.navigate([
                '/admin/timetable',
                'add',
                { calendar_id: calendarId, trip_direction: tripDirection },
            ]),
            this.#notificationService,
        );
    }
}
