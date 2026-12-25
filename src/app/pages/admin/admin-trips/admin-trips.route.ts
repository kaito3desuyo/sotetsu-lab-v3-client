import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { specialCalendarListResolver } from 'src/app/core/resolvers/special-calendar-list.resolver';
import { AdminTripsService } from './services/admin-trips.service';

export const ADMIN_TRIPS_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./admin-trips.component').then(
                (mod) => mod.AdminTripsComponent,
            ),
        providers: [AdminTripsService],
        resolve: {
            from: pageResolver(),
            specialCalendars: specialCalendarListResolver,
        },
        data: {
            title: '列車',
            description:
                '列車を探して、編集・コピー・グループの変更・削除をします。',
        },
    },
];
