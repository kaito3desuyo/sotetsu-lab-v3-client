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

/**
 * 運用の記録の行路のカード。最初の列車の始発駅と出庫の有無、最後の列車の終着駅と入庫の有無を
 * 1 行で出し、運用別時刻表へリンクする。途中の入出庫や運番変更は並べない。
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
    readonly trips = input.required<OperationTripsDto>();
    readonly stations = input<readonly StationDetailsDto[]>([]);
    /** 見ているダイヤ。運用別時刻表は今日のダイヤに置き換えるので、ダイヤを添えて開く */
    readonly calendarId = input<string | null>(null);

    protected readonly timetableLink = computed(() => [
        '/timetable',
        'operation',
        {
            operation_number: this.operationNumber(),
            ...(this.calendarId() ? { calendar_id: this.calendarId() } : {}),
        },
    ]);

    /** 出発時刻の順の先頭と末尾から作る。列車が無ければ null */
    protected readonly line = computed(() => {
        const sorted = [...this.trips().trips].sort(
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
        if (!first || !last) return null;
        const name = (id: string | null | undefined): string =>
            this.stations().find((s) => s.stationId === id)?.stationName ?? '';
        const start = name(first.startStationId ?? first.startTime?.stationId);
        const end = name(last.endStationId ?? last.endTime?.stationId);
        return {
            start: `${start} ${first.trip?.depotOut ? '出庫' : '発'}`,
            end: `${end} ${last.trip?.depotIn ? '入庫' : '着'}`,
        };
    });
}
