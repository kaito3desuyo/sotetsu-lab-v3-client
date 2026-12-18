import { Route } from '@angular/router';
import { legacyRedirect } from 'src/app/core/routing/legacy-redirect';

export const RECORDS_ROUTES: Route[] = [
    // 'formation' より前に置く（先に 'formation' に当たると 'edit' が残って外れる）
    {
        path: 'formation/edit',
        // formation_number / formation_id は matrix param なので、そのまま引き継ぐ
        redirectTo: legacyRedirect((p) => [
            '/admin/formation-modifications',
            p,
        ]),
    },
    {
        path: 'formation',
        loadChildren: () =>
            import('./records-formation/records-formation.route').then(
                (mod) => mod.RECORDS_FORMATION_ROUTES,
            ),
    },
    {
        path: 'operation',
        loadChildren: () =>
            import('./records-operation/records-operation.route').then(
                (mod) => mod.RECORDS_OPERATION_ROUTES,
            ),
    },
];
