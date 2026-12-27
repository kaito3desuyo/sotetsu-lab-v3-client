import { isPlatformServer } from '@angular/common';
import {
    afterNextRender,
    ChangeDetectionStrategy,
    Component,
    computed,
    ElementRef,
    inject,
    Injector,
    PLATFORM_ID,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { FavoritesState } from 'src/app/global-states/favorites.state';
import { TodaysOperationListState } from 'src/app/global-states/todays-operation-list.state';
import { toAccessibleNumber } from 'src/app/shared/accessible-number.util';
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
    styleUrl: './dashboard-favorites.component.scss',
    // 描かないとき（読み込み前・サーバー）に、並びの gap を 1 つ余分に作らない
    host: { class: 'tw-contents' },
})
export class DashboardFavoritesComponent {
    readonly #favorites = inject(FavoritesState);
    readonly #store = inject(DashboardStore);
    readonly #todaysOperations = inject(TodaysOperationListState);
    readonly #host: ElementRef<HTMLElement> = inject(ElementRef);
    readonly #injector = inject(Injector);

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
        buildFavoriteRows(
            this.items(),
            this.#store.favoriteCrossSections(),
            new Set(
                this.#todaysOperations
                    .todaysOperations()
                    .map((o) => o.operationNumber),
            ),
        ),
    );
    protected readonly failed = this.#store.favoritesFailed;

    protected name(row: FavoriteRow): string {
        return row.kind === 'formation'
            ? `${row.number} 編成`
            : `運番 ${row.number}`;
    }

    /** 割り当てが分からないときの文（absence ごと） */
    protected absenceText(row: FavoriteRow): string {
        switch (row.absence) {
            case 'not-running':
                return '今日のダイヤにこの運用はありません';
            case 'unknown':
                return row.kind === 'formation'
                    ? '今日の運用は不明です'
                    : '今日の編成は不明です';
            default:
                return '今日の目撃情報はまだありません';
        }
    }

    /** 行のリンクの読み上げ名。「?」は読まれないので、推定は「（推定）」で伝える（リアルタイムと同じ） */
    protected accessibleName(row: FavoriteRow): string {
        const parts = [this.name(row)];
        if (row.pending) {
            if (!this.failed()) parts.push('今日の充当状況を読み込んでいます');
        } else if (row.counterpart === null) {
            parts.push(this.absenceText(row));
        } else {
            parts.push(
                `今日 ${toAccessibleNumber(
                    row.kind === 'formation' ? '運用' : '編成',
                    row.counterpart,
                    row.inferred,
                )}`,
            );
        }
        if (!row.pending && row.sightedAt) {
            parts.push(`${row.sightedAt} に目撃`);
        }
        return parts.join('、');
    }

    /** 外したら、次の行の削除ボタンへ（最後なら前の行、1 行も無ければ見出しへ）フォーカスを移す */
    protected remove(row: FavoriteRow, index: number): void {
        this.#favorites.remove({ kind: row.kind, number: row.number });
        afterNextRender(
            () => {
                const host = this.#host.nativeElement;
                const buttons = host.querySelectorAll<HTMLElement>(
                    '[data-favorite-remove]',
                );
                const next =
                    buttons[Math.min(index, buttons.length - 1)] ??
                    host.querySelector<HTMLElement>('h2');
                next?.focus();
            },
            { injector: this.#injector },
        );
    }
}
