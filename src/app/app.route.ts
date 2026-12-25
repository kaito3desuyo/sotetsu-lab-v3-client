import { Routes } from '@angular/router';
import {
    maintenanceGuard,
    noMaintenanceGuard,
} from './core/guards/maintenance.guard';
import {
    LOAD_ERROR_PATH,
    loadErrorTitleResolver,
} from './core/errors/initial-load-error';
import { legacyRedirect } from './core/routing/legacy-redirect';
import { initialDataResolver } from './core/resolvers/initial-data.resolver';
import { LoadErrorComponent } from './pages/load-error/load-error.component';

export const APP_ROUTES: Routes = [
    {
        path: '',
        loadChildren: () =>
            import('./pages/dashboard/dashboard.route').then(
                (mod) => mod.DASHBOARD_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        path: 'operation',
        loadChildren: () =>
            import('./pages/operation/operation.route').then(
                (mod) => mod.OPERATION_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        path: 'timetable',
        loadChildren: () =>
            import('./pages/timetable/timetable.route').then(
                (mod) => mod.TIMETABLE_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        // N1 ダイヤグラム: D-10（35-architecture-new-pages.md §4）によりサイドナビの
        // トップレベルに置く。パス・物理配置ともユーザー指示（2026-07-07）で変更:
        // 仕様§98 の /diagram → /train-diagram、仕様§2 の pages/timetable/timetable-diagram/
        // → pages/train-diagram/（N2 の pages/train-location/ と対称にするため）。
        path: 'train-diagram',
        loadChildren: () =>
            import('./pages/train-diagram/train-diagram.route').then(
                (mod) => mod.TRAIN_DIAGRAM_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        // N2 列車位置情報: D-10（35-architecture-new-pages.md §4）によりサイドナビの
        // トップレベルに置く。物理配置は pages/train-location/（N1 の pages/train-diagram/ と対称）。
        path: 'train-location',
        loadChildren: () =>
            import('./pages/train-location/train-location.route').then(
                (mod) => mod.TRAIN_LOCATION_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        // M18 投稿管理。editor / manager だけ（守りは pages/admin/admin.route.ts）。SSR では描かない
        path: 'admin',
        loadChildren: () =>
            import('./pages/admin/admin.route').then((mod) => mod.ADMIN_ROUTES),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        // 古い /moderation を /admin/moderation へ送る（マトリックス・クエリ・フラグメントごと）
        path: 'moderation',
        children: [
            {
                path: 'users/:userId',
                redirectTo: legacyRedirect(({ userId, ...rest }) => [
                    '/admin/moderation/users',
                    userId,
                    rest,
                ]),
            },
            {
                path: '',
                pathMatch: 'full',
                redirectTo: legacyRedirect((p) => ['/admin/moderation', p]),
            },
        ],
    },
    {
        // M13 マイページ。ログイン中で viewer でない人だけ（守りは my-page.route.ts）。SSR では描かない
        path: 'my-page',
        loadChildren: () =>
            import('./pages/my-page/my-page.route').then(
                (mod) => mod.MY_PAGE_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        path: 'library',
        loadChildren: () =>
            import('./pages/library/library.route').then(
                (mod) => mod.LIBRARY_ROUTES,
            ),
    },
    {
        path: 'records',
        loadChildren: () =>
            import('./pages/records/records.route').then(
                (mod) => mod.RECORDS_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        path: 'privacy-policy',
        loadChildren: () =>
            import('./pages/privacy-policy/privacy-policy.route').then(
                (mod) => mod.PRIVACY_POLICY_ROUTES,
            ),
    },
    {
        path: 'disclaimer',
        loadChildren: () =>
            import('./pages/disclaimer/disclaimer.route').then(
                (mod) => mod.DISCLAIMER_ROUTES,
            ),
    },
    {
        path: 'guide',
        loadChildren: () =>
            import('./pages/guide/guide.route').then((mod) => mod.GUIDE_ROUTES),
    },
    {
        path: 'glossary',
        loadChildren: () =>
            import('./pages/glossary/glossary.route').then(
                (mod) => mod.GLOSSARY_ROUTES,
            ),
    },
    {
        path: 'login',
        loadChildren: () =>
            import('./pages/login/login.route').then((mod) => mod.LOGIN_ROUTES),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        path: 'register',
        loadChildren: () =>
            import('./pages/register/register.route').then(
                (mod) => mod.REGISTER_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
    {
        path: 'maintenance',
        loadChildren: () =>
            import('./pages/maintenance/maintenance.route').then(
                (mod) => mod.MAINTENANCE_ROUTES,
            ),
        canActivate: [noMaintenanceGuard],
    },
    {
        // 最初の読み込みに失敗したときの画面（core/errors/initial-load-error.ts）。アドレス欄には出ない。
        // 遅延読み込みにしない。サービスワーカーが部品を持つ前の初回の訪問で部品が取れないと、
        // 部品の失敗の扱い（app.component）がこの画面の URL へ読み込み直してしまう。
        // 守りも共通のデータの取得も付けない（失敗したのがそれらで、pageResolver は初期化の完了を待ち続けてしまう）
        path: LOAD_ERROR_PATH,
        component: LoadErrorComponent,
        resolve: {
            // 開こうとしたページの題をヘッダーに出す
            title: loadErrorTitleResolver,
        },
    },
    {
        // どのページにも当たらない URL。以前はナビゲーションのエラーの通知だけが出ていた
        path: '**',
        loadChildren: () =>
            import('./pages/not-found/not-found.route').then(
                (mod) => mod.NOT_FOUND_ROUTES,
            ),
        canActivate: [maintenanceGuard],
        resolve: {
            from: initialDataResolver,
        },
        runGuardsAndResolvers: 'always',
    },
];
