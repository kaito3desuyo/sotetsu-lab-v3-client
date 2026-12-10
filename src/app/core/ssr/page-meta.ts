import { DOCUMENT } from '@angular/common';
import { inject, Injectable } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { environment } from 'src/environments/environment';
import { canonicalPath } from './canonical-url';

const SITE_NAME = 'Sotetsu Lab. v3';

/** index.html の description と同じ。ページが説明を持たないときに使う */
export const DEFAULT_DESCRIPTION =
    '相模鉄道こと相鉄線に関する情報を提供する、相鉄ファンサイトです。運用目撃情報・運用表・時刻表等を公開しています。';

/** SNS のプレビューに出すサイト共通の 1 枚（spec 5.1。ページごとの画像は作らない） */
const OG_IMAGE_PATH = '/assets/icons/android-chrome-512x512.png';

/**
 * ページの題名・説明・OGP を入れる係（spec 5.1）。サーバーで描いた HTML に入り、検索と SNS のプレビューに使われる。
 * ページを開いたときに pageResolver が set を呼び、取ったデータで詳しくするページが setTitle を呼ぶ。
 * noindex が true なら robots を noindex にし、検索の索引から外す。
 * URL があれば、canonical と og:url にそのページの URL（並びと重なりをそろえた形）を入れる。
 */
@Injectable({ providedIn: 'root' })
export class PageMeta {
    readonly #title = inject(Title);
    readonly #meta = inject(Meta);
    readonly #document = inject(DOCUMENT);
    /** 最後に set に渡された、ルート定義の題名 */
    #baseTitle = '';
    /** #baseTitle のあとに setTitle で入れられた、取ったデータで詳しくした題名 */
    #detailedTitle: string | null = null;

    set(params: {
        title?: string;
        description?: string;
        url?: string;
        noindex?: boolean;
    }): void {
        const baseTitle = params.title ?? '';
        // resolver は同じページの再遷移（パラメータの変更・同じ URL への遷移）でも走る。
        // そのたびに題名をルート定義の題名へ戻すと、ページ側の effect は題名の元の値が
        // 変わらない限り再実行されず、詳しい題名が消えたままになる。
        // 同じページ（題名が同じ）なら、直前に入れた詳しい題名を保つ
        if (baseTitle === this.#baseTitle && this.#detailedTitle !== null) {
            this.#applyTitle(this.#detailedTitle);
        } else {
            this.#baseTitle = baseTitle;
            this.#detailedTitle = null;
            this.#applyTitle(baseTitle);
        }
        const description = params.description ?? DEFAULT_DESCRIPTION;
        this.#meta.updateTag({ name: 'description', content: description });
        this.#meta.updateTag({
            property: 'og:description',
            content: description,
        });
        this.#meta.updateTag({ property: 'og:type', content: 'website' });
        this.#meta.updateTag({ property: 'og:site_name', content: SITE_NAME });
        this.#meta.updateTag({ property: 'og:locale', content: 'ja_JP' });
        this.#meta.updateTag({
            property: 'og:image',
            content: environment.siteUrl + OG_IMAGE_PATH,
        });
        this.#meta.updateTag({ name: 'twitter:card', content: 'summary' });
        if (params.noindex === true) {
            this.#meta.updateTag({ name: 'robots', content: 'noindex' });
        } else {
            this.#meta.removeTag('name="robots"');
        }
        if (params.url === undefined) {
            this.#meta.removeTag('property="og:url"');
            this.#canonicalLink()?.remove();
        } else {
            const url = environment.siteUrl + canonicalPath(params.url);
            this.#meta.updateTag({ property: 'og:url', content: url });
            const link =
                this.#canonicalLink() ?? this.#document.createElement('link');
            link.setAttribute('rel', 'canonical');
            link.setAttribute('href', url);
            if (!link.isConnected) this.#document.head.appendChild(link);
        }
    }

    #canonicalLink(): HTMLLinkElement | null {
        return this.#document.head.querySelector('link[rel="canonical"]');
    }

    /** 取ったデータで題名を詳しくするとき。題名と og:title だけ替える */
    setTitle(title: string): void {
        this.#detailedTitle = title;
        this.#applyTitle(title);
    }

    /** 詳しくした題名を捨て、ルート定義の題名に戻す（見つからない表示から戻るとき） */
    clearDetailedTitle(): void {
        this.#detailedTitle = null;
        this.#applyTitle(this.#baseTitle);
    }

    #applyTitle(title: string): void {
        const full = title ? `${title} - ${SITE_NAME}` : SITE_NAME;
        this.#title.setTitle(full);
        this.#meta.updateTag({ property: 'og:title', content: full });
    }
}
