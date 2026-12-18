import { Routes } from '@angular/router';
import { unsavedChangesGuard } from 'src/app/core/guards/unsaved-changes.guard';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { AdminFormationModificationsService } from './services/admin-formation-modifications.service';

export const ADMIN_FORMATION_MODIFICATIONS_ROUTES: Routes = [
    {
        path: '',
        canDeactivate: [unsavedChangesGuard],
        loadComponent: () =>
            import('./admin-formation-modifications.component').then(
                (mod) => mod.AdminFormationModificationsComponent,
            ),
        providers: [AdminFormationModificationsService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '改造の記録の編集',
            description: '編成ごとに、車両の改造の記録を編集します。',
        },
    },
];
