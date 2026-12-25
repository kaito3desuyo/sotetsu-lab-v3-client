import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
} from '@angular/core';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { buildGroupDays } from '../../utils/group-days.util';

const percent = (part: number, whole: number): string =>
    `${(part / whole) * 100}%`;

const inferredLabel = (days: number): string | null =>
    days > 0 ? `（うち推定 ${days}日）` : null;

/**
 * 月の目撃から、運用群・運番ごとに充当された日数を並べるカード。
 * 1 日に 2 つ以上の運用に入った日は全部に数えるので、割合は出さない。
 */
@Component({
    selector: 'app-records-formation-group-days',
    templateUrl: './records-formation-group-days.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'tw-contents' },
})
export class RecordsFormationGroupDaysComponent {
    /** 'YYYY-MM' */
    readonly month = input.required<string>();
    /** 日（'YYYY-MM-DD'）ごとの目撃。無効化されたものは含めない */
    readonly sightingsByDate = input<
        Readonly<Record<string, readonly OperationSightingDetailsDto[]>>
    >({});

    protected readonly monthLabel = computed(() => {
        const [year, month] = this.month().split('-');
        return `${year}年${Number(month)}月`;
    });

    protected readonly summary = computed(() => {
        const { groups, sightedDays } = buildGroupDays(this.sightingsByDate());
        return {
            sightedDays,
            groups: groups.map((group) => ({
                ...group,
                barWidth: percent(group.days, sightedDays),
                inferredWidth: percent(group.inferredDays, sightedDays),
                // 推定の分は群の帯の右端に重ねる
                inferredLeft: percent(
                    group.days - group.inferredDays,
                    sightedDays,
                ),
                inferredLabel: inferredLabel(group.inferredDays),
                operations: group.operations.map((operation) => ({
                    ...operation,
                    daysLabel: `${operation.days}日${inferredLabel(operation.inferredDays) ?? ''}`,
                })),
            })),
        };
    });
}
