import { NgTemplateOutlet } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
    output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { Router } from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { TripClassChipComponent } from 'src/app/shared/trip-class-chip/trip-class-chip.component';
import { editTripCommands } from 'src/app/shared/trip-edit/trip-edit-commands';
import {
    addTripCommands,
    copyTripCommands,
} from '../../../admin-trips/utils/admin-trips-navigation.util';
import {
    formatClock,
    stationNameOf,
} from '../../../utils/admin-time-label.util';
import { RevisionDetail } from '../../stores/admin-revision-comparison.store';
import {
    REVISION_STATUS_LABELS,
    RevisionRow,
    unresolvedTrips,
} from '../../utils/revision-rows.util';
import {
    buildTimeDiffRows,
    tripAttributeDiffs,
} from '../../utils/time-diff.util';

/** 1 駅の着・発・番線。時刻は "HH:mm"、無ければ null */
interface TimeSide {
    arrival: string | null;
    departure: string | null;
    platform: string | null;
}

interface SingleLine {
    stationName: string;
    side: TimeSide;
}

interface CompareLine {
    stationName: string;
    previous: TimeSide | null;
    current: TimeSide | null;
    differs: boolean;
}

interface TrainView {
    tripId: string;
    tripNumber: string;
    tripClassName: string;
    tripClassColor: string;
    /** 運用の欄を出す（まだ新しいダイヤに無く、対象外でもない列車） */
    unresolved: boolean;
    /** 1 行（番号・状態・編集）だけで、時刻は出さない */
    lineOnly: boolean;
    statusText: string | null;
    singleLines: SingleLine[] | null;
    compareLines: CompareLine[] | null;
    attributeDiffs: string[];
    previousOperation: string | null;
    edit: unknown[] | null;
}

interface DetailView {
    trains: TrainView[];
    /** 出すはずの時刻が届いていない列車がある */
    incomplete: boolean;
}

function sideOf(time: TimeDetailsDto): TimeSide {
    return {
        arrival:
            time.arrivalTime === null ? null : formatClock(time.arrivalTime),
        departure:
            time.departureTime === null
                ? null
                : formatClock(time.departureTime),
        platform: time.stop?.stopName ?? null,
    };
}

function bySequence(times: TimeDetailsDto[]): TimeDetailsDto[] {
    return [...times].sort((a, b) => a.stopSequence - b.stopSequence);
}

/**
 * 行を開いたときの中身。時刻の確認と、「同じ」などの操作を置く。
 * 前のグループと相手のグループは全体で届くので、列車は必ず tripId で選ぶ
 */
@Component({
    selector: 'app-admin-revision-comparison-detail',
    templateUrl: './admin-revision-comparison-detail.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        NgTemplateOutlet,
        MatButtonModule,
        MatFormFieldModule,
        MatSelectModule,
        TripClassChipComponent,
    ],
})
export class AdminRevisionComparisonDetailComponent {
    readonly #router = inject(Router);
    readonly #notification = inject(NotificationService);
    readonly #stations = inject(RouteStationListState);

    readonly row = input.required<RevisionRow>();
    readonly detail = input<RevisionDetail | null>(null);
    /** 時刻を取れなかった。detail が残っていても、時刻は出さない */
    readonly detailError = input(false);
    /** 新しいダイヤ。「直して入力」「列車を追加」の行き先 */
    readonly calendarId = input<string | null>(null);
    readonly operations = input<OperationDetailsDto[]>([]);
    readonly previousOperationNumbers = input<Record<string, string>>({});
    /** 保存中か、見えている一覧が古い間は書き込みにつながる操作を止める */
    readonly disabled = input(false);

    readonly same = output<ReadonlyMap<string, string | null>>();
    readonly dismiss = output<void>();
    readonly restore = output<void>();
    readonly reload = output<void>();

