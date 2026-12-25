import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
    SpecialTripMark,
    specialTripMarkSymbol,
} from './special-trip-note.util';

/** 運転日の限られた列車（臨時ダイヤの列車）の ◆ と、運休日のある列車（臨時の日に運休する定期の列車）の ◇ */
@Component({
    selector: 'app-special-trip-mark',
    template: `<span role="img" [attr.aria-label]="label()">{{
        symbol()
    }}</span>`,
    changeDetection: ChangeDetectionStrategy.OnPush,
    host: { class: 'tw-inline-block tw-leading-none tw-text-accent-deep' },
})
export class SpecialTripMarkComponent {
    readonly mark = input.required<SpecialTripMark>();

    protected symbol(): string {
        return specialTripMarkSymbol(this.mark());
    }

    protected label(): string {
        return this.mark() === 'special'
            ? '運転日の限られた列車'
            : '運休日のある列車';
    }
}
