import {
    ChangeDetectionStrategy,
    Component,
    computed,
    DestroyRef,
    inject,
    OnInit,
    signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { MatIconModule } from '@angular/material/icon';
import { MatCheckboxModule } from '@angular/material/checkbox';
import {
    MAT_DIALOG_DATA,
    MatDialogModule,
    MatDialogRef,
} from '@angular/material/dialog';
import { forkJoin } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { AdminSpecialTimetableService } from '../../services/admin-special-timetable.service';
import { AdminSpecialTimetableStore } from '../../stores/admin-special-timetable.store';
import { adminErrorMessage } from '../../../utils/admin-error-message.util';

export interface AdminSpecialTimetableReplacedTripsData {
    special: SpecialCalendarDetailsDto;
}

interface TripRow {
    tripId: string;
    label: string;
    /** 並べる順（始発の発車時刻） */
    sortKey: string;
    wasReplaced: boolean;
}

interface ParentTrips {
    parentCalendarId: string;
    parentName: string;
    /** 方向（0 = 上り, 1 = 下り）ごとの列車 */
    rows: Record<number, TripRow[]>;
}

/** 置き換える列車を、親の定期ダイヤの列車から、上り下りごとに選ぶ */
@Component({
    selector: 'app-admin-special-timetable-replaced-trips',
    templateUrl: './admin-special-timetable-replaced-trips.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        SegmentToggleComponent,
        MatIconModule,
        MatCheckboxModule,
        MatDialogModule,
    ],
})
export class AdminSpecialTimetableReplacedTripsComponent implements OnInit {
    readonly #dialogRef =
        inject<
            MatDialogRef<AdminSpecialTimetableReplacedTripsComponent, boolean>
        >(MatDialogRef);
    readonly #service = inject(AdminSpecialTimetableService);
    readonly #store = inject(AdminSpecialTimetableStore);
    readonly #notification = inject(NotificationService);
    readonly #stations = inject(RouteStationListState).stations;
    readonly #destroyRef = inject(DestroyRef);
    protected readonly data =
        inject<AdminSpecialTimetableReplacedTripsData>(MAT_DIALOG_DATA);

    protected readonly directions = [
        { value: ETripDirection.INBOUND, label: '上り' },
        { value: ETripDirection.OUTBOUND, label: '下り' },
    ];
    protected readonly direction = signal<number>(ETripDirection.INBOUND);
    protected readonly loading = signal(true);
    protected readonly loadFailed = signal(false);
    protected readonly saving = this.#store.saving;
    protected readonly parentTrips = signal<ParentTrips[]>([]);
    /** 置き換える列車の id（選んでいるもの） */
    readonly selected = signal<ReadonlySet<string>>(new Set());

    protected readonly visible = computed(() =>
        this.parentTrips().map((p) => ({
            parentCalendarId: p.parentCalendarId,
            parentName: p.parentName,
            rows: p.rows[this.direction()] ?? [],
        })),
    );
    protected readonly selectedCount = computed(() => this.selected().size);

    ngOnInit(): void {
        const special = this.data.special;
        const parents = this.#store
            .parents()
            .filter((p) => special.parentCalendarIds.includes(p.calendarId));
        this.#service
            .findOneSpecial(special.calendarId)
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe({
                next: (fresh) => this.#load(fresh ?? special, parents),
                error: (error: unknown) => this.#failed(error),
            });
    }

    #load(
        special: SpecialCalendarDetailsDto,
        parents: { calendarId: string; calendarName: string }[],
    ): void {
        const replaced = new Set(special.replacedTripIds);
        this.selected.set(replaced);
        if (parents.length === 0) {
            this.loading.set(false);
            return;
        }
        forkJoin(
            parents.map((parent) =>
                forkJoin([
                    this.#service.fetchParentTrips(
                        parent.calendarId,
                        ETripDirection.INBOUND,
                    ),
                    this.#service.fetchParentTrips(
                        parent.calendarId,
                        ETripDirection.OUTBOUND,
                    ),
                ]),
            ),
        )
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe({
                next: (results) => {
                    this.parentTrips.set(
                        results.map(([inbound, outbound], i) => ({
                            parentCalendarId: parents[i].calendarId,
                            parentName: parents[i].calendarName,
                            rows: {
                                [ETripDirection.INBOUND]: this.#toRows(
                                    inbound,
                                    replaced,
                                ),
                                [ETripDirection.OUTBOUND]: this.#toRows(
                                    outbound,
                                    replaced,
                                ),
                            },
                        })),
                    );
                    this.loading.set(false);
                },
                error: (error: unknown) => this.#failed(error),
            });
    }

    #failed(error: unknown): void {
        console.error(error);
        this.loading.set(false);
        this.loadFailed.set(true);
        this.#notification.open('列車を読み込めませんでした', 'OK');
    }

    #stationName(stationId: string): string {
        return (
            this.#stations().find((s) => s.stationId === stationId)
                ?.stationName ?? ''
        );
    }

    #toRows(
        trips: TripWithTimesDto[],
        replaced: ReadonlySet<string>,
    ): TripRow[] {
        return trips
            .map((trip): TripRow => {
                const times = [...trip.times].sort(
                    (a, b) => a.stopSequence - b.stopSequence,
                );
                const first = times[0];
                const last = times[times.length - 1];
                const departure = (first?.departureTime ?? '').slice(0, 5);
                const route =
                    first && last
                        ? `${this.#stationName(first.stationId)}→${this.#stationName(last.stationId)}`
                        : '';
                return {
                    tripId: trip.tripId,
                    label: `${trip.tripNumber} ${route} ${departure}`.trim(),
                    sortKey: `${first?.departureDays ?? 0}${(first?.departureTime ?? '').slice(0, 8)}${trip.tripNumber}`,
                    wasReplaced: replaced.has(trip.tripId),
                };
            })
            .sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    }

    toggle(tripId: string, checked: boolean): void {
        this.selected.update((current) => {
            const next = new Set(current);
            if (checked) next.add(tripId);
            else next.delete(tripId);
            return next;
        });
    }

    save(): void {
        if (this.saving()) return;
        this.#service
            .setReplacedTrips(this.data.special.calendarId, [
                ...this.selected(),
            ])
            .subscribe({
                next: () => {
                    this.#notification.open(
                        '置き換える列車を保存しました',
                        'OK',
                    );
                    this.#dialogRef.close(true);
                },
                error: (error: unknown) => {
                    console.error(error);
                    this.#notification.open(
                        adminErrorMessage(error, {
                            fallback: '保存できませんでした',
                            forbidden: '臨時ダイヤを編集する権限がありません',
                        }),
                        'OK',
                    );
                },
            });
    }
}
