import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDateFnsModule } from '@angular/material-date-fns-adapter';
import { DateAdapter, MAT_DATE_LOCALE } from '@angular/material/core';
import {
    MatDatepickerInputEvent,
    MatDatepickerModule,
} from '@angular/material/datepicker';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { MatSelectChange, MatSelectModule } from '@angular/material/select';
import { MatTooltipModule } from '@angular/material/tooltip';
import { format, parse } from 'date-fns';
import { ja } from 'date-fns/locale';
import { formatCalendarSummaryLabel } from 'src/app/core/utils/format-calendar-summary-label.util';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import type { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import {
    buildCalendarOptions,
    CalendarOption,
    encodeCalendarSelection,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import type { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import {
    FilterChipOption,
    FilterChipValue,
} from 'src/app/shared/filter-chips/filter-chip-option.type';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import { DiagramDirectionFilter } from '../../stores/train-diagram.store';
import { buildRouteOptions } from '../../utils/build-route-options.util';
import {
    DIAGRAM_JUMP_HOURS,
    DIAGRAM_START_HOUR,
    formatHourLabel,
} from '../../utils/diagram-timeline.util';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { SegmentToggleOption } from 'src/app/shared/segment-toggle/segment-toggle-option.type';
import { CustomDateFnsAdapter } from 'src/app/shared/custom-date-fns-adapter';

/**
 * N1 ダイヤグラムの操作部（5.7）: 畳まない 2 行の表示設定（列車位置情報と同じ・
 * ユーザー判断 2026-09-26）。
 * 1 行目: 路線チップ（複数選択・横スクロール 1 行）
 * 2 行目: ダイヤ select・時刻へ跳ぶ・今・方向・横の縮尺
 *
 * controlled component として振る舞い、選択状態は親（route の matrix params）へ通知するのみで
 * 自身では保持しない。
 *
 * 路線チップは複数選択にすることで、選択路線を跨ぐ直通列車の全停車駅を網羅駅軸に載せ、
 * 1 本の連続した斜め線として描画できるようにする（train-location-controller の
 * 会社グルーピングパターンを踏襲）。
 */
@Component({
    selector: 'app-train-diagram-controller',
    templateUrl: './train-diagram-controller.component.html',
    styleUrl: './train-diagram-controller.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatFormFieldModule,
        MatSelectModule,
        MatInputModule,
        MatDatepickerModule,
        MatDateFnsModule,
        SegmentToggleComponent,
        MatButtonModule,
        MatIconModule,
        MatTooltipModule,
        FilterChipsComponent,
        LazyOptionsDirective,
    ],
    providers: [
        { provide: MAT_DATE_LOCALE, useValue: ja },
        { provide: DateAdapter, useClass: CustomDateFnsAdapter },
    ],
})
export class TrainDiagramControllerComponent {
    readonly #calendarListState = inject(CalendarListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #agencyListState = inject(AgencyListState);

    readonly calendarId = input<string | null>(null);
    /** 選んでいる臨時ダイヤ（定期なら null） */
    readonly specialId = input<string | null>(null);
    /** ダイヤの欄に定期の下に並べる臨時ダイヤ */
    readonly specials = input<SpecialCalendarDetailsDto[]>([]);
    /** 日付モードで開いている日（yyyy-MM-dd）。ダイヤで開いているときは null */
    readonly date = input<string | null>(null);
    readonly selectedRouteIds = input<string[]>([]);
    readonly directionFilter = input<DiagramDirectionFilter>('both');
    readonly showNowButton = input<boolean>(false);
    /** 列車番号・運用番号の検索で見つからなかった直後か */
    readonly searchNotFound = input<boolean>(false);

    /** 選んだ行の値（定期は `P`、臨時は `P:S`。`encodeCalendarSelection`） */
    readonly calendarIdChange = output<string>();
    readonly modeChange = output<'calendar' | 'date'>();
    /** 選んだ日（yyyy-MM-dd） */
    readonly dateChange = output<string>();
    /** 今日の日付モードで開く */
    readonly todayClick = output<void>();
    readonly routeIdsChange = output<string[]>();
    readonly directionFilterChange = output<DiagramDirectionFilter>();
    readonly jumpToHour = output<number>();
    readonly jumpToNow = output<void>();
    readonly zoomStep = output<1 | -1>();
    /** 列車番号・運用番号の検索（打った文字列） */
    readonly tripSearch = output<string>();
    /** 検索の欄を打ち直した */
    readonly tripSearchEdit = output<void>();

    readonly jumpHours = DIAGRAM_JUMP_HOURS;

    readonly directionOptions: readonly SegmentToggleOption[] = [
        { value: 'up', label: '上り' },
        { value: 'down', label: '下り' },
        { value: 'both', label: '両方' },
    ];

    /** ダイヤで開いていれば 'calendar'。calendar_id が無ければ日付モード */
    readonly mode = computed<'calendar' | 'date'>(() =>
        this.calendarId() || !this.date() ? 'calendar' : 'date',
    );
    readonly modeOptions: readonly SegmentToggleOption[] = [
        { value: 'calendar', label: 'ダイヤ' },
        { value: 'date', label: '日付' },
    ];
    /** 日付入力の値 */
    readonly dateValue = computed(() => {
        const date = this.date();
        return date ? parse(date, 'yyyy-MM-dd', new Date()) : null;
    });

    /** IME の変換確定の Enter では探さない */
    onTripSearchEnter(event: Event, value: string): void {
        const key = event as KeyboardEvent;
        if (key.isComposing || key.keyCode === 229) {
            return;
        }
        this.tripSearch.emit(value);
    }

    onModeChange(value: FilterChipValue): void {
        this.modeChange.emit(value as 'calendar' | 'date');
    }

    onDateInput(event: MatDatepickerInputEvent<Date>): void {
        if (event.value) {
            this.dateChange.emit(format(event.value, 'yyyy-MM-dd'));
        }
    }

    onDirectionChange(value: FilterChipValue): void {
        this.directionFilterChange.emit(value as DiagramDirectionFilter);
    }

    readonly calendars = this.#calendarListState.calendars;
    readonly routes = this.#routeStationListState.routeStations;
    readonly agencies = this.#agencyListState.agencies;

    readonly routeOptions = computed<FilterChipOption[]>(() =>
        buildRouteOptions(this.routes(), this.agencies()),
    );

    /** 欄の並び（定期の直後にその臨時）。運用表と同じ */
    readonly calendarOptions = computed(() =>
        buildCalendarOptions(this.calendars(), this.specials()),
    );
    /** 欄の値（`encodeCalendarSelection`） */
    readonly selectedCalendarValue = computed(() => {
        const calendarId = this.calendarId();
        return calendarId === null
            ? null
            : encodeCalendarSelection({
                  calendarId,
                  specialId: this.specialId(),
              });
    });
    /** 選んでいる行。選択肢を作る前（lazy-options）の select の表示にも使う。 */
    readonly selectedOption = computed(() => {
        const value = this.selectedCalendarValue();
        return this.calendarOptions().find((option) => option.value === value);
    });
    readonly calendarLabel = computed(() => {
        const option = this.selectedOption();
        if (!option) return 'ダイヤ未選択';
        const label = formatCalendarSummaryLabel(option.calendar);
        return option.special
            ? `${label} ${option.special.calendarName}`
            : label;
    });

    /**
     * ダイヤ select の各 mat-option 表示に使う短縮ラベル（G0-7: 長い日付表記の truncate 解消）。
     * mat-select-trigger と同じ整形関数を再利用する。
     */
    calendarSummaryLabel(calendar: CalendarDetailsDto): string {
        return formatCalendarSummaryLabel(calendar);
    }

    hourLabel(hour: number): string {
        return formatHourLabel((hour - DIAGRAM_START_HOUR) * 60);
    }

    onCalendarChange(value: string): void {
        this.calendarIdChange.emit(value);
    }

    /** select の各行の文言。臨時は名前だけ（字下げは html） */
    optionLabel(option: CalendarOption): string {
        return option.special
            ? option.special.calendarName
            : this.calendarSummaryLabel(option.calendar);
    }

    onRouteChange(values: FilterChipValue[]): void {
        this.routeIdsChange.emit(values.map((value) => String(value)));
    }

    /** 跳ぶだけの操作なので、選んだら select を空に戻す */
    onJump(event: MatSelectChange): void {
        const hour = event.value as number | null;
        event.source.value = null;
        if (hour !== null) {
            this.jumpToHour.emit(hour);
        }
    }
}
