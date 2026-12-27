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
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TimeDetailsDto } from 'src/app/libs/trip/usecase/dtos/time-details.dto';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { TripClassChipComponent } from 'src/app/shared/trip-class-chip/trip-class-chip.component';
import { editTripCommands } from 'src/app/shared/trip-edit/trip-edit-commands';
import {
    EMPTY_TIME,
    formatClock,
    stationNameOf,
} from '../../../utils/admin-time-label.util';
import { RevisionDetail } from '../../stores/admin-revision-comparison.store';
import {
    REVISION_STATUS_LABELS,
    RevisionRow,
    sameStartTrips,
    unresolvedTrips,
} from '../../utils/revision-rows.util';
import {
    buildTimeDiffRows,
    TimeDiffRow,
    tripAttributeDiffs,
} from '../../utils/time-diff.util';

/** 1 駅ぶんの見える内容。着・発は "HH:mm"（日がまたぐときは「翌日」付き）、無ければ null */
interface TimeSide {
    arrival: string | null;
    departure: string | null;
    /** 通過・乗車なし・降車なし・番線など、時刻のほかの扱い */
    notes: string[];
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
    /** 違う内容の名前（「駅」「時刻」「番線」「乗降」「停車順」）。片方に駅が無いときは「駅」 */
    names: string[];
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

/** 日は 1 始まり（当日 1・翌日の 0 時過ぎ 2）。当日は何も付けない */
function dayWord(days: number | null, hasTime: boolean): string {
    if (days === null) return hasTime ? '日なし' : '';
    if (days === 1) return '';
    return days === 2 ? '翌日' : `${days}日目`;
}

/** 同じ分で秒だけが違うとき、両側に秒を出す */
function secondsDiffer(a: string | null, b: string | null): boolean {
    return (
        a !== null && b !== null && a !== b && formatClock(a) === formatClock(b)
    );
}

function clockText(
    time: string | null,
    days: number | null,
    withSeconds: boolean,
): string | null {
    if (time === null && days === null) return null;
    const clock =
        time === null
            ? EMPTY_TIME
            : withSeconds
              ? time.slice(0, 8)
              : formatClock(time);
    const day = dayWord(days, time !== null);
    return day === '' ? clock : `${day} ${clock}`;
}

/** 列車の最初と最後の停車（停車順で数える）。どの列車も始発では降車なし、終着では乗車なしになる */
interface Ends {
    first: TimeDetailsDto | undefined;
    last: TimeDetailsDto | undefined;
}

function endsOf(times: TimeDetailsDto[]): Ends {
    const sorted = bySequence(times);
    return { first: sorted[0], last: sorted[sorted.length - 1] };
}

/**
 * 乗降の扱い。ふつうの停車（0・0）は何も出さず、乗降とも 1 は全線時刻表・編集画面と同じ「通過」。
 * 始発の「降車なし」と終着の「乗車なし」はどの列車にもあるので、乗降が違う駅でなければ出さない
 */
function stopNotes(
    time: TimeDetailsDto,
    ends: Ends,
    showEnds: boolean,
): string[] {
    if (time.pickupType === 1 && time.dropoffType === 1) return ['通過'];
    const notes: string[] = [];
    if (time.pickupType !== 0 && (showEnds || time !== ends.last)) {
        notes.push(
            time.pickupType === 1 ? '乗車なし' : `乗車 ${time.pickupType}`,
        );
    }
    if (time.dropoffType !== 0 && (showEnds || time !== ends.first)) {
        notes.push(
            time.dropoffType === 1 ? '降車なし' : `降車 ${time.dropoffType}`,
        );
    }
    return notes;
}

function sideOf(
    time: TimeDetailsDto,
    ends: Ends,
    options: {
        arrivalSeconds?: boolean;
        departureSeconds?: boolean;
        showEnds?: boolean;
    } = {},
): TimeSide {
    return {
        arrival: clockText(
            time.arrivalTime,
            time.arrivalDays,
            options.arrivalSeconds ?? false,
        ),
        departure: clockText(
            time.departureTime,
            time.departureDays,
            options.departureSeconds ?? false,
        ),
        notes: stopNotes(time, ends, options.showEnds ?? false),
    };
}

/** 前と新の同じ駅を並べるときの、両側の見える内容。乗降が違う駅は、始発・終着の扱いも両側に出す */
function compareSides(
    row: TimeDiffRow,
    previousEnds: Ends,
    currentEnds: Ends,
): [TimeSide | null, TimeSide | null] {
    const { previous, current } = row;
    if (previous === null || current === null) {
        return [
            previous && sideOf(previous, previousEnds),
            current && sideOf(current, currentEnds),
        ];
    }
    const options = {
        arrivalSeconds: secondsDiffer(
            previous.arrivalTime,
            current.arrivalTime,
        ),
        departureSeconds: secondsDiffer(
            previous.departureTime,
            current.departureTime,
        ),
        showEnds: row.names.includes('乗降'),
    };
    return [
        sideOf(previous, previousEnds, options),
        sideOf(current, currentEnds, options),
    ];
}

function bySequence(times: TimeDetailsDto[]): TimeDetailsDto[] {
    return [...times].sort((a, b) => a.stopSequence - b.stopSequence);
}

/**
 * 行を開いたときの中身。時刻の確認と、「この時刻のまま入力」などの操作を置く。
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
    /** 新しいダイヤの運用 */
    readonly operations = input<OperationDetailsDto[]>([]);
    readonly previousOperationNumbers = input<Record<string, string>>({});
    /** 前のダイヤに相手の無い、新しいダイヤの列車。番号違いの二重登録に気づくために使う */
    readonly addedTrips = input<TripSummaryDto[]>([]);
    /** 保存中か、見えている一覧が古い間は書き込みにつながる操作を止める */
    readonly disabled = input(false);

