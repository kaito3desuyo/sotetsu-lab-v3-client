import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
} from '@angular/core';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { countVehicleTypeDays } from '../../utils/vehicle-type-days.util';

/**
 * 月の目撃から、形式ごとに充当された日数を並べるカード。
 * 1 日に 2 つの形式があれば両方に数えるので、割合は出さない。
 */
@Component({
    selector: 'app-records-operation-type-days',
    templateUrl: './records-operation-type-days.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'tw-contents' },
})
export class RecordsOperationTypeDaysComponent {
    /** 'YYYY-MM' */
    readonly month = input.required<string>();
    /** 日（'YYYY-MM-DD'）ごとの目撃。無効化されたものは含めない */
    readonly sightingsByDate = input<
        Record<string, OperationSightingDetailsDto[]>
    >({});

    protected readonly monthLabel = computed(() => {
        const [year, month] = this.month().split('-');
        return `${year}年${Number(month)}月`;
    });

    protected readonly rows = computed(() =>
        countVehicleTypeDays(this.sightingsByDate()),
    );
}
