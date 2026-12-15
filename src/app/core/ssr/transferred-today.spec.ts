import { makeStateKey, TransferState } from '@angular/core';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { transferredToday } from './transferred-today';

const KEY = makeStateKey<string>('transferred-today-spec');

describe('transferredToday', () => {
    it('サーバーは今日を積んで返す', () => {
        const state = new TransferState();

        expect(transferredToday(state, true, KEY)).toBe(railwayDateKey());
        expect(state.get(KEY, '')).toBe(railwayDateKey());
    });

    it('ブラウザは積まれた日を 1 回だけ使い、あとは今の営業日', () => {
        const state = new TransferState();
        state.set(KEY, '2000-01-01');

        expect(transferredToday(state, false, KEY)).toBe('2000-01-01');
        expect(state.hasKey(KEY)).toBe(false);
        expect(transferredToday(state, false, KEY)).toBe(railwayDateKey());
    });

    it('積まれていなければ今の営業日', () => {
        expect(transferredToday(new TransferState(), false, KEY)).toBe(
            railwayDateKey(),
        );
    });
});
