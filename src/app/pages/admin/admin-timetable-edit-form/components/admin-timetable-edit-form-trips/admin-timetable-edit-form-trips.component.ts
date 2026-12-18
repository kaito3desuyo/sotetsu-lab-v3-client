import { BreakpointObserver, Breakpoints } from '@angular/cdk/layout';

import {
    ChangeDetectionStrategy,
    ChangeDetectorRef,
    Component,
    computed,
    effect,
    inject,
    input,
    output,
    signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
    FormArray,
    FormBuilder,
    FormsModule,
    ReactiveFormsModule,
} from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import {
    MatSlideToggleChange,
    MatSlideToggleModule,
} from '@angular/material/slide-toggle';
import { MatTooltipModule } from '@angular/material/tooltip';
import { map } from 'rxjs/operators';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { RouteDetailsDto } from 'src/app/libs/route/usecase/dtos/route-details.dto';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { TripBlockDetailsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { tripDirectionLabel } from 'src/app/libs/trip/usecase/constants/trip.constant';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { CreateTripDto } from 'src/app/libs/trip/usecase/dtos/create-trip.dto';
import { ReplaceTripDto } from 'src/app/libs/trip/usecase/dtos/replace-trip.dto';
import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { AppButtonComponent } from 'src/app/shared/app-button/app-button.component';
import { CalendarBandComponent } from 'src/app/shared/calendar-band/calendar-band.component';
import { CollapsiblePanelComponent } from 'src/app/shared/collapsible-panel/collapsible-panel.component';
import {
    FilterChipOption,
    FilterChipValue,
} from 'src/app/shared/filter-chips/filter-chip-option.type';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import {
    IAdminTimetableEditForm,
    IAdminTimetableEditFormTrip,
    IAdminTimetableEditFormTripValue,
    IAdminTimetableEditFormTripTime,
} from '../../interfaces/admin-timetable-edit-form.interface';
import { EAdminTimetableEditFormMode } from '../../enums/admin-timetable-edit-form.enum';
import {
    buildCopySourceGroups,
    filterCopySourceGroups,
} from '../../utils/admin-timetable-edit-form-copy-source.util';
import { offsetTimeString } from '../../utils/admin-timetable-edit-form-offset.util';
import { toTripDtos } from '../../utils/admin-timetable-edit-form-to-trip-dtos.util';
import {
    buildTripFormGroup,
    isEditableSegment,
} from '../../utils/admin-timetable-edit-form-trip-form.util';
import { AdminTimetableEditFormGridComponent } from '../admin-timetable-edit-form-grid/admin-timetable-edit-form-grid.component';

@Component({
    selector: 'app-admin-timetable-edit-form-trips',
    templateUrl: './admin-timetable-edit-form-trips.component.html',
    styleUrl: './admin-timetable-edit-form-trips.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        FormsModule,
        MatFormFieldModule,
        MatInputModule,
        MatSelectModule,
        MatButtonModule,
        MatAutocompleteModule,
        MatSlideToggleModule,
        MatTooltipModule,
        MatIconModule,
        FilterChipsComponent,
        CollapsiblePanelComponent,
        AppButtonComponent,
        CalendarBandComponent,
        AdminTimetableEditFormGridComponent,
    ],
})
export class AdminTimetableEditFormTripsComponent {
    readonly #cd = inject(ChangeDetectorRef);
    readonly #fb = inject(FormBuilder);
    readonly #breakpointObserver = inject(BreakpointObserver);

    readonly modeEnum = EAdminTimetableEditFormMode;
    readonly tripDirectionEnum = ETripDirection;
    readonly tripDirectionLabel = tripDirectionLabel;

    /** 列車個別保存モードの説明の全文（ⓘ のツールチップ。以前の 4 行の説明を削らずに移した） */
    readonly saveTripsIndividuallyHelp =
        '既定では、複数入力した列車を分割・併合・直通のある列車群として 1 つのグループに割り当てます。' +
        '途中駅で方向は変わらず、列車番号や種別が変わる場合に使います。' +
        '分割・併合・直通のない列車を複数同時に保存する（グループを作らず、列車ごとに 1 つのグループを割り当てる）場合は ON にします。';

