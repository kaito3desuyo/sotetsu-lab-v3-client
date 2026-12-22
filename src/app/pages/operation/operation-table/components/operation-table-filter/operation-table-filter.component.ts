import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    output,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { NgTemplateOutlet } from '@angular/common';
import { MatSelectModule } from '@angular/material/select';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import {
    buildCalendarOptions,
    CalendarSelection,
    decodeCalendarSelection,
    encodeCalendarSelection,
    isSameCalendarSelection,
} from 'src/app/shared/calendar-selection/calendar-selection.util';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import {
    FilterChipOption,
    FilterChipValue,
} from 'src/app/shared/filter-chips/filter-chip-option.type';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import { OperationTableStore } from '../../stores/operation-table.store';
import { operationGroupOptions } from 'src/app/shared/operation-group.util';
import { SkeletonChipsComponent } from 'src/app/shared/skeleton/skeleton-chips.component';
import { TodayCalendarButtonComponent } from 'src/app/shared/today-calendar-button/today-calendar-button.component';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';

/**
 * 運用表: ダイヤ select（常設・変更で calendar_id を差し替えて再取得）+
 * 運用群チップ絞り込み（B4）。モック 03 にあった「運用番号へジャンプ」select は
 * 2026-09-25 に外した（本番に無い機能で、運用群チップで十分に絞れるため）。
 *
 * チップ選択はカード単位の表示/非表示のみに使う（データ再取得しない）。
 * 永続化は OperationTableStore の withSettingsStorage（key: 'OperationTableStore'）に
 * 委譲する。リアルタイム運用情報ページ（OperationRealTimeStore）とは独立したキー。
 */
@Component({
    selector: 'app-operation-table-filter',
    templateUrl: './operation-table-filter.component.html',
    styleUrl: './operation-table-filter.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatFormFieldModule,
        MatSelectModule,
        NgTemplateOutlet,
        DateFnsPipe,
        FilterChipsComponent,
        SkeletonChipsComponent,
        TodayCalendarButtonComponent,
        LazyOptionsDirective,
    ],
})
export class OperationTableFilterComponent {
    readonly #store = inject(OperationTableStore);

    readonly operationTrips = input.required<OperationTripsDto[]>();
    readonly calendars = input.required<CalendarDetailsDto[]>();
    readonly calendarId = input<string | null>(null);
    /** 臨時ダイヤの一覧。欄では親の定期ダイヤの下に並べる */
    readonly specials = input<SpecialCalendarDetailsDto[]>([]);
    /** 選んでいる臨時ダイヤ（定期なら null） */
    readonly specialId = input<string | null>(null);

    readonly calendarChange = output<CalendarSelection>();
    /** 「今日」のボタン。移る先（臨時を含む）はページが決める */
    readonly selectToday = output<void>();

    /** 欄の並び。運用表と行路図で同じ（buildCalendarOptions） */
    readonly options = computed(() =>
        buildCalendarOptions(this.calendars(), this.specials()),
    );

    /** `mat-select` の値 */
    readonly selectedValue = computed(() => {
        const calendarId = this.calendarId();
        return calendarId === null
            ? null
            : encodeCalendarSelection({
                  calendarId,
                  specialId: this.specialId(),
              });
    });

    /** 選んでいるダイヤ。選択肢を作る前（lazy-options）の select の表示に使う。 */
    readonly selectedOption = computed(() => {
        const value = this.selectedValue();
        return this.options().find((option) => option.value === value);
    });

    readonly selectedGroupNames = this.#store.normalizedSelectedGroupNames;

    readonly hasFetchedOperationTrips = this.#store.hasFetchedOperationTrips;
    /** 運用群のチップの骨組みの幅（リアルタイムの運用群の行と同じ） */
    readonly groupSkeletonWidths = [
        'tw-w-12',
        'tw-w-12',
        'tw-w-12',
        'tw-w-12',
        'tw-w-12',
        'tw-w-14',
    ];

    /**
     * 運用群チップはリアルタイム運用情報と同じもの（ユーザー指示 2026-09-25）。
     * 群は実在する運用番号から導き、見本色を付け、休を末尾に足す。
     */
    readonly groupOptions = computed<FilterChipOption[]>(() =>
        operationGroupOptions(
            this.operationTrips().map(
                (operationTrip) => operationTrip.operation.operationNumber,
            ),
        ),
    );

    onGroupChange(values: FilterChipValue[]): void {
        this.#store.setSelectedGroupNames(values as string[]);
    }

    onCalendarChange(value: string): void {
        const selection = value ? decodeCalendarSelection(value) : null;
        if (!selection) return;
        const calendarId = this.calendarId();
        const current =
            calendarId === null
                ? null
                : { calendarId, specialId: this.specialId() };
        if (isSameCalendarSelection(selection, current)) return;
        this.calendarChange.emit(selection);
    }
}
