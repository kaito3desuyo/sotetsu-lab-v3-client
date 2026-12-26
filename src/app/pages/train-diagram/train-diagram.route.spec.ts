import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type {
    ActivatedRouteSnapshot,
    ResolveFn,
    RouterStateSnapshot,
} from '@angular/router';
import { isObservable, Observable } from 'rxjs';
import { OfflineSnapshots } from 'src/app/core/offline/offline-snapshots';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { InitializeState } from 'src/app/global-states/initialize.state';
import { TrainDiagramStore } from './stores/train-diagram.store';
import { TRAIN_DIAGRAM_ROUTES } from './train-diagram.route';

describe('TRAIN_DIAGRAM_ROUTES', () => {
    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    function resolveFrom(): ResolveFn<void> {
        const from = TRAIN_DIAGRAM_ROUTES[0].resolve?.['from'];
        if (!from) throw new Error('resolve.from がある');
        return from as ResolveFn<void>;
    }

    function run(): Observable<void> {
        const route = {
            data: { title: 'ダイヤグラム' },
        } as unknown as ActivatedRouteSnapshot;
        const result = TestBed.runInInjectionContext(() =>
            resolveFrom()(route, {
                url: '/train-diagram',
            } as RouterStateSnapshot),
        );
        if (!isObservable(result)) throw new Error('Observable を返すこと');
        return result as Observable<void>;
    }

    it('保存した縮尺を戻し終えてから resolve が済む（開いたときの位置は戻した縮尺の px で決まる）', async () => {
        let release: (value: unknown) => void = () => undefined;
        const getItem = jest.fn(
            () => new Promise((resolve) => (release = resolve)),
        );
        TestBed.configureTestingModule({
            providers: [
                { provide: PageMeta, useValue: { set: jest.fn() } },
                {
                    provide: InitializeState,
                    useValue: { isInitialized: signal(true) },
                },
                {
                    provide: DeviceStorage,
                    useValue: {
                        getItem,
                        setItem: jest.fn().mockResolvedValue(undefined),
                        removeItem: jest.fn(),
                    },
                },
                {
                    provide: OfflineSnapshots,
                    useValue: { save: jest.fn(), restore: jest.fn() },
                },
            ],
        });
        const store = TestBed.inject(TrainDiagramStore);

        let pxAtResolved: number | null = null;
        let done = false;
        run().subscribe(() => {
            done = true;
            pxAtResolved = store.pxPerMinute();
        });
        await flush();
        expect(done).toBe(false);

        release({ pxPerMinute: 20, axisPxPerMinute: 12 });
        await flush();
        TestBed.tick();
        await flush();

        expect(done).toBe(true);
        expect(pxAtResolved).toBe(20);
        expect(store.axisPxPerMinute()).toBe(12);
    });
});
