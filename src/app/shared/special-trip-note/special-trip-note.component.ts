import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
    SpecialTripMark,
    SpecialTripNote,
    specialTripMarkSymbol,
} from './special-trip-note.util';

/** 時刻表の表の下に出す、臨時の運転日と運休日の注記。1 行に 1 つの臨時（運休日は 1 行にまとめる） */
@Component({
    selector: 'app-special-trip-note',
    template: `
        @if (notes().length) {
            <ul
                role="list"
                class="tw-m-0 tw-flex tw-list-none tw-flex-col tw-gap-1 tw-p-0 tw-text-sm tw-text-ink-2"
            >
                @for (note of notes(); track note.key) {
                    <li>
                        <span aria-hidden="true" class="tw-text-accent-deep">{{
                            symbol(note.mark)
                        }}</span>
                        {{ note.text }}
                    </li>
                }
            </ul>
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'tw-block' },
})
export class SpecialTripNoteComponent {
    readonly notes = input.required<readonly SpecialTripNote[]>();

    protected symbol(mark: SpecialTripMark): string {
        return specialTripMarkSymbol(mark);
    }
}
