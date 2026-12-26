import { Routes } from '@angular/router';
import { legacyRedirect } from 'src/app/core/routing/legacy-redirect';
import { editorGuard, managerGuard } from 'src/app/core/guards/role.guard';

/**
 * 管理の画面は editor / manager だけ（editorGuard）。
 * 子に同じ守りを 1 回で掛けるため、パスなしの親に置く。毎回走る（'always'）。
 * /admin そのものにはページを置かない。
 */
export const ADMIN_ROUTES: Routes = [
    {
        path: '',
        canActivate: [editorGuard],
        runGuardsAndResolvers: 'always',
        children: [
            {
                path: 'timetable/add',
                loadChildren: () =>
                    import('./admin-timetable-edit-form/admin-timetable-edit-form.route').then(
                        (mod) => mod.ADMIN_TIMETABLE_EDIT_FORM_ADD_ROUTES,
                    ),
            },
            {
                path: 'timetable/copy',
                loadChildren: () =>
                    import('./admin-timetable-edit-form/admin-timetable-edit-form.route').then(
                        (mod) => mod.ADMIN_TIMETABLE_EDIT_FORM_COPY_ROUTES,
                    ),
            },
            {
                path: 'timetable/update',
                loadChildren: () =>
                    import('./admin-timetable-edit-form/admin-timetable-edit-form.route').then(
                        (mod) => mod.ADMIN_TIMETABLE_EDIT_FORM_UPDATE_ROUTES,
                    ),
            },
            {
                path: 'timetable',
                pathMatch: 'full',
                redirectTo: legacyRedirect((p) => [
                    '/admin/timetable',
                    'add',
                    p,
                ]),
            },
            {
                path: 'trips',
                loadChildren: () =>
                    import('./admin-trips/admin-trips.route').then(
                        (mod) => mod.ADMIN_TRIPS_ROUTES,
                    ),
            },
            {
                path: 'moderation/users/:userId',
                loadChildren: () =>
                    import('./admin-moderation-user/admin-moderation-user.route').then(
                        (mod) => mod.ADMIN_MODERATION_USER_ROUTES,
                    ),
            },
            {
                path: 'moderation',
                loadChildren: () =>
                    import('./admin-moderation/admin-moderation.route').then(
                        (mod) => mod.ADMIN_MODERATION_ROUTES,
                    ),
            },
            {
                // 詳細のページ（regular-timetable/:calendarId）より前に置く
                path: 'regular-timetable/:calendarId/comparison',
                loadChildren: () =>
                    import('./admin-revision-comparison/admin-revision-comparison.route').then(
                        (mod) => mod.ADMIN_REVISION_COMPARISON_ROUTES,
                    ),
            },
            {
                path: 'regular-timetable/:calendarId',
                loadChildren: () =>
                    import('./admin-regular-timetable-detail/admin-regular-timetable-detail.route').then(
                        (mod) => mod.ADMIN_REGULAR_TIMETABLE_DETAIL_ROUTES,
                    ),
            },
            {
                path: 'regular-timetable',
                loadChildren: () =>
                    import('./admin-regular-timetable/admin-regular-timetable.route').then(
                        (mod) => mod.ADMIN_REGULAR_TIMETABLE_ROUTES,
                    ),
            },
            {
                path: 'special-timetable',
                loadChildren: () =>
                    import('./admin-special-timetable/admin-special-timetable.route').then(
                        (mod) => mod.ADMIN_SPECIAL_TIMETABLE_ROUTES,
                    ),
            },
            {
                path: 'holidays',
                canActivate: [managerGuard],
                loadChildren: () =>
                    import('./admin-holidays/admin-holidays.route').then(
                        (mod) => mod.ADMIN_HOLIDAYS_ROUTES,
                    ),
            },
            {
                path: 'formation-modifications',
                canActivate: [managerGuard],
                loadChildren: () =>
                    import('./admin-formation-modifications/admin-formation-modifications.route').then(
                        (mod) => mod.ADMIN_FORMATION_MODIFICATIONS_ROUTES,
                    ),
            },
        ],
    },
];
