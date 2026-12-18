import { Route } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminModerationService } from './services/admin-moderation.service';

export const ADMIN_MODERATION_ROUTES: Route[] = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-moderation.component').then(
                (mod) => mod.AdminModerationComponent,
            ),
        providers: [AdminModerationService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '投稿管理',
        },
        runGuardsAndResolvers: 'always',
    },
];
