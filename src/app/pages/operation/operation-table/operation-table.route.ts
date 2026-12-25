import { Route } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { specialCalendarListResolver } from 'src/app/core/resolvers/special-calendar-list.resolver';
import { todaysCalendarOnServerResolver } from 'src/app/core/resolvers/todays-calendar-on-server.resolver';
import { OperationTableService } from './services/operation-table.service';
import { OperationTableStore } from './stores/operation-table.store';

export const OPERATION_TABLE_ROUTES: Route[] = [
    {
        path: '',
        loadComponent: () =>
            import('./operation-table.component').then(
                (mod) => mod.OperationTableComponent,
            ),
        providers: [OperationTableService],
        resolve: {
            from: pageResolver(OperationTableStore),
            todaysCalendar: todaysCalendarOnServerResolver,
            specialCalendars: specialCalendarListResolver,
        },
        data: {
            title: '運用表',
            description:
                '相鉄線の運用表。ダイヤごとに、各運用が受け持つ列車を順に並べます。',
        },
    },
];
