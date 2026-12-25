import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminRegularTimetableService } from './services/admin-regular-timetable.service';

export const ADMIN_REGULAR_TIMETABLE_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-regular-timetable.component').then(
                (mod) => mod.AdminRegularTimetableComponent,
            ),
        providers: [AdminRegularTimetableService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '定期ダイヤ',
            description:
                '定期ダイヤを改正ごとに表示し、改正の作成と運用番号の管理を行います。',
        },
    },
];
