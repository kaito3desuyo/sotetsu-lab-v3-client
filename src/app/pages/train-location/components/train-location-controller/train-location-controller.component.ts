import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { formatCalendarSummaryLabel } from 'src/app/core/utils/format-calendar-summary-label.util';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import type { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import {
    buildCalendarOptions,
    encodeCalendarSelection,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import { sortByThroughServiceAgency } from 'src/app/shared/agencies-in-through-service-order.util';
import {
    FilterChipOption,
    FilterChipValue,
} from 'src/app/shared/filter-chips/filter-chip-option.type';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import { SegmentToggleOption } from 'src/app/shared/segment-toggle/segment-toggle-option.type';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { TrainLocationMode } from '../../stores/train-location.store';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';

/**
 * 列車位置情報の表示設定。畳まず 2 行（ユーザー判断 2026-09-26）:
 * 路線チップ（単一選択・横スクロール 1 行）と、時計＋時刻の操作（現在時刻/時刻指定・表示時刻・ダイヤ）。
 * 現在時刻では今日のダイヤに固定されるので、ダイヤは選択欄ではなく字で示す。
 */
@Component({
    selector: 'app-train-location-controller',
    templateUrl: './train-location-controller.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatFormFieldModule,
        MatSelectModule,
        DateFnsPipe,
        MatInputModule,
        FormsModule,
        FilterChipsComponent,
        SegmentToggleComponent,
        LazyOptionsDirective,
    ],
})
export class TrainLocationControllerComponent {
    /** 現在時刻/時刻指定 全幅2セグメントトグルの選択肢（98 G0-3・mockup-09） */
    readonly modeOptions: readonly [SegmentToggleOption, SegmentToggleOption] =
        [
            { value: 'now', label: '現在時刻' },
            { value: 'specified', label: '時刻指定' },
        ];

    readonly #calendarListState = inject(CalendarListState);
    readonly #routeStationListState = inject(RouteStationListState);
    readonly #agencyListState = inject(AgencyListState);

    readonly calendarId = input<string | null>(null);
    /** 選んでいる臨時ダイヤ（定期なら null） */
    readonly specialId = input<string | null>(null);
    /** ダイヤの欄に定期の下に並べる臨時ダイヤ */
    readonly specials = input<SpecialCalendarDetailsDto[]>([]);
    readonly selectedRouteId = input<string | null>(null);
    readonly mode = input<TrainLocationMode>('now');
    readonly clockText = input<string>('--:--:--');
    readonly timeInputValue = input<string>('00:00');

    /** 選んだ行の値（定期は `P`、臨時は `P:S`。`encodeCalendarSelection`） */
    readonly calendarIdChange = output<string>();
    readonly routeIdChange = output<string>();
    readonly modeChange = output<TrainLocationMode>();
    readonly timeInputValueChange = output<string>();

    readonly calendars = this.#calendarListState.calendars;
    readonly routes = this.#routeStationListState.routeStations;
    readonly agencies = this.#agencyListState.agencies;

    readonly #agencyNameById = computed(
        () =>
            new Map(
                this.agencies().map((agency) => [
                    agency.agencyId,
                    agency.agencyName,
                ]),
            ),
    );

    readonly routeOptions = computed<FilterChipOption[]>(() => {
        const agencyNameById = this.#agencyNameById();
        // 会社のまとまりは会社チップと同じ「相鉄と直通を始めた順」（会社の中は系統順のまま）
        return sortByThroughServiceAgency(
            this.routes(),
            (route) => route.agencyId,
            this.agencies(),
        ).map((route) => ({
            value: route.routeId,
            label: route.routeName ?? '',
            // 会社名でグルーピング表示する（相鉄 / JR東日本 / 東急 …）
            group: route.agencyId
                ? (agencyNameById.get(route.agencyId) ?? undefined)
                : undefined,
        }));
    });
    readonly selectedRouteIdValue = computed<FilterChipValue[]>(() => {
        const id = this.selectedRouteId();
        return id ? [id] : [];
    });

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
    /** 現在時刻のときは字で示すダイヤ（例 2026/3/14改正 土休日）。臨時なら名前が続く */
    readonly calendarLabel = computed(() => {
        const option = this.selectedOption();
        if (!option) return '';
        const label = formatCalendarSummaryLabel(option.calendar);
        return option.special
            ? `${label} ${option.special.calendarName}`
            : label;
    });

    onCalendarChange(value: string): void {
        this.calendarIdChange.emit(value);
    }

    onModeChange(mode: FilterChipValue): void {
        this.modeChange.emit(mode as TrainLocationMode);
    }

    onTimeInputChange(value: string): void {
        this.timeInputValueChange.emit(value);
    }

    /** 時刻の選択画面を開く。`showPicker()` が無い・開けないブラウザでは何もしない */
    openTimePicker(input: HTMLInputElement): void {
        if (typeof input.showPicker !== 'function') return;
        try {
            input.showPicker();
        } catch {
            // 既に開いている・押した操作の外から呼ばれたなど。開けなくても入力はできる
        }
    }

    onRouteChange(values: FilterChipValue[]): void {
        const routeId = values[0];
        if (routeId !== undefined) {
            this.routeIdChange.emit(String(routeId));
        }
    }
}
