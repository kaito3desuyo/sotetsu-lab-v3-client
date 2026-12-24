import {
    ChangeDetectionStrategy,
    Component,
    computed,
    effect,
    ElementRef,
    inject,
    input,
    output,
    signal,
} from '@angular/core';
import { FormArray, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { merge } from 'rxjs';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { tripDirectionLabel } from 'src/app/libs/trip/usecase/constants/trip.constant';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import {
    IAdminTimetableEditFormGridCell,
    IAdminTimetableEditFormGridTimeCell,
    IAdminTimetableEditFormGridTripView,
    IAdminTimetableEditFormNextOperation,
    IAdminTimetableEditFormTrip,
    IAdminTimetableEditFormTripTime,
    AdminTimetableEditFormTimeField,
} from '../../interfaces/admin-timetable-edit-form.interface';
import { AdminTimetableEditFormNextSegmentComponent } from '../admin-timetable-edit-form-next-segment/admin-timetable-edit-form-next-segment.component';
import { EAdminTimetableEditFormStopType } from '../../enums/admin-timetable-edit-form.enum';
import {
    findEndpointIndexes,
    findTimeOrderErrors,
    nextStopType,
    timetableEditFormStopTypeMark,
    timetableEditFormTimeFieldLabel,
} from '../../utils/admin-timetable-edit-form-grid.util';
import {
    buildRouteReachability,
    findRouteErrors,
} from '../../utils/admin-timetable-edit-form-route.util';
import { isEditableSegment } from '../../utils/admin-timetable-edit-form-trip-form.util';
import {
    isGroupShownByDefault,
    OperationOptionGroup,
} from '../../utils/operation-option-groups.util';
import {
    describeSelectedOperationItems,
    describeSelectedOperations,
    selectedOperationIdSet,
    selectedOperationLabels,
} from '../../utils/operation-option-label.util';
import {
    normalizeTimeDigits,
    toEditDigits,
} from '../../utils/admin-timetable-edit-form-time-input.util';

/** キーと移動量（行, 欄） */
const GRID_MOVES: Readonly<Record<string, readonly [number, number]>> = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    Enter: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
};

/**
 * 列車情報の時刻の格子。Material 部品の例外（docs/design.md「入力の格子」）。
 * 打ち込みの速さと重さのため、時刻と停車種別のセルは素の input / button で組む。
 * 値は親の Reactive Forms（tripsForm）にそのまま結ぶ。
 */
@Component({
    selector: 'app-admin-timetable-edit-form-grid',
    templateUrl: './admin-timetable-edit-form-grid.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'tw-block' },
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        MatCheckboxModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
        MatSelectModule,
        AdminTimetableEditFormNextSegmentComponent,
    ],
})
export class AdminTimetableEditFormGridComponent {
    readonly #host = inject<ElementRef<HTMLElement>>(ElementRef);

    readonly tripsForm =
        input.required<FormArray<IAdminTimetableEditFormTrip>>();
    readonly stations = input.required<StationDetailsDto[]>();
    readonly visibleStations = input.required<StationDetailsDto[]>();
    readonly tripIndexes = input.required<number[]>();
    readonly compact = input<boolean>(false);
    /** 運用番号の欄の選択肢。ダイヤごとの見出しのまとまり */
    readonly operationGroups = input<OperationOptionGroup[]>([]);
    readonly tripClasses = input<TripClassDetailsDto[]>([]);

    /**
     * 選択肢の一覧の幅。393px でも臨時ダイヤの名前が 2 行以内に収まる。
     * 狭い画面では一覧が欄の右端に揃うため、左に余白が残る幅（72px 引き）にして、左端からはみ出させない
     */
    readonly operationPanelWidth = 'min(24rem, calc(100vw - 72px))';

    /** 「ほかの臨時ダイヤも出す」を押したか */
    readonly showsAllGroups = signal(false);

    readonly addTrip = output<void>();
    readonly removeTrip = output<number>();

    readonly stopTypeEnum = EAdminTimetableEditFormStopType;

    /** フォームの値・状態が変わるたびに進める（computed の再計算の合図） */
    readonly #revision = signal(0);

