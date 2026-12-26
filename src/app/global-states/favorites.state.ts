import { patchState, signalStore, withMethods, withState } from '@ngrx/signals';
import { withAppDevtools } from '../core/store-features/with-app-devtools';
import { withSettingsStorage } from '../core/store-features/with-settings-storage';

/** お気に入りに入れられるもの（docs/superpowers/specs/2026-12-25-favorites-design.md） */
export type FavoriteKind = 'formation' | 'operation';

export interface FavoriteItem {
    kind: FavoriteKind;
    number: string;
}

export const MAX_FAVORITES = 10;

type State = {
    /** 入れた順 */
    items: FavoriteItem[];
};

const initialState: State = {
    items: [],
};

const same = (a: FavoriteItem, kind: FavoriteKind, number: string): boolean =>
    a.kind === kind && a.number === number;

/** お気に入りの編成と運番。端末にだけ保存する（ログインしない人も使う） */
export const FavoritesState = signalStore(
    { providedIn: 'root' },
    withState<State>(initialState),
    withMethods((store) => ({
        has(kind: FavoriteKind, number: string): boolean {
            const n = number.trim();
            return store.items().some((item) => same(item, kind, n));
        },
        /** 入っていれば外し、無ければ入れる。上限なら入れずに full、空の番号は ignored */
        toggle(item: FavoriteItem): 'added' | 'removed' | 'full' | 'ignored' {
            const number = item.number.trim();
            if (!number) return 'ignored';
            const items = store.items();
            if (items.some((i) => same(i, item.kind, number))) {
                patchState(store, {
                    items: items.filter((i) => !same(i, item.kind, number)),
                });
                return 'removed';
            }
            if (items.length >= MAX_FAVORITES) return 'full';
            patchState(store, {
                items: [...items, { kind: item.kind, number }],
            });
            return 'added';
        },
        remove(item: FavoriteItem): void {
            const number = item.number.trim();
            const items = store.items();
            // 入っていなければ作り直さない（取り直しと保存を招かない）
            if (!items.some((i) => same(i, item.kind, number))) return;
            patchState(store, {
                items: items.filter((i) => !same(i, item.kind, number)),
            });
        },
    })),
    withSettingsStorage<State>({ key: 'FavoritesState', fields: ['items'] }),
    withAppDevtools('FavoritesState'),
);
