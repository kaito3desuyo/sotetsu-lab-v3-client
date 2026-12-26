import { operationTimetableLink } from 'src/app/core/utils/operation-timetable-link';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    ElementRef,
    afterNextRender,
    inject,
    input,
    output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';
import { OperationPostDialogService } from 'src/app/shared/operation-post-dialog/operation-post-dialog.service';
import { TripLabelComponent } from 'src/app/shared/trip-label/trip-label.component';
import { TrainDiagramSelectedTripInfo } from '../../interfaces/train-diagram-selected-trip-info.interface';
import { FormationNumberLinkComponent } from 'src/app/shared/formation-number-link/formation-number-link.component';

/**
 * N1 ダイヤグラムのタップ情報パネル（5.7・07-03 追加）。
 * 強調中の列車の種別・列車番号・行先・運用番号チップ・充当編成・目撃日付・詳細リンクを
 * モックのカード型（mockup-08）に合わせて画面下部に表示する（G7）。
 *
 * Task 13: 自身の高さ（PC は右下カード・スマホは下の帯で高さが変わる）を
 * ResizeObserver で測って heightChange で親（root）へ知らせる。root はこれを
 * chart の bottomInset に流し、図の最下段がカードに隠れないようスクロール領域の
 * 下に余白を作る。ResizeObserver が無い環境（テスト等）では何も出さない。
 */
@Component({
    selector: 'app-train-diagram-info-panel',
    templateUrl: './train-diagram-info-panel.component.html',
    styleUrl: './train-diagram-info-panel.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        FormationNumberLinkComponent,
        RouterLink,
        MatButtonModule,
        MatIconModule,
        TripLabelComponent,
        DateFnsPipe,
        OperationNumberTagComponent,
    ],
    host: {
        class: 'tw-fixed tw-inset-x-0 tw-bottom-0 tw-z-30 tw-block tw-rounded-t-xl tw-border tw-border-solid tw-border-rule tw-bg-white tw-shadow-lg lg:tw-inset-x-auto lg:tw-bottom-4 lg:tw-right-4 lg:tw-w-[22rem] lg:tw-rounded-card',
    },
})
export class TrainDiagramInfoPanelComponent {
    /** 見ているダイヤ。運用番号のチップをそのダイヤの運用別時刻表へのリンクにする */
    readonly calendarId = input<string | null | undefined>(undefined);
    /** 見ている臨時ダイヤ S。calendarId（親の定期）と一緒にリンクへ引き継ぐ */
    readonly specialId = input<string | null>(null);
    protected readonly operationTimetableLink = operationTimetableLink;
    readonly #elementRef = inject(ElementRef<HTMLElement>);
    readonly #destroyRef = inject(DestroyRef);

    readonly #operationPostDialog = inject(OperationPostDialogService);

    readonly info = input.required<TrainDiagramSelectedTripInfo>();
    /** 投稿ボタンを出すか（今日のダイヤのときだけ。M30） */
    readonly canPost = input(false);

    /** 同じ運用の前の列車があるか。null は運用が無い（ボタンを出さない） */
    readonly prevTripAvailable = input<boolean | null>(null);
    /** 同じ運用の次の列車があるか。null は運用が無い（ボタンを出さない） */
    readonly nextTripAvailable = input<boolean | null>(null);

    readonly closed = output<void>();
    readonly stepTrip = output<-1 | 1>();
    readonly heightChange = output<number>();

    constructor() {
        afterNextRender(() => {
            if (typeof ResizeObserver === 'undefined') {
                return;
            }
            const observer = new ResizeObserver((entries) => {
                const height = entries[0]?.contentRect.height;
                if (height !== undefined) {
                    this.heightChange.emit(height);
                }
            });
            observer.observe(this.#elementRef.nativeElement);
            this.#destroyRef.onDestroy(() => observer.disconnect());
        });
    }

    openPost(): void {
        const operationNumber = this.info().operationNumber;
        if (!operationNumber) {
            return;
        }
        this.#operationPostDialog.open('train_diagram', { operationNumber });
        this.closed.emit();
    }
}