    /**
     * フォーカスのある行（列車・駅）。始発の着・終着の発はこの行の間だけ打てる。
     * 上から順に打つと最後に打った駅が毎回終着になり、その発が打てなくなるため
     */
    readonly #activeRow = signal<{
        tripIndex: number;
        timeIndex: number;
    } | null>(null);

    readonly rowHeightClass = computed(() =>
        this.compact() ? 'tw-h-10' : 'tw-h-7',
    );

    readonly #stationIndexes = computed(
        () => new Map(this.stations().map((s, i) => [s.stationId, i])),
    );

    readonly #canReach = computed(() =>
        buildRouteReachability(this.stations()),
    );

    readonly #tripClassMap = computed(
        () => new Map(this.tripClasses().map((tc) => [tc.tripClassId, tc])),
    );

    readonly tripViews = computed<IAdminTimetableEditFormGridTripView[]>(() => {
        this.#revision();
        this.#activeRow();
        const form = this.tripsForm();
        const stations = this.stations();

        return form.controls.map((tripForm, tripIndex) =>
            this.#buildTripView(tripForm, tripIndex, stations),
        );
    });

    readonly columns = computed(() => {
        const views = this.tripViews();
        // 駅が差し替わった直後は、フォームが作り直されるまで描かない
        const stationCount = this.stations().length;
        return this.tripIndexes()
            .map((i) => views[i])
            .filter(
                (view) =>
                    !!view &&
                    (view.tripForm.get('times') as FormArray).length ===
                        stationCount,
            );
    });

    /** 今日（4 時区切りの鉄道の日） */
    readonly #today = railwayDateKey();

    /** 見出しを出すまとまり。既定で出さない臨時は、ボタンで出すまで隠す */
    readonly visibleOperationGroups = computed(() => {
        const groups = this.operationGroups();
        if (this.showsAllGroups()) return groups;
        const selected = selectedOperationIdSet(
            this.tripViews().map((view) => view.tripForm),
        );
        return groups.filter((g) =>
            isGroupShownByDefault(g, this.#today, selected),
        );
    });

    /** 隠している臨時のまとまりの数 */
    readonly hiddenOperationGroupCount = computed(() =>
        this.showsAllGroups()
            ? 0
            : this.operationGroups().length -
              this.visibleOperationGroups().length,
    );

    /** 「次の運用」の行を出すか（選んだ運番のうち、区間が 0 か 1 の運番がひとつでもあれば） */
    readonly showsNextSegmentRow = computed(() =>
        this.columns().some((col) => col.nextOperations.length > 0),
    );

    readonly messages = computed(() =>
        this.tripViews().flatMap((view) => view.messages),
    );

    constructor() {
        effect((onCleanup) => {
            const form = this.tripsForm();
            const subscription = merge(
                form.valueChanges,
                form.statusChanges,
            ).subscribe(() => this.#revision.update((v) => v + 1));
            this.#revision.update((v) => v + 1);
            onCleanup(() => subscription.unsubscribe());
        });
    }

    onShowAllGroups(): void {
        this.showsAllGroups.set(true);
    }

    onToggleStopType(
        tripForm: IAdminTimetableEditFormTrip,
        timeIndex: number,
    ): void {
        const control = this.#timeForm(tripForm, timeIndex).controls.stopType;
        control.markAsDirty();
        control.setValue(nextStopType(control.value));
    }

    onRowFocus(tripIndex: number, timeIndex: number): void {
        this.#activeRow.set({ tripIndex, timeIndex });
    }

    onRowBlur(): void {
        // 行の中で欄を移るときは blur の直後に focus が来て入れ直す
        this.#activeRow.set(null);
    }

    onTimeFocus(event: FocusEvent, tripIndex: number, timeIndex: number): void {
        this.onRowFocus(tripIndex, timeIndex);
        const el = event.target as HTMLInputElement;
        el.value = toEditDigits(el.value);
        el.select();
    }

    onTimeInput(event: Event): void {
        const el = event.target as HTMLInputElement;
        el.value = el.value.replace(/\D/g, '').slice(0, 4);
    }

    onTimeBlur(
        event: FocusEvent,
        tripForm: IAdminTimetableEditFormTrip,
        timeIndex: number,
        field: AdminTimetableEditFormTimeField,
        shown: string | null,
    ): void {
        this.onRowBlur();
        const el = event.target as HTMLInputElement;
        const timeForm = this.#timeForm(tripForm, timeIndex);
        const control = timeForm.controls[field];
        const next = normalizeTimeDigits(el.value);

        if (next === undefined) {
            // 灰色のセルの control には保存で捨てる古い値が残りうるので、見えていた値に戻す
            el.value = shown ?? '';
            return;
        }

        el.value = next ?? '';

        // ‖ の駅に時刻を打つと停にする。‖ の control には保存で捨てられる古い値が
        // 残っていることがあるので、値の比較より先に判定する
        const stopType = timeForm.controls.stopType;
        if (
            next !== null &&
            stopType.value === EAdminTimetableEditFormStopType.NOT_GOING_THROUGH
        ) {
            stopType.markAsDirty();
            stopType.setValue(EAdminTimetableEditFormStopType.STOP);
        }

        if (next === (control.value || null)) return;

        // 下書き保存は form.dirty のときだけ走るので、setValue より先に dirty にする
        control.markAsDirty();
        control.setValue(next);
    }

    onGridKeydown(event: KeyboardEvent): void {
        const el = event.target as HTMLElement;
        const move = GRID_MOVES[event.key];
        if (!move || el.dataset['row'] === undefined) return;

        event.preventDefault();
        let row = Number(el.dataset['row']);
        let col = Number(el.dataset['col']);

        for (;;) {
            row += move[0];
            col += move[1];
            const next = this.#host.nativeElement.querySelector<
                HTMLInputElement | HTMLButtonElement
            >(`[data-row="${row}"][data-col="${col}"]`);
            if (!next) return;
            if (!next.disabled) {
                next.focus();
                return;
            }
        }
    }

    #timeForm(
        tripForm: IAdminTimetableEditFormTrip,
        timeIndex: number,
    ): IAdminTimetableEditFormTripTime {
        return (
            tripForm.get('times') as FormArray<IAdminTimetableEditFormTripTime>
        ).at(timeIndex);
    }

    #buildTripView(
        tripForm: IAdminTimetableEditFormTrip,
        tripIndex: number,
        stations: StationDetailsDto[],
    ): IAdminTimetableEditFormGridTripView {
        const timesForm = tripForm.get(
            'times',
        ) as FormArray<IAdminTimetableEditFormTripTime>;
        const times = timesForm.getRawValue();
        const tripNumber =
            tripForm.controls.tripNumber.value || `${tripIndex + 1}本目`;
        const { first, last } = findEndpointIndexes(times);
        const disablesEndpoints = first !== last;
        const errors = findTimeOrderErrors(times);
        const errorKeys = new Set(errors.map((e) => `${e.index}:${e.field}`));
        const routeErrors = findRouteErrors(times, this.#canReach());
        const routeErrorIndexes = new Set(
            routeErrors.flatMap((e) => [e.index, e.prevIndex]),
        );
        const active = this.#activeRow();
        const activeTimeIndex =
            active?.tripIndex === tripIndex ? active.timeIndex : null;
        const stationIndexes = this.#stationIndexes();

        const cells = this.visibleStations()
            .map((station) => {
                const timeIndex = stationIndexes.get(station.stationId);
                if (timeIndex === undefined) return null;
                const time = times[timeIndex];
                if (!time) return null;

                const notGoing =
                    time.stopType ===
                    EAdminTimetableEditFormStopType.NOT_GOING_THROUGH;
                const mark =
                    timetableEditFormStopTypeMark.get(time.stopType) ?? '';
                const timeCell = (
                    field: AdminTimetableEditFormTimeField,
                    endpointIndex: number | null,
                ): IAdminTimetableEditFormGridTimeCell => {
                    const disabled =
                        disablesEndpoints &&
                        timeIndex === endpointIndex &&
                        timeIndex !== activeTimeIndex;
                    const muted = disabled || notGoing;
                    return {
                        value: muted ? null : (time[field] ?? ''),
                        disabled,
                        muted,
                        error: errorKeys.has(`${timeIndex}:${field}`),
                        label: `${tripNumber} ${station.stationName} ${timetableEditFormTimeFieldLabel.get(field)}`,
                    };
                };

                return {
                    timeIndex,
                    stopType: time.stopType,
                    mark,
                    label: `${tripNumber} ${station.stationName} 停車種別 ${mark}`,
                    routeError: routeErrorIndexes.has(timeIndex),
                    arrivalTime: timeCell('arrivalTime', first),
                    departureTime: timeCell('departureTime', last),
                } satisfies IAdminTimetableEditFormGridCell;
            })
            .filter((cell): cell is IAdminTimetableEditFormGridCell => !!cell);

        const messages = errors.map(
            (e) =>
                `${tripNumber}: ${stations[e.index]?.stationName}の${timetableEditFormTimeFieldLabel.get(e.field)}（${e.time}）が${stations[e.prevIndex]?.stationName}（${e.prevTime}）より早くなっています`,
        );
        const direction = tripDirectionLabel.get(
            tripForm.controls.tripDirection.value,
        );
        messages.push(
            ...routeErrors.map(
                (e) =>
                    `${tripNumber}: ${stations[e.prevIndex]?.stationName}から${stations[e.index]?.stationName}へは${direction}で移動できません（分岐をまたいでいます）`,
            ),
        );
        if (
            timesForm.dirty &&
            timesForm.hasError(
                'stopsStationCountShouldBeGreaterAndEqualThanTwo',
            )
        ) {
            messages.push(`${tripNumber}: 停車駅が 2 つ以上必要です`);
        }

        const operationLabel = describeSelectedOperations(
            tripForm.controls.operationIds.value,
            this.operationGroups(),
            this.#today,
        );

        const operationLabelItems = describeSelectedOperationItems(
            tripForm.controls.operationIds.value,
            this.operationGroups(),
            this.#today,
        );

        return {
            tripIndex,
            tripForm,
            operationLabel,
            operationLabelItems,
            nextOperations: this.#buildNextOperations(
                tripForm,
                times,
                last === null ? null : (stations[last]?.stationId ?? null),
                last === null || first === last
                    ? null
                    : times[last]?.arrivalTime || null,
            ),
            tripNumber,
            destination:
                last === null ? '' : (stations[last]?.stationName ?? ''),
            endStationId:
                last === null ? null : (stations[last]?.stationId ?? null),
            endArrivalTime:
                last === null || first === last
                    ? null
                    : times[last]?.arrivalTime || null,
            tripClass: this.#tripClassMap().get(
                tripForm.controls.tripClassId.value,
            ),
            cells,
            messages,
        };
    }

    /**
     * 「次の運用」を選ぶ運番。選んだ運番のうち、区間が 0 か 1 つのもの。
     * 駅と到着時刻は、新しい運番は終着駅、途中で交代する運番はその区間の終わりの駅
     */
    #buildNextOperations(
        tripForm: IAdminTimetableEditFormTrip,
        times: { stationId: string; arrivalTime: string | null }[],
        endStationId: string | null,
        endArrivalTime: string | null,
    ): IAdminTimetableEditFormNextOperation[] {
        const segments =
            tripForm.controls.tripOperationLists.value.filter(
                isEditableSegment,
            );
        const result: IAdminTimetableEditFormNextOperation[] = [];
        // 閉じた欄と同じ決まりで、同じ運番号が重なるときは運転日を添える
        for (const selected of selectedOperationLabels(
            tripForm.controls.operationIds.value,
            this.operationGroups(),
            this.#today,
        )) {
            const own = segments.filter(
                (o) => o.operationId === selected.operationId,
            );
            if (own.length > 1) continue;
            const partial = own[0]?.spansTrip === false && own[0].endStationId;
            result.push({
                operationId: selected.operationId,
                operationNumber: selected.label,
                calendarId: selected.calendarId,
                stationId: partial ? own[0].endStationId! : endStationId,
                arrivalTime: partial
                    ? (times.find((t) => t.stationId === own[0].endStationId)
                          ?.arrivalTime ?? null)
                    : endArrivalTime,
            });
        }
        return result;
    }
}
