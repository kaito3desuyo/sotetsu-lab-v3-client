import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { APP_ROUTES } from 'src/app/app.route';
import { NotificationService } from 'src/app/core/services/notification.service';
import { TokenState } from 'src/app/global-states/token.state';
import { UserService } from 'src/app/libs/user/usecase/user.service';
import { ADMIN_ROUTES } from './admin.route';

@Component({ template: '' })
class DummyComponent {}

describe('ADMIN_ROUTES と古い /moderation の転送', () => {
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
                    { path: 'admin', children: ADMIN_ROUTES },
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
});
