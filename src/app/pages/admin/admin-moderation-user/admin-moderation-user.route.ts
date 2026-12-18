import { Route } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminModerationUserService } from './services/admin-moderation-user.service';

export const ADMIN_MODERATION_USER_ROUTES: Route[] = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-moderation-user.component').then(
                (mod) => mod.AdminModerationUserComponent,
            ),
        providers: [AdminModerationUserService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '投稿者',
        },
        runGuardsAndResolvers: 'always',
    },
];
