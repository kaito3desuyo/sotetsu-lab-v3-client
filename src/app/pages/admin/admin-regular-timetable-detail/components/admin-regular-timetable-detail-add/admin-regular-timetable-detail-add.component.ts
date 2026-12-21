import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { NotificationService } from 'src/app/core/services/notification.service';
import { adminErrorMessage } from '../../../utils/admin-error-message.util';
import { AdminRegularTimetableDetailService } from '../../services/admin-regular-timetable-detail.service';
import { AdminRegularTimetableDetailStore } from '../../stores/admin-regular-timetable-detail.store';
import {
    MAX_OPERATION_NUMBER_LENGTH,
    MAX_OPERATION_NUMBERS,
    parseOperationNumbers,
} from '../../utils/parse-operation-numbers.util';

/** 運用番号を貼り付けてまとめて足すダイアログ */
@Component({
    selector: 'app-admin-regular-timetable-detail-add',
    templateUrl: './admin-regular-timetable-detail-add.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatDialogModule,
        MatFormFieldModule,
        MatIconModule,
        MatInputModule,
    ],
})
export class AdminRegularTimetableDetailAddComponent {
    readonly #dialogRef =
        inject<MatDialogRef<AdminRegularTimetableDetailAddComponent, boolean>>(
            MatDialogRef,
        );
    readonly #service = inject(AdminRegularTimetableDetailService);
    readonly #store = inject(AdminRegularTimetableDetailStore);
    readonly #notification = inject(NotificationService);

    protected readonly maxCount = MAX_OPERATION_NUMBERS;
    protected readonly maxLength = MAX_OPERATION_NUMBER_LENGTH;
    protected readonly input = signal('');
    protected readonly saving = signal(false);

    protected readonly preview = computed(() =>
        parseOperationNumbers(
            this.input(),
            this.#store.operations().map((o) => o.operationNumber),
        ),
    );
    protected readonly overLimit = computed(
        () => this.preview().toAdd.length > MAX_OPERATION_NUMBERS,
    );
    protected readonly canSubmit = computed(
        () => this.preview().canSubmit && !this.saving(),
    );

    protected onInput(event: Event): void {
        this.input.set((event.target as HTMLTextAreaElement).value);
    }

    protected submit(): void {
        if (!this.canSubmit()) return;
        const numbers = this.preview().toAdd;
        this.saving.set(true);
        this.#service.addOperations(numbers).subscribe({
            next: () => {
                this.#notification.open(
                    `運用を ${numbers.length} 件追加しました`,
                    'OK',
                );
                this.#dialogRef.close(true);
            },
            error: (error: unknown) => {
                console.error(error);
                this.saving.set(false);
                this.#notification.open(
                    adminErrorMessage(error, {
                        fallback: '追加できませんでした',
                        forbidden: '定期ダイヤを編集する権限がありません',
                    }),
                    'OK',
                );
            },
        });
    }
}
