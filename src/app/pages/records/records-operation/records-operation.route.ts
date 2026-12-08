import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { RecordsOperationService } from './services/records-operation.service';

export const RECORDS_OPERATION_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./records-operation.component').then(
                (mod) => mod.RecordsOperationComponent,
            ),
        providers: [RecordsOperationService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '運用の記録',
            description:
                '運用番号ごとに、月のカレンダーで日々の編成を確認できます。今日の編成と、その月に最後に目撃された日も表示します。',
        },
    },
];
