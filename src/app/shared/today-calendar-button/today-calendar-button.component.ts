import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    output,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { isSameCalendarSelection } from 'src/app/shared/calendar-selection/calendar-selection.util';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';

/**
 * ダイヤの選択欄の右に置く「今日」（docs/design.md「今日のダイヤ」）。
 * 今日のダイヤのどれかを見ている間は押せない。押すと今日の先頭のダイヤを流す。
 */
@Component({
    selector: 'app-today-calendar-button',
    template: `
        <button
            mat-stroked-button
            class="app-button app-button-secondary"
            type="button"
            [disabled]="disabled()"
            (click)="onClick()"
        >
            <mat-icon>today</mat-icon>
            今日
        </button>
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatButtonModule, MatIconModule],
    host: { class: 'tw-shrink-0' },
})
export class TodayCalendarButtonComponent {
    readonly #todaysCalendarListState = inject(TodaysCalendarListState);
    readonly calendarId = input<string | null | undefined>();
    /**
     * 臨時ダイヤを選べるページ（運用表・行路図）だけが渡す。渡されたとき（null も含む）は、
     * 今の組が今日の選択（pickTodaysSelection）と同じなら押せない。
     */
    readonly specialId = input<string | null | undefined>();
    readonly selectToday = output<string>();

    readonly #todaysCalendarIds =
        this.#todaysCalendarListState.todaysCalendarIds;
    readonly #todaysCalendarId = this.#todaysCalendarListState.todaysCalendarId;

    readonly disabled = computed(() => {
        const calendarId = this.calendarId();
        const specialId = this.specialId();
        if (specialId !== undefined) {
            const selection = this.#todaysCalendarListState.todaysSelection();
            return (
                selection === null ||
                (!!calendarId &&
                    isSameCalendarSelection(selection, {
                        calendarId,
                        specialId,
                    }))
            );
        }
        return (
            !this.#todaysCalendarId() ||
            (!!calendarId && this.#todaysCalendarIds().includes(calendarId))
        );
    });

    onClick(): void {
        const today = this.#todaysCalendarId();
        if (today) this.selectToday.emit(today);
    }
}
