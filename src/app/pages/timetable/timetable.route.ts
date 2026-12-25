import { Routes } from '@angular/router';
import { legacyRedirect } from 'src/app/core/routing/legacy-redirect';

export const TIMETABLE_ROUTES: Routes = [
    {
        path: 'all-line',
        loadChildren: () =>
            import('./timetable-all-line/timetable-all-line.route').then(
                (mod) => mod.TIMETABLE_ALL_LINE_ROUTES,
            ),
    },
    {
        path: 'station',
        loadChildren: () =>
            import('./timetable-station/timetable-station.route').then(
                (mod) => mod.TIMETABLE_STATION_ROUTES,
            ),
    },
    {
        path: 'formation',
        loadChildren: () =>
            import('./timetable-formation/timetable-formation.route').then(
                (mod) => mod.TIMETABLE_FORMATION_ROUTES,
            ),
    },
    {
        path: 'operation',
        loadChildren: () =>
            import('./timetable-operation/timetable-operation.route').then(
                (mod) => mod.TIMETABLE_OPERATION_ROUTES,
            ),
    },
    {
        // calendar_id / trip_direction / trip_block_id は matrix param なので、そのまま引き継ぐ
        path: 'add',
        redirectTo: legacyRedirect((p) => ['/admin/timetable/add', p]),
    },
    {
        path: 'copy',
        redirectTo: legacyRedirect((p) => ['/admin/timetable/copy', p]),
    },
    {
        path: 'update',
        redirectTo: legacyRedirect((p) => ['/admin/timetable/update', p]),
    },
    {
        path: 'special',
        redirectTo: legacyRedirect((p) => ['/admin/special-timetable', p]),
    },
];
