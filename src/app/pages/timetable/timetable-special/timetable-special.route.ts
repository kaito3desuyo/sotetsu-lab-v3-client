import { Routes } from '@angular/router';
import { pageResolver } from 'src/app/core/resolvers/page.resolver';
import { TimetableSpecialService } from './services/timetable-special.service';

export const TIMETABLE_SPECIAL_ROUTES: Routes = [
    {
        path: '',
        loadComponent: () =>
            import('./timetable-special.component').then(
                (mod) => mod.TimetableSpecialComponent,
            ),
        providers: [TimetableSpecialService],
        resolve: {
            from: pageResolver(),
        },
        data: {
            title: '臨時ダイヤの管理',
            description:
                '臨時ダイヤを作成・編集し、運転日・置き換える列車・運用を管理します。',
        },
    },
];
