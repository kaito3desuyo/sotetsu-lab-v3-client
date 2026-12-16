import { isPlatformBrowser } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    PLATFORM_ID,
    afterNextRender,
    inject,
    input,
} from '@angular/core';
import { AD_CLIENT } from './ad-slots';

/** AdSense の広告 1 枠（`<ins>`）を描き、描いたあとに push して広告を要求する。 */
@Component({
    selector: 'app-adsense-unit',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: `
        <ins
            class="adsbygoogle"
            style="display: block"
            [attr.data-ad-client]="adClient"
            [attr.data-ad-slot]="adSlot()"
            data-ad-format="auto"
            data-full-width-responsive="false"
        ></ins>
    `,
})
export class AdsenseUnitComponent {
    readonly adSlot = input.required<number>();

    protected readonly adClient = AD_CLIENT;
    readonly #platformId = inject(PLATFORM_ID);

    constructor() {
        afterNextRender(() => {
            if (!isPlatformBrowser(this.#platformId)) {
                return;
            }
            try {
                const w = window as unknown as { adsbygoogle?: unknown[] };
                (w.adsbygoogle = w.adsbygoogle || []).push({});
            } catch {
                // 広告ブロッカー等で push が投げることがある。広告が出ないだけなので握りつぶす
            }
        });
    }
}
