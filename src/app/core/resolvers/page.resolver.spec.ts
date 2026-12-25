import { Injectable, signal } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';
import { TestBed } from '@angular/core/testing';
import type {
    ActivatedRouteSnapshot,
    RouterStateSnapshot,
} from '@angular/router';
import { isObservable, Observable } from 'rxjs';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { InitializeState } from 'src/app/global-states/initialize.state';
import { pageResolver } from './page.resolver';

jest.mock('@angular/core/rxjs-interop', () => {
    const actual = jest.requireActual('@angular/core/rxjs-interop');
    return { ...actual, toObservable: jest.fn(actual.toObservable) };
});

@Injectable({ providedIn: 'root' })
class SettingsStub {
    readonly settingsReady = signal(false);
}

describe('pageResolver', () => {
    let set: jest.Mock;

    beforeEach(() => {
        jest.mocked(toObservable).mockClear();
        set = jest.fn();
        TestBed.configureTestingModule({
            providers: [{ provide: PageMeta, useValue: { set } }],
        });
    });

    function run(
        resolver: ReturnType<typeof pageResolver>,
        url = '/operation/table',
        extraData: Record<string, unknown> = {},
    ): Observable<void> {
        const route = {
            data: { title: '運用表', description: '説明', ...extraData },
        } as unknown as ActivatedRouteSnapshot;
        const result = TestBed.runInInjectionContext(() =>
            resolver(route, { url } as RouterStateSnapshot),
        );
        if (!isObservable(result)) throw new Error('Observable を返すこと');
        return result as Observable<void>;
    }

    it('route.data と URL で題名・説明・OGP を入れる', () => {
        run(pageResolver()).subscribe();

        expect(set).toHaveBeenCalledWith({
            title: '運用表',
            description: '説明',
            url: '/operation/table',
            noindex: false,
        });
    });

    it('noindexParams の鍵が URL にあれば noindex を渡す', () => {
        const data = { noindexParams: ['trip_block_id'] };
        run(
            pageResolver(),
            '/timetable/all-line;trip_block_id=b',
            data,
        ).subscribe();
        expect(set).toHaveBeenLastCalledWith(
            expect.objectContaining({ noindex: true }),
        );

        run(
            pageResolver(),
            '/timetable/all-line;calendar_id=a',
            data,
        ).subscribe();
        expect(set).toHaveBeenLastCalledWith(
            expect.objectContaining({ noindex: false }),
        );
    });

    it('noindexParams が無ければ、URL に鍵があっても noindex にしない', () => {
        run(pageResolver(), '/timetable/all-line;trip_block_id=x').subscribe();
        expect(set).toHaveBeenLastCalledWith(
            expect.objectContaining({ noindex: false }),
        );
    });

    it('計測の引数が付いても、鍵があれば noindex・無ければ noindex にしない', () => {
        const data = { noindexParams: ['trip_block_id'] };
        run(
            pageResolver(),
            '/timetable/all-line;trip_block_id=x?utm_source=x',
            data,
        ).subscribe();
        expect(set).toHaveBeenLastCalledWith(
            expect.objectContaining({ noindex: true }),
        );

        run(
            pageResolver(),
            '/timetable/all-line?utm_source=x',
            data,
        ).subscribe();
        expect(set).toHaveBeenLastCalledWith(
            expect.objectContaining({ noindex: false }),
        );
    });

    it('グローバルの初期化が済むまで解決しない', () => {
        const next = jest.fn();
        run(pageResolver()).subscribe(next);
        TestBed.tick();
        expect(next).not.toHaveBeenCalled();

        TestBed.inject(InitializeState).markInitialized();
        TestBed.tick();

        expect(next).toHaveBeenCalledTimes(1);
    });

    it('引数なしなら、初期化が済んでいればすぐ出す', () => {
        TestBed.inject(InitializeState).markInitialized();
        const next = jest.fn();

        run(pageResolver()).subscribe(next);
        TestBed.tick();

        expect(next).toHaveBeenCalledTimes(1);
        expect(next).toHaveBeenCalledWith(undefined);
    });

    it('設定の保存を持つストアの token を渡したら、settingsReady が true になるまで待つ', () => {
        TestBed.inject(InitializeState).markInitialized();
        const settings = TestBed.inject(SettingsStub);
        const next = jest.fn();

        run(pageResolver(SettingsStub)).subscribe(next);
        TestBed.tick();
        expect(next).not.toHaveBeenCalled();

        settings.settingsReady.set(true);
        TestBed.tick();

        expect(next).toHaveBeenCalledTimes(1);
        expect(next).toHaveBeenCalledWith(undefined);
    });

    it('token を渡しても、グローバルの初期化が済むまでは解決しない', () => {
        TestBed.inject(SettingsStub).settingsReady.set(true);
        const next = jest.fn();

        run(pageResolver(SettingsStub)).subscribe(next);
        TestBed.tick();
        expect(next).not.toHaveBeenCalled();

        TestBed.inject(InitializeState).markInitialized();
        TestBed.tick();

        expect(next).toHaveBeenCalledTimes(1);
    });

    it('すでに初期化と設定の復元が済んでいれば、toObservable を作らず同期で解決する', () => {
        TestBed.inject(InitializeState).markInitialized();
        TestBed.inject(SettingsStub).settingsReady.set(true);
        const next = jest.fn();

        run(pageResolver(SettingsStub)).subscribe(next);

        expect(next).toHaveBeenCalledTimes(1);
        expect(next).toHaveBeenCalledWith(undefined);
        expect(toObservable).not.toHaveBeenCalled();
    });
});
