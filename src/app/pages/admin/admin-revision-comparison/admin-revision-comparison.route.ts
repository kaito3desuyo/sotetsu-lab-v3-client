import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminRevisionComparisonService } from './services/admin-revision-comparison.service';

export const ADMIN_REVISION_COMPARISON_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-revision-comparison.component').then(
                (mod) => mod.AdminRevisionComparisonComponent,
            ),
        providers: [AdminRevisionComparisonService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '前のダイヤとの照合',
            description:
                '前のダイヤの列車を 1 グループずつ照合して、新しいダイヤへ入力します。',
        },
    },
];
