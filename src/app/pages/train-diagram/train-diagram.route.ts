import { Route } from '@angular/router';
import { todaysCalendarOnServerResolver } from 'src/app/core/resolvers/todays-calendar-on-server.resolver';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { specialCalendarListResolver } from 'src/app/core/resolvers/special-calendar-list.resolver';
import { TrainDiagramStore } from './stores/train-diagram.store';
import { TrainDiagramService } from './services/train-diagram.service';

export const TRAIN_DIAGRAM_ROUTES: Route[] = [
    {
        path: '',
        loadComponent: () =>
            import('./train-diagram.component').then(
                (mod) => mod.TrainDiagramComponent,
            ),
        providers: [TrainDiagramService],
        resolve: {
            from: pageResolver(TrainDiagramStore),
            todaysCalendar: todaysCalendarOnServerResolver,
            specialCalendars: specialCalendarListResolver,
        },
        data: {
            title: 'ダイヤグラム',
            description:
                '相鉄線と直通先の列車ダイヤグラム。ダイヤごとに全列車の走りを線で描きます。',
        },
        runGuardsAndResolvers: 'always',
    },
];
