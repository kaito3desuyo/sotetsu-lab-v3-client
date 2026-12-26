import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    inject,
    input,
    linkedSignal,
    output,
    untracked,
    viewChild,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatSelectModule } from '@angular/material/select';
import { catchError, of } from 'rxjs';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { NotificationService } from 'src/app/core/services/notification.service';
import { formatCalendarSummaryPart } from 'src/app/core/utils/format-calendar-summary-label.util';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import {
    ControlBandSummaryPart,
    formatRouteFilterPart,
    joinSummaryParts,
} from 'src/app/shared/control-band/control-band-summary.util';
import { EAdminTimetableEditFormMode } from '../../enums/admin-timetable-edit-form.enum';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import {
    FilterChipOption,
    FilterChipValue,
} from 'src/app/shared/filter-chips/filter-chip-option.type';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { SegmentToggleOption } from 'src/app/shared/segment-toggle/segment-toggle-option.type';

/**
 * 列車の追加の画面の上に置く操作帯。入力する列車のダイヤと上り・下りを選ぶ。
 * 選んだ値は URL の matrix param に反映する（遷移は親が行う）。
 */
@Component({
    selector: 'app-admin-timetable-edit-form-calendar-band',
    templateUrl: './admin-timetable-edit-form-calendar-band.component.html',
    // 要約の行（control-band の bar）の左に、平日は青・土休日は赤の細い印を付ける。
    // 色は styles.scss の .weekday / .holiday と同じ。印は飾りで、要約の文がダイヤの名前を言う（読み上げに出さない）
    styles: `
        .marker-weekday ::ng-deep [data-testid='control-band-bar']::before,
        .marker-holiday ::ng-deep [data-testid='control-band-bar']::before {
            content: '';
            position: absolute;
            inset-block: 0;
            left: 0;
            width: 4px;
        }
        .marker-weekday ::ng-deep [data-testid='control-band-bar']::before {
            background: var(--color-band-weekday);
        }
        .marker-holiday ::ng-deep [data-testid='control-band-bar']::before {
            background: var(--color-band-holiday);
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatSelectModule,
        DateFnsPipe,
        ControlBandComponent,
        FilterChipsComponent,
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
    /** 取り終えたダイヤ。平日・土休日の色の印に使う（calendarId と食い違うものは使わない） */
    readonly calendar = input<Pick<
        CalendarDetailsDto,
        'calendarId' | 'saturday' | 'sunday'
    > | null>(null);
    readonly mode = input<EAdminTimetableEditFormMode | null>(
        EAdminTimetableEditFormMode.ADD,
    );
    /** 編集では、ダイヤも向きも出すだけにする */
    readonly calendarDisabled = computed(
        () => this.mode() === EAdminTimetableEditFormMode.UPDATE,
    );
    /** 追加以外は、向きを列車で決めるので押せない */
    readonly tripDirectionDisabled = computed(
        () => this.mode() !== EAdminTimetableEditFormMode.ADD,
    );
    /** 要約の行の左の色の印。平日は青・土休日は赤。ダイヤが取れていなければ出さない */
    readonly markerKind = computed<'weekday' | 'holiday' | null>(() => {
        const calendar = this.calendar();
        if (!calendar || calendar.calendarId !== this.calendarId()) {
            return null;
        }
        return calendar.saturday || calendar.sunday ? 'holiday' : 'weekday';
    });
    /** 路線チップの選択肢と選択。入力する駅の行を絞る（選択肢が無い間はチップを出さない） */
    readonly routeOptions = input<FilterChipOption[]>([]);
    readonly selectedRouteIds = input<string[]>([]);
    readonly selectedRouteIdsChange = output<FilterChipValue[]>();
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

    /**
     * 選択欄・切り替えに出している値。選ぶとすぐ新しい値になり、親が取り消したら revert() で元に戻す
     * （入力の途中の確認でキャンセルされたとき。入力の値は変わらないので、そのままでは表示が戻らない）
     */
    readonly shownCalendarId = linkedSignal(() => this.calendarId());
    readonly shownToggleValue = linkedSignal(() => this.toggleValue());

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

    /** 要約の路線の項目。全線時刻表と同じ言い回し。ダイヤが決まる前（入力のフォームが無い間）は出さない */
    readonly routeSummary = computed(() => {
        if (!this.calendarId() || this.routeOptions().length === 0) return null;
        return formatRouteFilterPart(
            this.routeOptions(),
            this.selectedRouteIds(),
        );
    });

    /** 畳んだ帯の要約。「2026/3/14改正 平日」「上り」「路線：本線」。ダイヤが決まっていなければ促す */
    readonly summary = computed((): ControlBandSummaryPart[] => {
        const calendarId = this.calendarId();
        if (!calendarId) return [{ text: 'ダイヤを選択してください' }];
        const special = this.specialCalendars().find(
            (calendar) => calendar.calendarId === calendarId,
        );
        const regular = this.regularCalendars().find(
            (calendar) => calendar.calendarId === calendarId,
        );
        const calendarPart = special
            ? // 臨時ダイヤは startDate を渡さず、ダイヤ名だけにする（ほかのページと同じ）
              formatCalendarSummaryPart({
                  calendarName: special.calendarName,
              })
            : regular
              ? formatCalendarSummaryPart(regular)
              : null;
        return joinSummaryParts([
            calendarPart,
            this.toggleValue() === ETripDirection.INBOUND ? '上り' : '下り',
            this.routeSummary(),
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

    /** 選び替えを取り消し、選択欄・切り替えを今の値に戻す */
    revert(): void {
        this.shownCalendarId.set(this.calendarId());
        this.shownToggleValue.set(this.toggleValue());
    }

    onCalendarChange(calendarId: string): void {
        if (!calendarId || calendarId === this.calendarId()) return;
        this.shownCalendarId.set(calendarId);
        this.calendarChange.emit(calendarId);
    }

    onTripDirectionChange(value: number): void {
        if (value === this.toggleValue()) return;
        this.shownToggleValue.set(value);
        this.tripDirectionChange.emit(value);
    }
}
