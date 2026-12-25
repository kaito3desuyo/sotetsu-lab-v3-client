import { inject } from '@angular/core';
import { Router, type CanActivateFn } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { ROUTE_CHECK_MAX_AGE_MS } from 'src/app/core/query-cache/route-check-max-age';
import { NotificationService } from 'src/app/core/services/notification.service';
import { safeReturnTo } from 'src/app/core/utils/return-to';
import { TokenState } from 'src/app/global-states/token.state';
import { UserState } from 'src/app/global-states/user.state';

/**
 * 権限で入れる人を絞るガードを作る。
 * ガードは親ルートの initialDataResolver より先に走るので、直接開いたときは利用者の状態がまだ空。
 * そこで resolver と同じ取得（トークンと profile、ROUTE_CHECK_MAX_AGE_MS の使い回し）をここで先に済ませる。
 */
export function createRoleGuard(options: {
    allow: (user: InstanceType<typeof UserState>) => boolean;
    deniedMessage: string;
}): CanActivateFn {
    return async (route, state) => {
        const router = inject(Router);
        const notification = inject(NotificationService);
        const tokenState = inject(TokenState);
        const userState = inject(UserState);

        await Promise.all([
            lastValueFrom(
                tokenState.fetch({ maxAgeMs: ROUTE_CHECK_MAX_AGE_MS }),
            ),
            lastValueFrom(
                userState.fetch({ maxAgeMs: ROUTE_CHECK_MAX_AGE_MS }),
            ),
        ]);

        if (options.allow(userState)) {
            return true;
        }

        if (!userState.userId()) {
            return router.createUrlTree(['/login'], {
                queryParams: { return_to: safeReturnTo(state.url) },
            });
        }

        notification.open(options.deniedMessage, 'OK');
        return router.parseUrl('/');
    };
}

/** 管理の画面（時刻表の入力・投稿管理など）は editor と manager */
export const editorGuard: CanActivateFn = createRoleGuard({
    allow: (user) => user.canEditTimetable(),
    deniedMessage: '管理の画面を開く権限がありません',
});

/** 改造の記録の編集は manager だけ */
export const managerGuard: CanActivateFn = createRoleGuard({
    allow: (user) => user.isManager(),
    deniedMessage: 'この画面を開く権限がありません',
});
