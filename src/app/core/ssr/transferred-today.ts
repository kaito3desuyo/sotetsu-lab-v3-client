import { StateKey, TransferState } from '@angular/core';
import { railwayDateKey } from 'src/app/core/utils/railway-day';

/**
 * サーバーが決めた「今日」（営業日 yyyy-MM-dd）を TransferState に積み、ブラウザは最初の 1 回だけそれを使う。
 * 日の境目や年の変わり目にサーバーとブラウザの日付が分かれても、描く内容が HTML とずれない（hydration のずれを防ぐ）。
 * 2 回目以降と、サーバーが積んでいないときは、そのときの営業日を返す
 */
export function transferredToday(
    transferState: TransferState,
    isServer: boolean,
    key: StateKey<string>,
): string {
    if (isServer) {
        const today = railwayDateKey();
        transferState.set(key, today);
        return today;
    }
    if (transferState.hasKey(key)) {
        const today = transferState.get(key, railwayDateKey());
        transferState.remove(key);
        return today;
    }
    return railwayDateKey();
}
