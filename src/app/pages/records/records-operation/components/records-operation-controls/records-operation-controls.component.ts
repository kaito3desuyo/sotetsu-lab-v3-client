import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { toOperationSelectOptions } from 'src/app/shared/operation-select-options.util';
import { formatCalendarLabel } from '../../utils/operation-calendar.util';

/**
 * 運用の記録の操作部（操作帯の中身）。ダイヤと運用番号。
 * 値は親から受け、操作は出力で返す。月の移動はカレンダーのカードが持つ。
 */
@Component({
    selector: 'app-records-operation-controls',
    templateUrl: './records-operation-controls.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatFormFieldModule, MatSelectModule],
    host: { class: 'tw-block' },
})
export class RecordsOperationControlsComponent {
    /** 候補にするダイヤ（並べた順に出す） */
    readonly calendars = input<readonly CalendarDetailsDto[]>([]);
    readonly calendarId = input<string | null>(null);
    /** 選んでいるダイヤの運用の一覧 */
    readonly operations = input<readonly OperationDetailsDto[]>([]);
    readonly operationNumber = input<string | null>(null);

    readonly calendarChange = output<string>();
    readonly operationNumberChange = output<string>();

    protected readonly calendarOptions = computed(() =>
        this.calendars().map((calendar) => ({
            calendarId: calendar.calendarId,
            label: formatCalendarLabel(calendar),
        })),
    );
    protected readonly operationOptions = computed(() =>
        toOperationSelectOptions([...this.operations()]),
    );
}
