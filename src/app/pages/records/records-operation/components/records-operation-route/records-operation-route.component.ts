import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { toServiceSeconds } from 'src/app/core/utils/railway-day';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';

export interface OperationRouteRow {
    calendarLabel: string;
    calendarId: string;
    trips: OperationTripsDto;
}

/**
 * 運用の記録の行路のカード。ダイヤごとに 1 行、最初の列車の始発駅と出庫の有無、最後の列車の終着駅と入庫の有無を
 * 出し、そのダイヤの運用別時刻表へリンクする。途中の入出庫や運番変更は並べない。
 */
@Component({
    selector: 'app-records-operation-route',
    templateUrl: './records-operation-route.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink],
    host: { class: 'tw-block' },
})
export class RecordsOperationRouteComponent {
    readonly operationNumber = input.required<string>();
    readonly rows = input.required<readonly OperationRouteRow[]>();
    readonly stations = input<readonly StationDetailsDto[]>([]);

    /** 列車の無い行は出さない。行ごとに出発時刻の順の先頭と末尾から作る */
    protected readonly lines = computed(() =>
        this.rows().flatMap((row) => {
            const sorted = [...row.trips.trips].sort(
                (a, b) =>
                    toServiceSeconds(
                        a.startTime?.departureDays,
                        a.startTime?.departureTime,
                    ) -
                    toServiceSeconds(
                        b.startTime?.departureDays,
                        b.startTime?.departureTime,
                    ),
            );
            const first = sorted.at(0);
            const last = sorted.at(-1);
            if (!first || !last) return [];
            const name = (id: string | null | undefined): string =>
                this.stations().find((s) => s.stationId === id)?.stationName ??
                '';
            const start = name(
                first.startStationId ?? first.startTime?.stationId,
            );
            const end = name(last.endStationId ?? last.endTime?.stationId);
            return [
                {
                    calendarId: row.calendarId,
                    calendarLabel: row.calendarLabel,
                    start: `${start} ${first.trip?.depotOut ? '出庫' : '発'}`,
                    end: `${end} ${last.trip?.depotIn ? '入庫' : '着'}`,
                    link: [
                        '/timetable',
                        'operation',
                        {
                            operation_number: this.operationNumber(),
                            calendar_id: row.calendarId,
                        },
                    ],
                },
            ];
        }),
    );
}
