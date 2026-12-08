import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    output,
} from '@angular/core';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { toOperationSelectOptions } from 'src/app/shared/operation-select-options.util';

/**
 * 運用の記録の操作部（操作帯の中身）。運用番号だけ。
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
    /** 運用番号の候補（番号ごとに 1 件） */
    readonly operations = input<readonly OperationDetailsDto[]>([]);
    readonly operationNumber = input<string | null>(null);

    readonly operationNumberChange = output<string>();

    protected readonly operationOptions = computed(() =>
        toOperationSelectOptions([...this.operations()]),
    );
}
