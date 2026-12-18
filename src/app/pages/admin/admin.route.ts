import { Routes } from '@angular/router';
import { editorGuard } from 'src/app/core/guards/role.guard';

/**
 * 管理の画面は editor / manager だけ（editorGuard）。
 * 子に同じ守りを 1 回で掛けるため、パスなしの親に置く。毎回走る（'always'）。
 * /admin そのものにはページを置かない。
 */
export const ADMIN_ROUTES: Routes = [
    {
        path: '',
        canActivate: [editorGuard],
        runGuardsAndResolvers: 'always',
        children: [
            {
                path: 'moderation/users/:userId',
                loadChildren: () =>
                    import('./admin-moderation-user/admin-moderation-user.route').then(
                        (mod) => mod.ADMIN_MODERATION_USER_ROUTES,
                    ),
            },
            {
                path: 'moderation',
                loadChildren: () =>
                    import('./admin-moderation/admin-moderation.route').then(
                        (mod) => mod.ADMIN_MODERATION_ROUTES,
                    ),
            },
        ],
    },
];
