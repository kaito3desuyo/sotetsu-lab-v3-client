import { DOCUMENT, isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject } from '@angular/core';

const ADSENSE_SCRIPT_SRC =
    'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8923857677281403';

/** AdSense のスクリプトをブラウザでだけ、一度だけ head に足す。 */
@Injectable({ providedIn: 'root' })
export class AdsenseScriptLoader {
    readonly #document = inject(DOCUMENT);
    readonly #platformId = inject(PLATFORM_ID);

    load(): void {
        if (!isPlatformBrowser(this.#platformId)) {
            return;
        }
        const exists = this.#document.head.querySelector(
            'script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]',
        );
        if (exists) {
            return;
        }
        const script = this.#document.createElement('script');
        script.async = true;
        script.src = ADSENSE_SCRIPT_SRC;
        script.crossOrigin = 'anonymous';
        this.#document.head.appendChild(script);
    }
}
