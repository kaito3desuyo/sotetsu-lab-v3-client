import { inject } from '@angular/core';
import {
    Params,
    PartialMatchRouteSnapshot,
    RedirectFunction,
    Router,
    UrlCreationOptions,
} from '@angular/router';

/**
 * 古い URL を新しい URL へ送る redirectTo を作る。
 * パスのパラメータ・マトリックスパラメータは `commands` に渡され、
 * クエリパラメータとフラグメントはそのまま引き継ぐ。
 */
export function legacyRedirect(
    commands: (params: Params) => unknown[],
): RedirectFunction {
    return ({ params, queryParams, fragment }: PartialMatchRouteSnapshot) => {
        const extras: UrlCreationOptions = { queryParams };
        if (fragment !== null) {
            extras.fragment = fragment;
        }
        return inject(Router).createUrlTree(commands(params), extras);
    };
}
