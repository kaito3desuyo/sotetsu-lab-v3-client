import { isPlatformServer } from '@angular/common';
import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    PLATFORM_ID,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { FavoritesState } from 'src/app/global-states/favorites.state';
import { OperationNumberTagComponent } from 'src/app/shared/operation-number-tag/operation-number-tag.component';
import { DashboardStore } from '../../stores/dashboard.store';
import {
    buildFavoriteRows,
    FavoriteRow,
} from '../../utils/build-favorite-rows.util';

/** トップのお気に入り。入れた編成・運番の今日の割り当てを出す（docs/superpowers/specs/2026-12-25-favorites-design.md） */
@Component({
    selector: 'app-dashboard-favorites',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [RouterLink, MatIconButton, MatIcon, OperationNumberTagComponent],
    templateUrl: './dashboard-favorites.component.html',
    // 描かないとき（読み込み前・サーバー）に、並びの gap を 1 つ余分に作らない
    host: { class: 'tw-contents' },
})
export class DashboardFavoritesComponent {
    readonly #favorites = inject(FavoritesState);
    readonly #store = inject(DashboardStore);

    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));

    /**
     * サーバーでは保存を読まないまま「読み込み済み」になるので、ブラウザで読み込んでから描く
     * （トップの HTML は CDN に置かれる。空の案内を焼き込まない）
     */
    protected readonly ready = computed(
        () => !this.#isServer && this.#favorites.settingsReady(),
    );
    protected readonly items = this.#favorites.items;
    /** 行は items から組む。外したものはその場で消え、まだ取れていないものは名前だけ出す */
    protected readonly rows = computed(() =>
        buildFavoriteRows(this.items(), this.#store.favoriteCrossSections()),
    );
    protected readonly failed = this.#store.favoritesFailed;

    protected name(row: FavoriteRow): string {
        return row.kind === 'formation'
            ? `${row.number} 編成`
            : `運番 ${row.number}`;
    }

    protected remove(row: FavoriteRow): void {
        this.#favorites.remove({ kind: row.kind, number: row.number });
    }
}
