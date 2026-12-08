import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { format, parse } from 'date-fns';
import { FormationNumberLinkComponent } from 'src/app/shared/formation-number-link/formation-number-link.component';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';

export interface OperationSummaryEntry {
    /** 編成番号。無ければ null */
    formationNumber: string | null;
    /** 推定の編成（番号のあとに「?」を付ける） */
    inferred: boolean;
    /** 'yyyy-MM-dd' */
    date: string;
}

/**
 * 運用の記録の見出しのカード。運用番号、今日の編成（今日の目撃があるとき）、
 * 最後に目撃された日の編成（今日の欄が無いとき）と、運用別時刻表へのリンク。どちらも無ければその旨だけを出す。
 */
@Component({
    selector: 'app-records-operation-summary',
    templateUrl: './records-operation-summary.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        FormationNumberLinkComponent,
        OperationNumberTagComponent,
        RouterLink,
    ],
    host: { class: 'tw-block' },
})
export class RecordsOperationSummaryComponent {
    readonly operationNumber = input.required<string>();
    /** 'yyyy-MM-dd'。今日（4 時区切り）の鉄道日 */
    readonly today = input.required<string>();
    readonly todayEntry = input<OperationSummaryEntry | null>(null);
    readonly lastEntry = input<OperationSummaryEntry | null>(null);
    /** 今日の編成の取得に失敗した */
    readonly summaryError = input(false);
    /** 今日も最後の目撃も無いとき「この月の目撃はありません」を出すか（カレンダーが出すなら false） */
    readonly showEmptyNote = input(true);

    protected readonly todayLabel = computed(() =>
        this.#formatDate(this.todayEntry()?.date, 'MM/dd'),
    );
    protected readonly lastLabel = computed(() =>
        this.#formatDate(this.lastEntry()?.date, 'M/d'),
    );
    protected readonly timetableLink = computed(() => [
        '/timetable',
        'operation',
        { operation_number: this.operationNumber() },
    ]);
    protected readonly lastTimetableLink = computed(() => [
        '/timetable',
        'operation',
        {
            operation_number: this.operationNumber(),
            date: this.lastEntry()?.date,
        },
    ]);

    /** 今年（4 時区切りの鉄道日で数える）でない日は、今年の日と読み違えないよう年を付ける */
    #formatDate(date: string | undefined, thisYear: string): string {
        if (!date) return '';
        const pattern =
            date.slice(0, 4) === this.today().slice(0, 4)
                ? thisYear
                : 'yyyy/M/d';
        return format(parse(date, 'yyyy-MM-dd', new Date()), pattern);
    }
}
