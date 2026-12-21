import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminRegularTimetableDetailService } from './services/admin-regular-timetable-detail.service';

export const ADMIN_REGULAR_TIMETABLE_DETAIL_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-regular-timetable-detail.component').then(
                (mod) => mod.AdminRegularTimetableDetailComponent,
            ),
        providers: [AdminRegularTimetableDetailService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '定期ダイヤ',
            description: '定期ダイヤの運用番号を管理します。',
        },
    },
];
