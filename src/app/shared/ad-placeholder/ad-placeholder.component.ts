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
 * 広告が届いたら斜線・点線の縁・札を消し、枠を無地にする。
 */
@Component({
    selector: 'app-ad-placeholder',
    templateUrl: './ad-placeholder.component.html',
    styleUrl: './ad-placeholder.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [AdsenseUnitComponent],
    // 広告ブロッカーなどでスクリプトが読めなかったら、空の枠を出し続けず畳む。
    // ページの class（tw-block など）より強い inline の display で隠す
    host: { '[style.display]': "failed() ? 'none' : null" },
})
export class AdPlaceholderComponent {
    readonly adSlot = input.required<number>();
    /** URL が変わる遷移のたびに広告を取り直すか。 */
    readonly refreshOnNavigation = input<boolean>(true);
    /**
     * banner は高さ 102px。tall はスマホ 102px・lg 以上 252px。
     * 縁の 1px（上下 2px）を除いた中身が 100px・250px になり、
     * 320x100・728x90・300x250 の広告が入る。
     */
    readonly size = input<'banner' | 'tall'>('banner');

    readonly #router = inject(Router);
    readonly #platformId = inject(PLATFORM_ID);
    readonly #loader = inject(AdsenseScriptLoader);
    protected readonly failed = this.#loader.failed;

    /** サーバーとハイドレーション中は false のまま（SSR の HTML と食い違わせない）。 */
    protected readonly rendered = signal(false);
    /** 増えると app-adsense-unit が作り直され、広告を取り直す。 */
    protected readonly renderKey = signal(0);
    /**
     * 広告が届いた（data-ad-status="filled"）か。届いたら斜線・点線の縁・札を消して無地にする。
     * 枠より小さい広告や地が透明な広告の後ろに、斜線が見えないようにする。高さは変えない（CLS を出さない）。
     */
    protected readonly filled = signal(false);
    /** 縞の箱の高さ（px）。描いた時点の値で、画面幅を変えても追従しない。 */
    protected readonly boxHeight = signal(0);
    protected readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

    /**
     * filled のほか、unfill-optimized も中身が入ったと見る。AdSense の「空の広告枠を埋める」が on だと、
     * 出す広告が無い枠を AdSense が検索ボタン型の広告などで埋め、その印になる（ヘルプ answer/10762946）。
     * 2026-12-26 に本番の運用表・トップ・ダイヤグラムで、埋めた中身の後ろに斜線と札が透けていた。
     */
    protected onStatus(status: string): void {
        this.filled.set(status === 'filled' || status === 'unfill-optimized');
    }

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
                    this.filled.set(false);
                    this.renderKey.update((k) => k + 1);
                }
            });
    }
}
