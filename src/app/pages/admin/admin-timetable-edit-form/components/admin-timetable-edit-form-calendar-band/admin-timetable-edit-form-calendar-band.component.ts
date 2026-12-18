import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    input,
    output,
    untracked,
    viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { NotificationService } from 'src/app/core/services/notification.service';
import { formatCalendarSummaryLabel } from 'src/app/core/utils/format-calendar-summary-label.util';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { joinSummaryParts } from 'src/app/shared/control-band/control-band-summary.util';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { SegmentToggleOption } from 'src/app/shared/segment-toggle/segment-toggle-option.type';

/**
 * 列車の追加の画面の上に置く操作帯。入力する列車のダイヤと上り・下りを選ぶ。
 * 選んだ値は URL の matrix param に反映する（遷移は親が行う）。
 */
@Component({
    selector: 'app-admin-timetable-edit-form-calendar-band',
    templateUrl: './admin-timetable-edit-form-calendar-band.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatSelectModule,
        DateFnsPipe,
        ControlBandComponent,
        SegmentToggleComponent,
    ],
    host: { class: 'tw-contents' },
})
export class AdminTimetableEditFormCalendarBandComponent {
    readonly #notificationService = inject(NotificationService);
    readonly #calendarListState = inject(CalendarListState);

    /** 選んでいるダイヤ。URL に無いときは null */
    readonly calendarId = input<string | null>(null);
    /** 選んでいる向き。URL に無いときは null（切り替えの表示は上りにする） */
    readonly tripDirection = input<number | null>(null);
    readonly calendarChange = output<string>();
    readonly tripDirectionChange = output<number>();

    private readonly band = viewChild(ControlBandComponent);

    /** 上り/下り 全幅2セグメントトグルの選択肢（時刻表検索カードと同じ） */
    readonly tripDirectionOptions: readonly [
        SegmentToggleOption,
        SegmentToggleOption,
    ] = [
        { value: ETripDirection.INBOUND, label: '上り' },
        { value: ETripDirection.OUTBOUND, label: '下り' },
    ];

    readonly toggleValue = computed(
        () => this.tripDirection() ?? ETripDirection.INBOUND,
    );

    /** 臨時ダイヤ。定期ダイヤの一覧（CalendarListState）に入る保証が無いので別に取る */
    readonly specialCalendars = toSignal(
        inject(CalendarService)
            .findManySpecial()
            .pipe(
                catchError(() => {
                    this.#notificationService.open(
                        '臨時ダイヤを読み込めませんでした',
                        'OK',
                    );
                    return of([] as SpecialCalendarDetailsDto[]);
                }),
            ),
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

    /** 畳んだ帯の要約。「上り 2026/3/14改正 平日」。ダイヤが決まっていなければ促す */
    readonly summary = computed(() => {
        const calendarId = this.calendarId();
        if (!calendarId) return 'ダイヤを選択してください';
        const special = this.specialCalendars().find(
            (calendar) => calendar.calendarId === calendarId,
        );
        const regular = this.regularCalendars().find(
            (calendar) => calendar.calendarId === calendarId,
        );
        const calendarLabel = special
            ? special.calendarName
            : regular
              ? formatCalendarSummaryLabel(regular)
              : null;
        return joinSummaryParts([
            this.toggleValue() === ETripDirection.INBOUND ? '上り' : '下り',
            calendarLabel,
        ]);
    });

    constructor() {
        // ダイヤが決まっていない間は選べるように帯を開いておき、決まったら畳む（入力のカードを覆わない）
        effect(() => {
            const band = this.band();
            const hasCalendar = !!this.calendarId();
            if (!band) return;
            untracked(() => band.open.set(!hasCalendar));
        });
    }

    onCalendarChange(calendarId: string): void {
        if (!calendarId || calendarId === this.calendarId()) return;
        this.calendarChange.emit(calendarId);
    }

    onTripDirectionChange(value: number): void {
        if (value === this.tripDirection()) return;
        this.tripDirectionChange.emit(value);
    }
}
