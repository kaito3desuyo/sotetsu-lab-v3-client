import { Route } from '@angular/router';

export const RECORDS_ROUTES: Route[] = [
    // 'formation' より前に置く（先に 'formation' に当たると 'edit' が残って外れる）
    {
        path: 'formation/edit',
        loadChildren: () =>
            import('./records-formation-edit/records-formation-edit.route').then(
                (mod) => mod.RECORDS_FORMATION_EDIT_ROUTES,
            ),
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