    readonly #rowKey = computed(() => this.row().key);
    /**
     * 列車ごとに選んだ運用。行（key）が変わったときだけ空に戻す。
     * 書き込みのあとの取り直しで row のオブジェクトが替わっても、選びかけの運用は残す
     */
    protected readonly choices = linkedSignal<
        string,
        Record<string, string | null>
    >({ source: this.#rowKey, computation: () => ({}) });

    readonly #stationNames = computed(
        () =>
            new Map(
                this.#stations
                    .stations()
                    .map((s) => [s.stationId, s.stationName] as const),
            ),
    );

    protected readonly view = computed<DetailView | null>(() => {
        const row = this.row();
        const detail = this.detail();
        if (detail === null || detail.key !== row.key) return null;
        const names = this.#stationNames();
        const previousTrips = new Map<string, TripWithTimesDto>(
            (detail.previous?.trips ?? []).map((t) => [t.tripId, t]),
        );
        const currentTrips = new Map<string, TripWithTimesDto>(
            detail.current.flatMap((g) => g.trips).map((t) => [t.tripId, t]),
        );
        const singleLines = (times: TimeDetailsDto[]): SingleLine[] =>
            bySequence(times).map((t) => ({
                stationName: stationNameOf(names, t.stationId),
                side: sideOf(t),
            }));

        if (row.status === 'added') {
            const added = row.trip;
            const found = currentTrips.get(added.tripId);
            return {
                incomplete: found === undefined,
                trains: [
                    {
                        tripId: added.tripId,
                        tripNumber: added.tripNumber,
                        tripClassName: added.tripClassName,
                        tripClassColor: added.tripClassColor,
                        unresolved: false,
                        lineOnly: false,
                        statusText: null,
                        singleLines: found ? singleLines(found.times) : null,
                        compareLines: null,
                        attributeDiffs: [],
                        previousOperation: null,
                        edit: editTripCommands(added),
                    },
                ],
            };
        }

        const operationNumbers = this.previousOperationNumbers();
        const entered = row.status === 'same' || row.status === 'changed';
        let incomplete = false;
        const trains = row.group.trips.map((pair): TrainView => {
            const previous = previousTrips.get(pair.previous.tripId);
            const isUnresolved = pair.current === null && !pair.dismissed;
            const isEntered = pair.current !== null;
            // 時刻を出すのは、人が確かめる列車（残り・入力済みの行・対象外の行の対象外）
            const showTimes =
                isUnresolved ||
                (isEntered && entered) ||
                (pair.dismissed && row.status === 'dismissed');
            const base = {
                tripId: pair.previous.tripId,
                tripNumber: pair.previous.tripNumber,
                tripClassName: pair.previous.tripClassName,
                tripClassColor: pair.previous.tripClassColor,
                unresolved: isUnresolved,
                lineOnly: !showTimes,
                singleLines: null as SingleLine[] | null,
                compareLines: null as CompareLine[] | null,
                attributeDiffs: [] as string[],
                previousOperation: null as string | null,
                edit:
                    pair.current === null
                        ? null
                        : editTripCommands(pair.current),
            };
            if (!showTimes) {
                return {
                    ...base,
                    statusText: pair.dismissed
                        ? REVISION_STATUS_LABELS.dismissed
                        : pair.isSame === false
                          ? REVISION_STATUS_LABELS.changed
                          : REVISION_STATUS_LABELS.same,
                };
            }
            if (isUnresolved) {
                const numbers = pair.previous.operationIds
                    .map((id) => operationNumbers[id])
                    .filter((n): n is string => n !== undefined);
                base.previousOperation =
                    numbers.length === 0 ? null : numbers.join('・');
            }
            if (row.status === 'changed' && pair.current !== null) {
                const current = currentTrips.get(pair.current.tripId);
                if (previous === undefined || current === undefined) {
                    incomplete = true;
                } else {
                    base.compareLines = buildTimeDiffRows(
                        previous.times,
                        current.times,
                    ).map((r) => ({
                        stationName: stationNameOf(names, r.stationId),
                        previous: r.previous ? sideOf(r.previous) : null,
                        current: r.current ? sideOf(r.current) : null,
                        differs: r.differs,
                    }));
                    base.attributeDiffs = tripAttributeDiffs(previous, current);
                }
            } else if (previous === undefined) {
                incomplete = true;
            } else {
                base.singleLines = singleLines(previous.times);
            }
            return { ...base, statusText: null };
        });
        return { trains, incomplete };
    });

    /** 時刻が揃っているときの、出すボタン */
    protected readonly actions = computed(() => {
        const view = this.view();
        const row = this.row();
        if (this.detailError() || view === null || view.incomplete) return null;
        if (row.status === 'added') return null;
        const hasUnresolved = view.trains.some((t) => t.unresolved);
        return {
            same: hasUnresolved,
            copy: hasUnresolved && row.status === 'remaining',
            add: hasUnresolved && row.status === 'partial',
            dismiss: hasUnresolved,
            restore: row.group.trips.some((pair) => pair.dismissed),
        };
    });

    protected choice(tripId: string): string | null {
        return this.choices()[tripId] ?? null;
    }

    protected choose(tripId: string, operationId: string | null): void {
        this.choices.update((c) => ({ ...c, [tripId]: operationId }));
    }

    protected onSame(): void {
        const row = this.row();
        if (row.status === 'added') return;
        const choices = this.choices();
        this.same.emit(
            new Map(
                unresolvedTrips(row.group).map((trip) => [
                    trip.tripId,
                    choices[trip.tripId] ?? null,
                ]),
            ),
        );
    }

    #go(commands: unknown[]): void {
        notifyNavigationFailure(
            this.#router.navigate(commands),
            this.#notification,
        );
    }

    protected onCopy(): void {
        const row = this.row();
        const calendarId = this.calendarId();
        if (row.status === 'added' || !calendarId) return;
        this.#go(copyTripCommands(row.group.tripBlockId, calendarId));
    }

    protected onAdd(): void {
        const row = this.row();
        const calendarId = this.calendarId();
        if (row.status === 'added' || !calendarId) return;
        const tripDirection = row.group.trips[0]?.previous.tripDirection;
        if (tripDirection === undefined) return;
        this.#go(addTripCommands(calendarId, tripDirection));
    }

    protected onEdit(commands: unknown[]): void {
        this.#go(commands);
    }
}
