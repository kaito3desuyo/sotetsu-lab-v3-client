import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRouteSnapshot, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { APP_ROUTES } from 'src/app/app.route';
import { NotificationService } from 'src/app/core/services/notification.service';
import { TokenState } from 'src/app/global-states/token.state';
import { UserService } from 'src/app/libs/user/usecase/user.service';
import { RECORDS_ROUTES } from 'src/app/pages/records/records.route';
import { TIMETABLE_ROUTES } from 'src/app/pages/timetable/timetable.route';
import { ADMIN_ROUTES } from './admin.route';
import { ADMIN_REVISION_COMPARISON_ROUTES } from './admin-revision-comparison/admin-revision-comparison.route';

@Component({ template: '' })
class DummyComponent {}

describe('ADMIN_ROUTES と古い /moderation・/timetable の転送', () => {
    let router: Router;
    let notificationOpen: jest.Mock;

    function setup(role: string | null) {
        notificationOpen = jest.fn();
        document.cookie = role
            ? 'loggedIn=true; path=/'
            : 'loggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
        const moderation = APP_ROUTES.find((r) => r.path === 'moderation');
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    // 守りと転送だけを確かめるため、guard と resolver は外して本物の経路表の形を使う
                    {
                        path: 'moderation',
                        children: moderation?.children,
                    },
                    {
                        path: 'timetable',
                        children: TIMETABLE_ROUTES.filter((r) =>
                            ['add', 'copy', 'update', 'special'].includes(
                                r.path ?? '',
                            ),
                        ),
                    },
                    {
                        path: 'admin',
                        // 遷移先の画面そのものは読み込まず、親の守りだけを本物のまま使う
                        children: ADMIN_ROUTES.map((r) => ({
                            ...r,
                            children: r.children?.map(
                                ({ loadChildren, ...child }) =>
                                    child.redirectTo
                                        ? child
                                        : child.path?.endsWith('/comparison')
                                          ? {
                                                // 本物と同じく、パスなしの子の中でパラメータを読む
                                                ...child,
                                                children: [
                                                    {
                                                        path: '',
                                                        component:
                                                            DummyComponent,
                                                    },
                                                ],
                                            }
                                          : {
                                                ...child,
                                                component: DummyComponent,
                                            },
                            ),
                        })),
                    },
                    { path: 'records', children: RECORDS_ROUTES },
                    { path: 'login', component: DummyComponent },
                    { path: '', component: DummyComponent },
                ]),
                {
                    provide: NotificationService,
                    useValue: { open: notificationOpen },
                },
                {
                    provide: TokenState,
                    useValue: { fetch: () => of(undefined) },
                },
                {
                    provide: UserService,
                    useValue: {
                        getProfile: () =>
                            of(
                                role
                                    ? {
                                          userId: 'u1',
                                          username: 'x',
                                          displayName: 'X',
                                          role,
                                      }
                                    : null,
                            ),
                    },
                },
            ],
        });
        router = TestBed.inject(Router);
    }

    afterEach(() => {
        document.cookie =
            'loggedIn=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    });

    it('ゲストが /moderation を開くと、/admin/moderation を戻り先にして /login へ行く', async () => {
        setup(null);

        await router.navigateByUrl('/moderation');

        expect(decodeURIComponent(router.url)).toBe(
            '/login?return_to=/admin/moderation',
        );
    });

    it('/moderation;x=1 のマトリックスパラメータを /admin/moderation へ引き継ぐ', async () => {
        setup('editor');

        await router.navigateByUrl('/moderation;x=1');

        expect(router.url).toBe('/admin/moderation;x=1');
    });

    it('ゲストが /moderation/users/u1 を開くと、/admin/moderation/users/u1 を戻り先にして /login へ行く', async () => {
        setup(null);

        await router.navigateByUrl('/moderation/users/u1');

        expect(decodeURIComponent(router.url)).toBe(
            '/login?return_to=/admin/moderation/users/u1',
        );
    });

    it('reporter が /admin/moderation を開くと / に戻り、案内を出す', async () => {
        setup('reporter');

        await router.navigateByUrl('/admin/moderation');

        expect(router.url).toBe('/');
        expect(notificationOpen).toHaveBeenCalledWith(
            '管理の画面を開く権限がありません',
            'OK',
        );
    });

    describe.each(['add', 'copy', 'update'])('古い /timetable/%s', (name) => {
        it(`マトリックスパラメータを引き継いで /admin/timetable/${name} へ送る`, async () => {
            setup('editor');

            await router.navigateByUrl(
                `/timetable/${name};calendar_id=c1;trip_block_id=b1`,
            );

            expect(router.url).toBe(
                `/admin/timetable/${name};calendar_id=c1;trip_block_id=b1`,
            );
        });
    });

    it('古い /timetable/special を /admin/special-timetable へ送る', async () => {
        setup('editor');

        await router.navigateByUrl('/timetable/special');

        expect(router.url).toBe('/admin/special-timetable');
    });

    it('ゲストが /timetable/special を開くと、/admin/special-timetable を戻り先にして /login へ行く', async () => {
        setup(null);

        await router.navigateByUrl('/timetable/special');

        expect(decodeURIComponent(router.url)).toBe(
            '/login?return_to=/admin/special-timetable',
        );
    });

    it('ゲストが /admin/timetable/update を開くと /login へ行く', async () => {
        setup(null);

        await router.navigateByUrl(
            '/timetable/update;calendar_id=c1;trip_block_id=b1',
        );

        expect(decodeURIComponent(router.url)).toBe(
            '/login?return_to=/admin/timetable/update;calendar_id=c1;trip_block_id=b1',
        );
    });

    it('editor は /admin/regular-timetable を開ける', async () => {
        setup('editor');

        await router.navigateByUrl('/admin/regular-timetable');

        expect(router.url).toBe('/admin/regular-timetable');
        expect(notificationOpen).not.toHaveBeenCalled();
    });

    it('editor は /admin/regular-timetable/<uuid> を開ける', async () => {
        setup('editor');
        const url =
            '/admin/regular-timetable/11111111-1111-4111-8111-111111111111';

        await router.navigateByUrl(url);

        expect(router.url).toBe(url);
        expect(notificationOpen).not.toHaveBeenCalled();
    });

    describe('前のダイヤとの照合', () => {
        const calendarId = '11111111-1111-4111-8111-111111111111';

        /** 開いたページまでの経路を、外側から順に並べる */
        function matchedRoutes(): ActivatedRouteSnapshot[] {
            const routes: ActivatedRouteSnapshot[] = [];
            let snapshot: ActivatedRouteSnapshot | null =
                router.routerState.snapshot.root;
            while (snapshot) {
                routes.push(snapshot);
                snapshot = snapshot.firstChild;
            }
            return routes;
        }

        function matchedPaths(): (string | undefined)[] {
            return matchedRoutes().map((r) => r.routeConfig?.path);
        }

        it('editor は /admin/regular-timetable/<uuid>/comparison を開け、詳細のページには取られない', async () => {
            setup('editor');
            const url = `/admin/regular-timetable/${calendarId}/comparison`;

            await router.navigateByUrl(url);

            expect(router.url).toBe(url);
            expect(notificationOpen).not.toHaveBeenCalled();
            expect(matchedPaths()).toContain(
                'regular-timetable/:calendarId/comparison',
            );
            expect(matchedPaths()).not.toContain(
                'regular-timetable/:calendarId',
            );
        });

        it('trip_direction と calendarId は、パスなしの子から読める', async () => {
            setup('editor');

            await router.navigateByUrl(
                `/admin/regular-timetable/${calendarId}/comparison;trip_direction=1`,
            );

            expect(matchedRoutes().at(-1)?.params).toEqual({
                calendarId,
                trip_direction: '1',
            });
        });

        it('reporter は /admin/regular-timetable/<uuid>/comparison を開けず、/ に戻って案内を出す', async () => {
            setup('reporter');

            await router.navigateByUrl(
                `/admin/regular-timetable/${calendarId}/comparison`,
            );

            expect(router.url).toBe('/');
            expect(notificationOpen).toHaveBeenCalledWith(
                '管理の画面を開く権限がありません',
                'OK',
            );
        });

        it('ゲストは /login へ行く', async () => {
            setup(null);

            await router.navigateByUrl(
                `/admin/regular-timetable/${calendarId}/comparison`,
            );

            expect(decodeURIComponent(router.url)).toBe(
                `/login?return_to=/admin/regular-timetable/${calendarId}/comparison`,
            );
        });

        it('経路表では、詳細のページより前に書いてある', () => {
            const paths = (ADMIN_ROUTES[0].children ?? []).map((r) => r.path);

            expect(
                paths.indexOf('regular-timetable/:calendarId/comparison'),
            ).toBeGreaterThanOrEqual(0);
            expect(
                paths.indexOf('regular-timetable/:calendarId/comparison'),
            ).toBeLessThan(paths.indexOf('regular-timetable/:calendarId'));
        });

        it('照合のページの経路表を読み込む', async () => {
            const route = (ADMIN_ROUTES[0].children ?? []).find(
                (r) => r.path === 'regular-timetable/:calendarId/comparison',
            );

            const loaded = await (
                route?.loadChildren as () => Promise<unknown>
            )();

            expect(loaded).toBe(ADMIN_REVISION_COMPARISON_ROUTES);
        });
    });

    describe('列車の追加', () => {
        it('editor は /admin/timetable/add を開ける', async () => {
            setup('editor');

            await router.navigateByUrl('/admin/timetable/add');

            expect(router.url).toBe('/admin/timetable/add');
            expect(notificationOpen).not.toHaveBeenCalled();
        });

        it('/admin/timetable は、マトリックスパラメータを引き継いで /admin/timetable/add へ送る', async () => {
            setup('editor');

            await router.navigateByUrl(
                '/admin/timetable;calendar_id=c1;trip_direction=1',
            );

            expect(router.url).toBe(
                '/admin/timetable/add;calendar_id=c1;trip_direction=1',
            );
        });

        it('/admin/timetable は、パラメータが無くても /admin/timetable/add へ送る', async () => {
            setup('editor');

            await router.navigateByUrl('/admin/timetable');

            expect(router.url).toBe('/admin/timetable/add');
        });

        it('/admin/timetable;... は列車の追加の子と取り違えない', async () => {
            setup('editor');

            await router.navigateByUrl('/admin/timetable/add;calendar_id=c1');

            expect(router.url).toBe('/admin/timetable/add;calendar_id=c1');
        });

        it('reporter が /admin/timetable/add を開くと / に戻り、案内を出す', async () => {
            setup('reporter');

            await router.navigateByUrl('/admin/timetable/add');

            expect(router.url).toBe('/');
            expect(notificationOpen).toHaveBeenCalledWith(
                '管理の画面を開く権限がありません',
                'OK',
            );
        });
    });

    describe('改造の記録の編集', () => {
        it('古い /records/formation/edit を、マトリックスパラメータを引き継いで /admin/formation-modifications へ送る', async () => {
            setup('manager');

            await router.navigateByUrl(
                '/records/formation/edit;formation_number=4114;formation_id=f1',
            );

            expect(router.url).toBe(
                '/admin/formation-modifications;formation_number=4114;formation_id=f1',
            );
        });

        it('編成番号だけの古い URL も引き継ぐ', async () => {
            setup('manager');

            await router.navigateByUrl(
                '/records/formation/edit;formation_number=4114',
            );

            expect(router.url).toBe(
                '/admin/formation-modifications;formation_number=4114',
            );
        });

        it('manager は /admin/formation-modifications を開ける', async () => {
            setup('manager');

            await router.navigateByUrl('/admin/formation-modifications');

            expect(router.url).toBe('/admin/formation-modifications');
            expect(notificationOpen).not.toHaveBeenCalled();
        });

        it('editor が /admin/formation-modifications を開くと / に戻り、案内を出す', async () => {
            setup('editor');

            await router.navigateByUrl('/admin/formation-modifications');

            expect(router.url).toBe('/');
            expect(notificationOpen).toHaveBeenCalledWith(
                'この画面を開く権限がありません',
                'OK',
            );
        });
    });

    describe('祝日', () => {
        it('manager は /admin/holidays を開ける', async () => {
            setup('manager');

            await router.navigateByUrl('/admin/holidays');

            expect(router.url).toBe('/admin/holidays');
            expect(notificationOpen).not.toHaveBeenCalled();
        });

        it('editor が /admin/holidays を開くと / に戻り、案内を出す', async () => {
            setup('editor');

            await router.navigateByUrl('/admin/holidays');

            expect(router.url).toBe('/');
            expect(notificationOpen).toHaveBeenCalledWith(
                'この画面を開く権限がありません',
                'OK',
            );
        });
    });
});
