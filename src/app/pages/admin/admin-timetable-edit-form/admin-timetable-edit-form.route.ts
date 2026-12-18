import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminTimetableEditFormService } from './services/admin-timetable-edit-form.service';
import { EAdminTimetableEditFormMode } from './enums/admin-timetable-edit-form.enum';
import { AdminTimetableEditFormDraftStore } from './stores/admin-timetable-edit-form-draft.store';

/**
 * B8-5 / 30-architecture.md §1.2: add/copy/update の 3 ページを
 * 単一コンポーネント（AdminTimetableEditFormComponent）+ mode に統合する。
 * URL は add|copy|update の各パス直下で calendar_id / trip_direction / trip_block_id を
 * すべて matrix param で受ける（timetable-station 等と同じ matrix param 慣習・snake_case）。
 */
function buildRoutes(mode: EAdminTimetableEditFormMode, title: string): Routes {
    return [
        {
            path: '',
            loadComponent: () =>
                import('./admin-timetable-edit-form.component').then(
                    (mod) => mod.AdminTimetableEditFormComponent,
                ),
            providers: [AdminTimetableEditFormService],
            resolve: {
                from: pageResolver(AdminTimetableEditFormDraftStore),
            },
            data: {
                title,
                mode,
            },
        },
    ];
}

export const ADMIN_TIMETABLE_EDIT_FORM_ADD_ROUTES: Routes = buildRoutes(
    EAdminTimetableEditFormMode.ADD,
    '列車を追加する',
);

export const ADMIN_TIMETABLE_EDIT_FORM_COPY_ROUTES: Routes = buildRoutes(
    EAdminTimetableEditFormMode.COPY,
    '列車をコピーして追加する',
);

export const ADMIN_TIMETABLE_EDIT_FORM_UPDATE_ROUTES: Routes = buildRoutes(
    EAdminTimetableEditFormMode.UPDATE,
    '列車を編集する',
);