    readonly same = output<ReadonlyMap<string, string | null>>();
    readonly dismiss = output<void>();
    readonly restore = output<void>();
    readonly reload = output<void>();
    /** 「直して入力」「列車を追加」。進む前の確かめと移動は、ページがする */
    readonly fixAndEnter = output<void>();
    readonly addTrip = output<void>();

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
        // 相手の列車が前のグループと同じ運行ブロックにあると、サービスはそのブロックを 1 回しか取らない。
        // どちらのグループにあっても tripId で引けるように、2 つを 1 つの表にする
        const tripsById = new Map<string, TripWithTimesDto>(
            [
                ...(detail.previous?.trips ?? []),
                ...detail.current.flatMap((g) => g.trips),
            ].map((t) => [t.tripId, t]),
        );
        const singleLines = (times: TimeDetailsDto[]): SingleLine[] => {
            const ends = endsOf(times);
            return bySequence(times).map((t) => ({
                stationName: stationNameOf(names, t.stationId),
                side: sideOf(t, ends),
            }));
        };

        if (row.status === 'added') {
            const added = row.trip;
            const found = tripsById.get(added.tripId);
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
            const previous = tripsById.get(pair.previous.tripId);
            const isUnresolved = pair.current === null && !pair.dismissed;
            const isEntered = pair.current !== null;
            // 時刻を出すのは、人が確かめる列車（未入力・入力済みの行・「入力しない」の行の列車）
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
                const current = tripsById.get(pair.current.tripId);
                if (previous === undefined || current === undefined) {
                    incomplete = true;
                } else {
                    const previousEnds = endsOf(previous.times);
                    const currentEnds = endsOf(current.times);
                    base.compareLines = buildTimeDiffRows(
                        previous.times,
                        current.times,
                    ).map((r) => {
                        const [previousSide, currentSide] = compareSides(
                            r,
                            previousEnds,
                            currentEnds,
                        );
                        return {
                            stationName: stationNameOf(names, r.stationId),
                            previous: previousSide,
                            current: currentSide,
                            differs: r.differs,
                            names: r.names,
                        };
                    });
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

    /** 入力の前に知らせること。別の列車のこともあるので、ボタンは止めない */
    protected readonly cautions = computed<string[]>(() => {
        const row = this.row();
        if (row.status === 'added') return [];
        const added = this.addedTrips();
        const cautions = unresolvedTrips(row.group).flatMap((trip) => {
            const same = sameStartTrips(trip, added);
            if (same.length === 0) return [];
            const numbers = same.map((t) => t.tripNumber).join('・');
            return [
                `${trip.tripNumber} と始発駅・時刻が同じ ${numbers} が、新しいダイヤにあります。同じ列車なら、入力すると二重になります。`,
            ];
        });
        if (
            row.status === 'partial' &&
            row.group.trips.some((pair) => pair.current !== null)
        ) {
            cautions.push(
                '入力済みの列車とは別のグループになります。直通なら、入力したあとに「列車」のページでグループに追加してください。',
            );
        }
        return cautions;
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

    protected onEdit(commands: unknown[]): void {
        this.#go(commands);
    }
}
