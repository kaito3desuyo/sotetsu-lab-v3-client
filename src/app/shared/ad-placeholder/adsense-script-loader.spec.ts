import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AdsenseScriptLoader } from './adsense-script-loader';

const SELECTOR =
    'script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]';

describe('AdsenseScriptLoader', () => {
    afterEach(() => {
        document.head.querySelectorAll(SELECTOR).forEach((e) => e.remove());
    });

    it('load() を 2 回呼んでも script は 1 つだけ', () => {
        const loader = TestBed.inject(AdsenseScriptLoader);
        loader.load();
        loader.load();

        const scripts =
            document.head.querySelectorAll<HTMLScriptElement>(SELECTOR);
        expect(scripts).toHaveLength(1);
        expect(scripts[0].async).toBe(true);
        expect(scripts[0].src).toContain('client=ca-pub-8923857677281403');
        expect(scripts[0].crossOrigin).toBe('anonymous');
    });

    it('サーバーでは script を足さない', () => {
        TestBed.configureTestingModule({
            providers: [{ provide: PLATFORM_ID, useValue: 'server' }],
        });
        TestBed.inject(AdsenseScriptLoader).load();

        expect(document.head.querySelectorAll(SELECTOR)).toHaveLength(0);
    });

    it('読み込みに失敗すると failed が true になる', () => {
        const loader = TestBed.inject(AdsenseScriptLoader);
        loader.load();
        expect(loader.failed()).toBe(false);

        document.head
            .querySelector<HTMLScriptElement>(SELECTOR)
            ?.dispatchEvent(new Event('error'));

        expect(loader.failed()).toBe(true);
    });
});
