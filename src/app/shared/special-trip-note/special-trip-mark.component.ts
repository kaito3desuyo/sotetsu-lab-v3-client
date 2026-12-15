import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import {
    SpecialTripMark,
    specialTripMarkSymbol,
} from './special-trip-note.util';

/** 臨時の列車の ◆ と、臨時ダイヤの運転日に運休する列車の ◇。意味は表の下の注記に書く */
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
            ? '臨時の列車'
            : '臨時ダイヤの運転日に運休する列車';
    }
}
