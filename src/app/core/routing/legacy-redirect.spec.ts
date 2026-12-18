import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { legacyRedirect } from './legacy-redirect';

@Component({ template: '' })
class DummyComponent {}

describe('legacyRedirect', () => {
    let router: Router;

    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [
                provideRouter([
                    {
                        path: 'old/:id',
                        redirectTo: legacyRedirect(({ id, ...rest }) => [
                            '/new/x',
                            id,
                            rest,
                        ]),
                    },
                    {
                        path: 'old',
                        redirectTo: legacyRedirect((p) => ['/new', p]),
                    },
                    { path: 'new', component: DummyComponent },
                    { path: 'new/x/:id', component: DummyComponent },
                ]),
            ],
        });
        router = TestBed.inject(Router);
    });

    it('マトリックスパラメータを値ごと新しい URL へ送る', async () => {
        await router.navigateByUrl('/old;calendar_id=c1;trip_direction=1');

        expect(router.url).toBe('/new;calendar_id=c1;trip_direction=1');
    });

    it('マトリックスパラメータが別の名前でも同じように送る', async () => {
        await router.navigateByUrl('/old;calendar_id=c1;trip_block_id=b1');

        expect(router.url).toBe('/new;calendar_id=c1;trip_block_id=b1');
    });

    it('クエリパラメータを新しい URL へ送る', async () => {
        await router.navigateByUrl('/old?formation=4114');

        expect(router.url).toBe('/new?formation=4114');
    });

    it('パスのパラメータを新しい URL の並びへ送る', async () => {
        await router.navigateByUrl('/old/abc');

        expect(router.url).toBe('/new/x/abc');
    });
});
