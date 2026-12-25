import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminHolidaysService } from './services/admin-holidays.service';

export const ADMIN_HOLIDAYS_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-holidays.component').then(
                (mod) => mod.AdminHolidaysComponent,
            ),
        providers: [AdminHolidaysService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '祝日',
            description: '平日ダイヤと土休日ダイヤに登録する祝日を管理します。',
        },
    },
];
