import { compareOperationNumbers } from 'src/app/core/utils/generate-operation-sort-number';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    OnInit,
    signal,
} from '@angular/core';
import { finalize } from 'rxjs';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MAT_DIALOG_DATA, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { NotificationService } from 'src/app/core/services/notification.service';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { AdminSpecialTimetableService } from '../../services/admin-special-timetable.service';
import { adminErrorMessage } from '../../../utils/admin-error-message.util';

export interface AdminSpecialTimetableOperationsData {
    special: SpecialCalendarDetailsDto;
}

/** 臨時ダイヤの運用を、足す・消す・親の運用を写す */
@Component({
    selector: 'app-admin-special-timetable-operations',
    templateUrl: './admin-special-timetable-operations.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        ReactiveFormsModule,
        MatButtonModule,
        MatIconModule,
        MatDialogModule,
        MatFormFieldModule,
        MatInputModule,
    ],
})
export class AdminSpecialTimetableOperationsComponent implements OnInit {
    readonly #service = inject(AdminSpecialTimetableService);
    readonly #notification = inject(NotificationService);
    protected readonly data =
        inject<AdminSpecialTimetableOperationsData>(MAT_DIALOG_DATA);

    protected readonly operations = signal<OperationDetailsDto[]>([]);
    protected readonly loading = signal(true);
    /** 追加・削除・複写の送信中。二重に送らない */
    protected readonly saving = signal(false);
    readonly numbers = new FormControl('', { nonNullable: true });

    protected readonly mode = this.data.special.operationMode;
    protected readonly canAdd = this.mode !== 'none';
    protected readonly canCopy = computed(
        () =>
            this.mode === 'replace' &&
            !this.loading() &&
            this.operations().length === 0,
    );
    protected readonly sorted = computed(() =>
        [...this.operations()].sort((a, b) =>
            compareOperationNumbers(a.operationNumber, b.operationNumber),
        ),
    );

    ngOnInit(): void {
        this.#reload();
    }

    #reload(): void {
        this.#service.fetchOperations(this.data.special.calendarId).subscribe({
            next: (operations) => {
                this.operations.set(operations);
                this.loading.set(false);
            },
            error: (error: unknown) => {
                console.error(error);
                this.loading.set(false);
                this.#notification.open('運用を読み込めませんでした', 'OK');
            },
        });
    }

    #fail(error: unknown): void {
        console.error(error);
        this.#notification.open(
            adminErrorMessage(error, {
                fallback: '保存できませんでした',
                forbidden: '臨時ダイヤを編集する権限がありません',
            }),
            'OK',
        );
    }

    add(): void {
        const operationNumbers = this.numbers.value
            .split(/[\s,、，]+/)
            .filter((n) => n !== '');
        if (operationNumbers.length === 0 || this.saving()) return;
        this.saving.set(true);
        this.#service
            .addOperations(this.data.special.calendarId, operationNumbers)
            .pipe(finalize(() => this.saving.set(false)))
            .subscribe({
                next: () => {
                    this.numbers.reset();
                    this.#notification.open('運用を追加しました', 'OK');
                    this.#reload();
                },
                error: (error: unknown) => this.#fail(error),
            });
    }

    remove(operation: OperationDetailsDto): void {
        if (this.saving()) return;
        this.saving.set(true);
        this.#service
            .removeOperation(
                this.data.special.calendarId,
                operation.operationId,
            )
            .pipe(finalize(() => this.saving.set(false)))
            .subscribe({
                next: () => {
                    this.#notification.open('運用を削除しました', 'OK');
                    this.#reload();
                },
                error: (error: unknown) => this.#fail(error),
            });
    }

    copy(): void {
        if (!this.canCopy() || this.saving()) return;
        this.saving.set(true);
        this.#service
            .copyOperationsFromParent(this.data.special.calendarId)
            .pipe(finalize(() => this.saving.set(false)))
            .subscribe({
                next: () => {
                    this.#notification.open('親の運用を写しました', 'OK');
                    this.#reload();
                },
                error: (error: unknown) => this.#fail(error),
            });
    }
}
