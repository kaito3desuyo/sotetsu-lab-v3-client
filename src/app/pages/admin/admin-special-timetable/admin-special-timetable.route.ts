import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminSpecialTimetableService } from './services/admin-special-timetable.service';

export const ADMIN_SPECIAL_TIMETABLE_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-special-timetable.component').then(
                (mod) => mod.AdminSpecialTimetableComponent,
            ),
        providers: [AdminSpecialTimetableService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '臨時ダイヤ',
            description: '臨時ダイヤの運転日・列車・運用を管理します。',
        },
    },
];
