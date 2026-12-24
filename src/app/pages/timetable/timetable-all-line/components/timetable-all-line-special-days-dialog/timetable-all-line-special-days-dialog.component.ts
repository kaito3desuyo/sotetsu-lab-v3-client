import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { SpecialTripDetail } from 'src/app/shared/special-trip-note/special-trip-note.util';

export interface TimetableAllLineSpecialDaysDialogData {
    tripNumber: string;
    detail: SpecialTripDetail;
}

/** 全線時刻表の ◆・◇ を選択したときに開く、その列車の運転日（運休日）のダイアログ */
@Component({
    selector: 'app-timetable-all-line-special-days-dialog',
    imports: [MatButtonModule],
    template: `
        <section class="tw-flex tw-flex-col tw-gap-4 tw-p-6">
            <h2 class="tw-m-0 tw-text-lg tw-font-bold">
                {{ data.tripNumber }}の{{ dateLabel }}
            </h2>
            <ul class="tw-m-0 tw-flex tw-list-none tw-flex-col tw-gap-3 tw-p-0">
                @for (entry of data.detail.entries; track $index) {
                    <li class="tw-flex tw-flex-col tw-gap-1">
                        <span class="tw-text-sm tw-text-muted">ダイヤ</span>
                        <span>{{ entry.calendarName }}</span>
                        <span class="tw-text-sm tw-text-muted">{{
                            dateLabel
                        }}</span>
                        <span>{{
                            entry.dates === '' ? '運転日なし' : entry.dates
                        }}</span>
                    </li>
                }
            </ul>
            <div class="tw-flex tw-justify-end">
                <button mat-button type="button" (click)="close()">
                    閉じる
                </button>
            </div>
        </section>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimetableAllLineSpecialDaysDialogComponent {
    readonly #dialogRef =
        inject<MatDialogRef<TimetableAllLineSpecialDaysDialogComponent>>(
            MatDialogRef,
        );
    readonly data =
        inject<TimetableAllLineSpecialDaysDialogData>(MAT_DIALOG_DATA);

    /** ◆ は運転日、◇ は運休日 */
    readonly dateLabel =
        this.data.detail.mark === 'special' ? '運転日' : '運休日';

    close(): void {
        this.#dialogRef.close();
    }
}
