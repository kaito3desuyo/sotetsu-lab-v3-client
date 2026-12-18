import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';

export const ADMIN_TIMETABLE_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-timetable.component').then(
                (mod) => mod.AdminTimetableComponent,
            ),
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '列車の追加',
        },
    },
];
