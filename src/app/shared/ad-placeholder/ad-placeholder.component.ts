import { isPlatformBrowser } from '@angular/common';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
    ChangeDetectionStrategy,
    Component,
    afterNextRender,
    inject,
    PLATFORM_ID,
    input,
    signal,
    viewChild,
    ElementRef,
} from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';
import { AdsenseScriptLoader } from './adsense-script-loader';
import { AdsenseUnitComponent } from './adsense-unit.component';

/**
 * 広告プレースホルダ共通部品（98 G0-9）。
 *
 * localhost 等で AdSense が読み込めない（403）場合、広告枠が高さ 0 に潰れたり
 * 逆に巨大な空白を確保したりして UI が崩れる。斜線パターン + 「広告」ラベルの
 * プレースホルダで高さを固定し、実広告が読み込めたときは札より上に重ねて表示する（配信されない ins は透けて札が見える）。
 */
@Component({
    selector: 'app-ad-placeholder',
    templateUrl: './ad-placeholder.component.html',
    styleUrl: './ad-placeholder.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AdsenseUnitComponent],
})
export class AdPlaceholderComponent {
    readonly adSlot = input.required<number>();
    /** URL が変わる遷移のたびに広告を取り直すか。 */
    readonly refreshOnNavigation = input<boolean>(true);
    /** banner は高さ 100px。tall はスマホ 100px・lg 以上 250px。 */
    readonly size = input<'banner' | 'tall'>('banner');

    readonly #router = inject(Router);
    readonly #platformId = inject(PLATFORM_ID);
    readonly #loader = inject(AdsenseScriptLoader);

    /** サーバーとハイドレーション中は false のまま（SSR の HTML と食い違わせない）。 */
    protected readonly rendered = signal(false);
    /** 増えると app-adsense-unit が作り直され、広告を取り直す。 */
    protected readonly renderKey = signal(0);
    /** 縞の箱の高さ（px）。描いた時点の値で、画面幅を変えても追従しない。 */
    protected readonly boxHeight = signal(0);
    protected readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

    constructor() {
        afterNextRender(() => {
            if (!isPlatformBrowser(this.#platformId)) {
                return;
            }
            const height = this.box().nativeElement.clientHeight;
            // 箱が隠れていて高さ 0 のときは、高さ 0 の広告を取らない
            if (height === 0) {
                return;
            }
            this.boxHeight.set(height);
            this.#loader.load();
            this.rendered.set(true);
        });

        let lastUrl = this.#router.url;
        this.#router.events
            .pipe(
                filter((e): e is NavigationEnd => e instanceof NavigationEnd),
                takeUntilDestroyed(),
            )
            .subscribe((e) => {
                if (e.urlAfterRedirects === lastUrl) {
                    return;
                }
                lastUrl = e.urlAfterRedirects;
                if (this.refreshOnNavigation()) {
                    this.renderKey.update((k) => k + 1);
                }
            });
    }
}
