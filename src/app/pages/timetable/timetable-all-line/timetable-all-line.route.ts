import { Routes } from '@angular/router';
import {
    PageRouteData,
    pageResolver,
} from 'src/app/core/resolvers/page.resolver';
import { specialCalendarListResolver } from 'src/app/core/resolvers/special-calendar-list.resolver';
import { todaysCalendarOnServerResolver } from 'src/app/core/resolvers/todays-calendar-on-server.resolver';
import { TimetableAllLineService } from './services/timetable-all-line.service';

export const TIMETABLE_ALL_LINE_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./timetable-all-line.component').then(
                (mod) => mod.TimetableAllLineComponent,
            ),
        providers: [TimetableAllLineService],
        resolve: {
            from: pageResolver(),
            todaysCalendar: todaysCalendarOnServerResolver,
            specialCalendars: specialCalendarListResolver,
        },
        data: {
            title: '全線時刻表',
            description:
                '相鉄線と直通先の全線時刻表。ダイヤ・方向ごとに、全列車の各駅の時刻を並べます。',
            // 列車 1 本の表示は全線の表と中身が重なるので、検索の索引から外す
            noindexParams: ['trip_block_id'],
        } satisfies PageRouteData,
        runGuardsAndResolvers: 'always',
    },
];
