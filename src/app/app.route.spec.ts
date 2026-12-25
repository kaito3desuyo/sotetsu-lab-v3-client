import { APP_ROUTES } from './app.route';

const find = (path: string) => APP_ROUTES.find((r) => r.path === path);

describe('APP_ROUTES', () => {
    // pageResolver は InitializeState の完了を待つ。完了させるのは initialDataResolver だけなので、
    // records に付いていないと直接開いたときに遷移が終わらず、画面が真っ白になる
    it('records は timetable と同じく、メンテナンスの確認と初期データの取得を付ける', () => {
        const records = find('records');
        const timetable = find('timetable');
        expect(records?.canActivate).toEqual(timetable?.canActivate);
        expect(records?.resolve).toEqual(timetable?.resolve);
        expect(records?.runGuardsAndResolvers).toBe('always');
    });

    it('admin は moderation と同じく、メンテナンスの確認と初期データの取得を付ける', () => {
        const admin = find('admin');
        const timetable = find('timetable');
        expect(admin?.canActivate).toEqual(timetable?.canActivate);
        expect(admin?.resolve).toEqual(timetable?.resolve);
        expect(admin?.runGuardsAndResolvers).toBe('always');
    });

    it('moderation は古い URL の転送だけで、画面を持たない', () => {
        const moderation = find('moderation');
        expect(moderation?.loadChildren).toBeUndefined();
        expect(moderation?.children?.map((c) => c.path)).toEqual([
            'users/:userId',
            '',
        ]);
    });
});