    readonly form: IAdminTimetableEditForm = this.#fb.group({
        trips: this.#fb.array<IAdminTimetableEditFormTrip>([]),
    });

    get tripsForm(): FormArray<IAdminTimetableEditFormTrip> {
        return this.form.get('trips') as FormArray<IAdminTimetableEditFormTrip>;
    }

    readonly serviceId = input.required<string>();
    readonly calendarId = input.required<string>();
    readonly calendar = input<CalendarDetailsDto | null>(null);
    readonly mode = input.required<EAdminTimetableEditFormMode>();
    readonly tripDirection = input<ETripDirection | null>(null);
    readonly stations = input.required<StationDetailsDto[]>();
    readonly visibleStationIds = input<string[]>([]);
    readonly routes = input<RouteDetailsDto[]>([]);
    readonly selectedRouteIds = input<string[]>([]);
    readonly operations = input.required<OperationDetailsDto[]>();
    readonly tripClasses = input.required<TripClassDetailsDto[]>();
    readonly trips = input<TripDetailsDto[]>([]);
    readonly copySourceCandidates = input<TripBlockDetailsDto[]>([]);
    /** 臨時のダイヤのコピー元を探す親の定期ダイヤ（2 つ以上のとき選ばせる） */
    readonly copySourceCalendars = input<CalendarDetailsDto[]>([]);
    readonly copySourceCalendarId = input<string | null>(null);
    /** 運番の欄で扱える運用の id。無ければ、どの割り当ても扱う */
    readonly editableOperationIds = input<string[] | null>(null);
    readonly operationCalendarId = input<string | null>(null);
    readonly selectedTripBlockId = input<string | null>(null);
    readonly lastSubmittedAt = input<number | null>(null);
    readonly restoreTrips = input<IAdminTimetableEditFormTripValue[] | null>(
        null,
    );

    readonly clickSubmit = output<CreateTripDto[] | ReplaceTripDto[]>();
    readonly toggleIsSaveTripsIndividually = output<MatSlideToggleChange>();
    readonly selectedRouteIdsChange = output<FilterChipValue[]>();
    readonly selectCopySource = output<string>();
    readonly selectCopySourceCalendar = output<string>();
    readonly formValueChange = output<unknown[]>();
    readonly restored = output<void>();
    /** G9: 「下書き保存」明示クリック（自動保存に加えてユーザーへの確認手段） */
    readonly saveDraftClick = output<void>();

    readonly offsetMinutes = signal<number>(0);
    readonly currentTripIndex = signal<number>(0);
    /** 列車の数（FormArray の増減を signal にする。form.valueChanges で更新） */
    readonly tripCount = signal<number>(0);

    /** 600px 未満はスマホの配置（1 列車ずつ）。片方の配置だけを描く */
    readonly isCompact = toSignal(
        this.#breakpointObserver
            .observe(Breakpoints.XSmall)
            .pipe(map((state) => state.matches)),
        { initialValue: false },
    );

    readonly shownTripIndexes = computed(() => {
        const count = this.tripCount();
        if (count === 0) return [];
        if (this.isCompact()) {
            return [Math.min(this.currentTripIndex(), count - 1)];
        }
        return Array.from({ length: count }, (_, i) => i);
    });

    readonly visibleStations = computed(() => {
        const visibleIds = new Set(this.visibleStationIds());
        return this.stations().filter((s) => visibleIds.has(s.stationId));
    });

    readonly routeOptions = computed<FilterChipOption[]>(() =>
        this.routes().map((route) => ({
            value: route.routeId,
            label: route.routeName ?? route.routeNickName ?? route.routeId,
        })),
    );

    /** コピー元の絞り込みに打った文字 */
    readonly copySourceQuery = signal('');

    readonly #copySourceGroups = computed(() =>
        buildCopySourceGroups(
            this.copySourceCandidates(),
            this.tripClasses(),
            this.stations(),
        ),
    );

    /** コピー元の候補。種別ごとにまとめ、打った文字で絞り込む */
    readonly copySourceGroups = computed(() =>
        filterCopySourceGroups(
            this.#copySourceGroups(),
            this.copySourceQuery(),
        ),
    );

    readonly isVisibleToggleThatSaveTripsIndividually = computed(() => {
        const mode = this.mode();
        return mode !== EAdminTimetableEditFormMode.UPDATE;
    });

    readonly isCopyMode = computed(
        () => this.mode() === EAdminTimetableEditFormMode.COPY,
    );

    /**
     * G9: 初期値取り込みブロック（既存列車からコピー + 一括オフセット）の表示可否。
     * UPDATE 以外（ADD/COPY）で表示する。
     */
    readonly isInitialValueBlockVisible = computed(
        () => this.mode() !== EAdminTimetableEditFormMode.UPDATE,
    );

    /** 保存ボタンのモード別ラベル */
    readonly submitButtonLabel = computed(() =>
        this.mode() === EAdminTimetableEditFormMode.UPDATE
            ? '更新する'
            : '登録する',
    );

    /** G9: 路線チップ折り畳み時のヘッダー要約（全部選んでいるときも、何も選んでいない＝全部出すときも「全路線」） */
    readonly routeFilterSummary = computed(() => {
        const options = this.routeOptions();
        const selected = this.selectedRouteIds();
        if (
            !options.length ||
            selected.length === 0 ||
            selected.length === options.length
        ) {
            return '全路線';
        }
        const selectedSet = new Set<FilterChipValue>(selected);
        return options
            .filter((o) => selectedSet.has(o.value))
            .map((o) => o.label)
            .join('、');
    });

    /** G9: 初期値取り込みブロックのプリフィル説明行に使うコピー元ラベル */
    readonly selectedCopySourceLabel = computed(() => {
        const blockId = this.selectedTripBlockId();
        if (!blockId) return null;

        const option = this.#copySourceGroups()
            .flatMap((g) => g.options)
            .find((o) => o.tripBlockId === blockId);
        return option?.label ?? null;
    });

    constructor() {
        effect(() => {
            // 依存トラッキングのため必ず読む
            this.serviceId();
            this.calendarId();
            this.mode();
            this.tripDirection();
            this.stations();
            this.trips();
            this.editableOperationIds();

            this.#formInitialize();
        });

        effect(() => {
            const submittedAt = this.lastSubmittedAt();
            if (submittedAt === null || submittedAt === undefined) return;

            if (this.mode() !== EAdminTimetableEditFormMode.UPDATE) {
                this.#formInitialize();
            }
        });

        effect(() => {
            const trips = this.restoreTrips();
            if (!trips) return;

            this.#loadDraftTrips(trips);
            this.currentTripIndex.set(0);
            this.restored.emit();
        });

        this.form.valueChanges.subscribe(() => {
            this.tripCount.set(this.tripsForm.length);
            if (!this.form.dirty) return;
            this.formValueChange.emit(this.tripsForm.getRawValue());
        });
    }

    onRouteFilterChange(values: FilterChipValue[]): void {
        this.selectedRouteIdsChange.emit(values);
    }

    /** 選んだあとは入力欄を空に戻す（選んだ列車はその下の「コピー元:」に出る） */
    readonly clearCopySourceInput = (): string => '';

    onCopySourceChange(tripBlockId: string): void {
        this.selectCopySource.emit(tripBlockId);
    }

    onCopySourceCalendarChange(calendarId: string): void {
        this.selectCopySourceCalendar.emit(calendarId);
    }

    onApplyOffset(): void {
        const minutes = this.offsetMinutes();
        if (!minutes) return;

        for (const tripForm of this.tripsForm.controls) {
            const timesForm = tripForm.get(
                'times',
            ) as FormArray<IAdminTimetableEditFormTripTime>;

            for (const timeForm of timesForm.controls) {
                const arrivalTime = timeForm.controls.arrivalTime.value;
                const departureTime = timeForm.controls.departureTime.value;

                timeForm.patchValue({
                    arrivalTime: offsetTimeString(arrivalTime, minutes),
                    departureTime: offsetTimeString(departureTime, minutes),
                });
            }
        }

        this.form.markAsDirty();
    }

    onPrevTrip(): void {
        this.currentTripIndex.update((i) => Math.max(0, i - 1));
    }

    onNextTrip(): void {
        this.currentTripIndex.update((i) =>
            Math.min(this.tripsForm.controls.length - 1, i + 1),
        );
    }

    /** G9: 「下書き保存」。自動保存（valueChanges 購読）に加え明示トリガーを提供する。 */
    onClickSaveDraft(): void {
        this.formValueChange.emit(this.tripsForm.getRawValue());
        this.saveDraftClick.emit();
    }

    #loadTrips(trips: TripDetailsDto[]): void {
        this.#clearTripsForm();

        for (const trip of trips) {
            this.#add(trip);
        }

        this.#cd.markForCheck();
    }

    /**
     * 下書き（フォームの値そのもの）を戻す。API の列車の形に読み替えると
     * 停・通過や時刻の書式が崩れるので、空のフォームに駅 id で合わせて流し込む。
     */
    #loadDraftTrips(trips: IAdminTimetableEditFormTripValue[]): void {
        this.#clearTripsForm();

        for (const trip of trips) {
            const tripForm = this.#generateTripFormGroup();
            tripForm.patchValue({
                ...trip,
                times: this.stations().map(
                    (station) =>
                        trip.times?.find(
                            (time) => time.stationId === station.stationId,
                        ) ?? {},
                ),
            });
            this.#restoreSegments(tripForm, trip);
            this.tripsForm.push(tripForm);
        }

        this.#cd.markForCheck();
    }

    /**
     * 古い下書きは元の区間を持たない。そのまま保存すると区間が作り直され、つながりが消えるので、
     * 読み込んだ同じ tripId の列車から戻す。区間が 2 つ以上なら運番は変えられない
     */
    #restoreSegments(
        tripForm: IAdminTimetableEditFormTrip,
        draft: IAdminTimetableEditFormTripValue,
    ): void {
        // 下書きの印は信じない。今開いているダイヤの運用で、扱える割り当てを付け直す
        const editableIds = this.#editableOperationIdSet();
        if (editableIds) {
            const draftEditableKeys = (draft.tripOperationLists ?? [])
                .filter(isEditableSegment)
                .map((o) => o.id ?? o.operationId);
            const segments = tripForm.controls.tripOperationLists.value.map(
                ({ editable: _editable, ...segment }) =>
                    editableIds.has(segment.operationId)
                        ? segment
                        : { ...segment, editable: false },
            );
            tripForm.controls.tripOperationLists.setValue(segments);
            const editable = segments.filter(isEditableSegment);
            const editableKeys = editable.map((o) => o.id ?? o.operationId);
            // 扱える区間の組が下書きと変わったときだけ「次の運用」を付け直す。
            // 変わっていなければ、利用者が選び直した下書きの値を残す
            const sameSegments =
                draftEditableKeys.length === editableKeys.length &&
                editableKeys.every((key) => draftEditableKeys.includes(key));
            if (!sameSegments) {
                tripForm.controls.nextTripOperationListId.setValue(
                    editable.length === 1
                        ? (editable[0].nextTripOperationListId ?? null)
                        : null,
                );
            }
        }

        if (
            this.mode() === EAdminTimetableEditFormMode.UPDATE &&
            draft.tripId &&
            !draft.tripOperationLists?.length
        ) {
            const source = this.trips().find((o) => o.tripId === draft.tripId);
            if (source) {
                const original = this.#generateTripFormGroup(source);
                tripForm.patchValue({
                    tripOperationLists:
                        original.controls.tripOperationLists.value,
                    nextTripOperationListId:
                        original.controls.nextTripOperationListId.value,
                });
            }
        }

        if (
            tripForm.controls.tripOperationLists.value.filter(isEditableSegment)
                .length > 1
        ) {
            tripForm.controls.operationId.disable();
        }
    }

    #editableOperationIdSet(): ReadonlySet<string> | undefined {
        const ids = this.editableOperationIds();
        return ids ? new Set(ids) : undefined;
    }

    #generateTripFormGroup(trip?: TripDetailsDto): IAdminTimetableEditFormTrip {
        return buildTripFormGroup({
            fb: this.#fb,
            stations: this.stations(),
            serviceId: this.serviceId(),
            calendarId: this.calendarId(),
            tripDirection: this.tripDirection(),
            mode: this.mode(),
            trip,
            editableOperationIds: this.#editableOperationIdSet(),
        });
    }

    #add(trip?: TripDetailsDto): void {
        this.tripsForm.push(this.#generateTripFormGroup(trip));
    }

    #remove(index: number): void {
        this.tripsForm.removeAt(index);

        if (this.currentTripIndex() >= this.tripsForm.controls.length) {
            this.currentTripIndex.set(
                Math.max(0, this.tripsForm.controls.length - 1),
            );
        }
    }

    #clearTripsForm(): void {
        this.tripsForm.clear();
    }

    #formInitialize(): void {
        this.#clearTripsForm();

        // ADD/COPY/UPDATE いずれも、プリフィル対象 trips（COPY のコピー元、
        // UPDATE の編集対象、ADD で「既存列車からコピー」を選んだ場合の
        // コピー元）があれば読み込み、無ければ空の 1 件で初期化する。
        for (const trip of this.trips()) {
            this.#add(trip);
        }
        if (this.tripsForm.controls.length === 0) {
            this.#add();
        }

        this.currentTripIndex.set(0);
        this.#cd.markForCheck();
    }

    onClickAdd(): void {
        this.#add();
        // スマホは 1 列車ずつなので、足した列車へ移る
        this.currentTripIndex.set(this.tripsForm.controls.length - 1);
    }

    onClickRemove(index: number): void {
        this.#remove(index);
    }

    onClickClear(): void {
        this.#formInitialize();
    }

    onClickSubmit(): void {
        this.clickSubmit.emit(toTripDtos(this.tripsForm.value, this.mode()));
    }
}
