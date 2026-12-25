import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { AD_CLIENT } from './ad-slots';

const ADSENSE_SCRIPT_BASE =
    'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js';

/** AdSense のスクリプトをブラウザでだけ、一度だけ head に足す。 */
@Injectable({ providedIn: 'root' })
export class AdsenseScriptLoader {
    readonly #document = inject(DOCUMENT);
    readonly #platformId = inject(PLATFORM_ID);

    /** スクリプトの読み込みに失敗したら true（広告ブロッカーなど）。 */
    readonly failed = signal(false);

    load(): void {
        if (!isPlatformBrowser(this.#platformId)) {
            return;
        }
        const exists = this.#document.head.querySelector(
            `script[src^="${ADSENSE_SCRIPT_BASE}"]`,
        );
        if (exists) {
            return;
        }
        const script = this.#document.createElement('script');
        script.async = true;
        script.src = `${ADSENSE_SCRIPT_BASE}?client=${AD_CLIENT}`;
        script.crossOrigin = 'anonymous';
        script.onerror = () => this.failed.set(true);
        this.#document.head.appendChild(script);
    }
}
