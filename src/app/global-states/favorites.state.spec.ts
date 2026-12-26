import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { DeviceStorage } from '../core/storage/device-storage';
import { FavoritesState, MAX_FAVORITES } from './favorites.state';

describe('FavoritesState', () => {
    const getItem = jest.fn();
    const setItem = jest.fn();

    const setup = async () => {
        TestBed.configureTestingModule({
            providers: [
                { provide: PLATFORM_ID, useValue: 'browser' },
                { provide: DeviceStorage, useValue: { getItem, setItem } },
            ],
        });
        const store = TestBed.inject(FavoritesState);
        await jest.advanceTimersByTimeAsync(0);
        return store;
    };

    beforeEach(() => {
        jest.useFakeTimers();
        getItem.mockReset();
        setItem.mockReset();
        getItem.mockResolvedValue(null);
        setItem.mockResolvedValue(undefined);
    });

    afterEach(() => {
        jest.useRealTimers();
    });

    it('入れた順に並び、もう一度押すと外れる', async () => {
        const store = await setup();

        expect(store.toggle({ kind: 'formation', number: '10707' })).toBe(
            'added',
        );
        expect(store.toggle({ kind: 'operation', number: '16K' })).toBe(
            'added',
        );
        expect(store.items()).toEqual([
            { kind: 'formation', number: '10707' },
            { kind: 'operation', number: '16K' },
        ]);
        expect(store.toggle({ kind: 'formation', number: '10707' })).toBe(
            'removed',
        );
        expect(store.has('formation', '10707')).toBe(false);
    });

    it('前後の空白を落とし、同じ番号を 2 つ入れない', async () => {
        const store = await setup();

        store.toggle({ kind: 'formation', number: ' 10707 ' });
        expect(store.has('formation', '10707')).toBe(true);
        expect(store.toggle({ kind: 'formation', number: '10707' })).toBe(
            'removed',
        );
        expect(store.items()).toEqual([]);
    });

    it('編成と運番は同じ文字でも別のもの', async () => {
        const store = await setup();

        store.toggle({ kind: 'formation', number: '12' });
        expect(store.has('operation', '12')).toBe(false);
    });

    it(`${MAX_FAVORITES} 件あれば次は入れず full を返す`, async () => {
        const store = await setup();

        for (let i = 0; i < MAX_FAVORITES; i++) {
            store.toggle({ kind: 'formation', number: `${i}` });
        }
        expect(store.toggle({ kind: 'formation', number: 'x' })).toBe('full');
        expect(store.items()).toHaveLength(MAX_FAVORITES);
        // 外すのは上限でもできる
        expect(store.toggle({ kind: 'formation', number: '0' })).toBe(
            'removed',
        );
    });

    it('空の番号は入れない', async () => {
        const store = await setup();

        expect(store.toggle({ kind: 'formation', number: '  ' })).toBe(
            'ignored',
        );
        expect(store.items()).toEqual([]);
    });

    it('remove で外せる', async () => {
        const store = await setup();

        store.toggle({ kind: 'operation', number: '16K' });
        store.remove({ kind: 'operation', number: '16K' });
        expect(store.items()).toEqual([]);
    });

    it('入っていないものを remove しても items を作り直さない（取り直しと保存を招かない）', async () => {
        const store = await setup();
        store.toggle({ kind: 'operation', number: '16K' });
        const before = store.items();

        store.remove({ kind: 'formation', number: '10707' });

        expect(store.items()).toBe(before);
    });

    it('保存から戻した items を読み、items だけを書く', async () => {
        getItem.mockResolvedValue({
            items: [{ kind: 'formation', number: '10707' }],
        });
        const store = await setup();

        expect(store.settingsReady()).toBe(true);
        expect(store.items()).toEqual([{ kind: 'formation', number: '10707' }]);

        store.toggle({ kind: 'operation', number: '16K' });
        await jest.advanceTimersByTimeAsync(0);

        expect(setItem).toHaveBeenLastCalledWith({
            key: 'FavoritesState',
            value: {
                items: [
                    { kind: 'formation', number: '10707' },
                    { kind: 'operation', number: '16K' },
                ],
            },
        });
    });
});
