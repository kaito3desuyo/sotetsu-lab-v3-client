import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
} from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { NotificationService } from 'src/app/core/services/notification.service';
import {
    FavoriteKind,
    FavoritesState,
    MAX_FAVORITES,
} from 'src/app/global-states/favorites.state';

/** 編成・運番をお気に入りに入れたり外したりする星のボタン */
@Component({
    selector: 'app-favorite-toggle',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatIconButton, MatIcon],
    template: `
        @if (number()) {
            <!-- 時刻表の行の矢羽根と同じく 40px 四方。-m-2 で並びの高さは星の 24px のままにする -->
            <button
                type="button"
                mat-icon-button
                class="-tw-m-2 !tw-h-10 !tw-w-10 !tw-p-2"
                [class.tw-text-accent]="isFavorite()"
                [class.tw-text-muted]="!isFavorite()"
                [disabled]="!ready()"
                [attr.aria-pressed]="isFavorite()"
                [attr.aria-label]="
                    isFavorite() ? 'お気に入りから削除' : 'お気に入りに追加'
                "
                (click)="toggle()"
            >
                <mat-icon aria-hidden="true">{{
                    isFavorite() ? 'star' : 'star_border'
                }}</mat-icon>
            </button>
        }
    `,
})
export class FavoriteToggleComponent {
    readonly #favorites = inject(FavoritesState);
    readonly #notification = inject(NotificationService);

    readonly kind = input.required<FavoriteKind>();
    readonly number = input<string | null>(null);

    protected readonly ready = this.#favorites.settingsReady;

    protected readonly isFavorite = computed(() => {
        const number = this.number();
        // items を読んで、入れ外しで描き直す
        this.#favorites.items();
        return !!number && this.#favorites.has(this.kind(), number);
    });

    protected toggle(): void {
        const number = this.number();
        if (!number) return;
        const result = this.#favorites.toggle({ kind: this.kind(), number });
        if (result === 'full') {
            this.#notification.open(
                `お気に入りに追加できるのは ${MAX_FAVORITES} 件までです`,
                'OK',
            );
        }
    }
}
