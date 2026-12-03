import { Routes } from '@angular/router';
import { managerGuard } from 'src/app/core/guards/manager.guard';
import { unsavedChangesGuard } from 'src/app/core/guards/unsaved-changes.guard';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { RecordsFormationEditService } from './services/records-formation-edit.service';

export const RECORDS_FORMATION_EDIT_ROUTES: Routes = [
    {
        path: '',
        canActivate: [managerGuard],
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
            import('./records-formation-edit.component').then(
                (mod) => mod.RecordsFormationEditComponent,
            ),
        providers: [RecordsFormationEditService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '改造の記録の編集',
            description: '編成ごとに、車両の改造の記録を編集します。',
        },
    },
];
