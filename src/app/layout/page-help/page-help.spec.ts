import {
    findPageHelp,
    PAGE_HELP_TABLE,
    SITE_INTRO,
    toHelpPage,
    toHelpPath,
} from './page-help';

describe('toHelpPage（GA に送るパスの型）', () => {
    it('表にあるページはそのパス', () => {
        expect(toHelpPage('/operation/table')).toBe('/operation/table');
        expect(toHelpPage('/')).toBe('/');
    });

    it('編成別時刻表は説明のあるページとして扱う', () => {
        expect(toHelpPage('/timetable/formation')).toBe('/timetable/formation');
        expect(PAGE_HELP_TABLE['/timetable/formation']).toBeDefined();
    });

    it('運用別時刻表は説明のあるページとして扱う', () => {
        expect(toHelpPage('/timetable/operation')).toBe('/timetable/operation');
        expect(PAGE_HELP_TABLE['/timetable/operation']).toBeDefined();
    });

    it('編成の記録は説明のあるページとして扱う', () => {
        expect(toHelpPage('/records/formation')).toBe('/records/formation');
        expect(PAGE_HELP_TABLE['/records/formation']).toBeDefined();
    });

    it('編成の記録の「?」は同じ日の引き継ぎからの推測と説明する', () => {
        const text = PAGE_HELP_TABLE['/records/formation'].lines.join('');
        expect(text).toContain('同じ日の引き継ぎからの推測');
        expect(text).toContain('目撃情報のある日');
    });

    it('運用の記録は説明のあるページとして扱う', () => {
        expect(toHelpPage('/records/operation')).toBe('/records/operation');
        const text = PAGE_HELP_TABLE['/records/operation'].lines.join('');
        expect(text).toContain('同じ日の引き継ぎからの推測');
        expect(text).toContain('その日のダイヤにこの運用番号が無い日');
    });

    it('投稿者ページは id を送らずに型に丸める', () => {
        expect(toHelpPage('/admin/moderation/users/abc-123')).toBe(
            '/admin/moderation/users/:userId',
        );
    });

    it('説明の無い既知のページはそのパス', () => {
        expect(toHelpPage('/login')).toBe('/login');
        expect(toHelpPage('/maintenance')).toBe('/maintenance');
    });

    it('改造の記録は説明のあるページとして扱う', () => {
        expect(toHelpPage('/admin/formation-modifications')).toBe(
            '/admin/formation-modifications',
        );
        const text =
            PAGE_HELP_TABLE['/admin/formation-modifications'].lines.join('');
        expect(text).toContain('manager 権限を持つ利用者のみ');
        expect(text).toContain('「保存」を選択するまで反映されません');
    });

    it('列車の入力のヘルプに、帯でダイヤと向きを選ぶことを書く', () => {
        const text = PAGE_HELP_TABLE['/admin/timetable/add'].lines.join('');
        expect(text).toContain('上部の帯でダイヤと上り・下りを指定');
        expect(text).toContain('編集ではダイヤも向きも変更できません');
        expect(text).toContain('向きはコピー元の列車と同じになります');
    });

    it('投稿管理のヘルプに、無効にする操作は投稿者のページで行うと書く', () => {
        const text = PAGE_HELP_TABLE['/admin/moderation'].lines.join('');
        expect(text).toContain('その投稿者のページを開いてください');
    });

    it('定期ダイヤ・祝日は説明のあるページとして扱う', () => {
        expect(toHelpPage('/admin/regular-timetable')).toBe(
            '/admin/regular-timetable',
        );
        expect(toHelpPage('/admin/holidays')).toBe('/admin/holidays');
        expect(PAGE_HELP_TABLE['/admin/regular-timetable']).toBeDefined();
        expect(PAGE_HELP_TABLE['/admin/holidays']).toBeDefined();
    });

    it('祝日のヘルプは「そろえる」が片方だけの日に効き、逆の日は削除してから追加し直すと書く', () => {
        expect(PAGE_HELP_TABLE['/admin/holidays'].lines[1]).toBe(
            '片方のダイヤのみに登録されている日は、「⋮」の「そろえる」で両方に登録できます。登録が逆の日は、削除してから追加し直してください。',
        );
    });

    it('運用のページは id を送らずに /admin/regular-timetable/:calendarId に丸める', () => {
        expect(toHelpPage('/admin/regular-timetable/abc-123')).toBe(
            '/admin/regular-timetable/:calendarId',
        );
    });

    it('照合のページは id を送らずに /admin/regular-timetable/:calendarId/comparison に丸める', () => {
        expect(toHelpPage('/admin/regular-timetable/abc-123/comparison')).toBe(
            '/admin/regular-timetable/:calendarId/comparison',
        );
        expect(toHelpPage('/admin/regular-timetable/abc-123')).toBe(
            '/admin/regular-timetable/:calendarId',
        );
    });

    it('臨時ダイヤのヘルプに、置き換える列車は編集の権限、作成・編集は manager のみと書く', () => {
        const text = PAGE_HELP_TABLE['/admin/special-timetable'].lines.join('');
        expect(text).toContain('置き換える列車の指定には編集の権限が必要です');
        expect(text).toContain(
            '作成・編集・削除は、manager 権限を持つ利用者のみ',
        );
    });

    it('どのページにも当たらない URL は 1 つの値にまとめる', () => {
        expect(toHelpPage('/no-such-page/xyz')).toBe('(not-found)');
    });
});

describe('toHelpPath', () => {
    it('行列パラメータを取り除く', () => {
        expect(toHelpPath('/operation/table;calendar_id=x;calendar_id=x')).toBe(
            '/operation/table',
        );
    });

    it('? と # 以降を取り除く', () => {
        expect(toHelpPath('/timetable/station?x=1#a')).toBe(
            '/timetable/station',
        );
    });

    it('/ だけは残し、末尾の / は取り除く', () => {
        expect(toHelpPath('/')).toBe('/');
        expect(toHelpPath('/guide/')).toBe('/guide');
    });
});

describe('findPageHelp', () => {
    it('時刻表の追加・編集・コピーは同じ説明を共有する', () => {
        const add = findPageHelp('/admin/timetable/add');
        expect(add).not.toBeNull();
        expect(findPageHelp('/admin/timetable/update')).toEqual(add);
        expect(findPageHelp('/admin/timetable/copy')).toEqual(add);
    });

    it('投稿者ページは id に関わらず説明がある', () => {
        expect(findPageHelp('/admin/moderation/users/abc')).not.toBeNull();
    });

    it('運用のページは id に関わらず説明がある', () => {
        expect(findPageHelp('/admin/regular-timetable/abc')).not.toBeNull();
    });

    it('照合のページには、運用のページと違う説明がある', () => {
        const comparison = findPageHelp(
            '/admin/regular-timetable/abc/comparison',
        );
        expect(comparison).not.toBeNull();
        expect(comparison).not.toEqual(
            findPageHelp('/admin/regular-timetable/abc'),
        );
        expect(comparison?.lines.join('')).toContain('前のダイヤ');
    });

    it('表に無いページは null', () => {
        expect(findPageHelp('/login')).toBeNull();
        expect(findPageHelp('/maintenance')).toBeNull();
        expect(findPageHelp('/no-such-page')).toBeNull();
    });

    it('どの説明も 1 行以上 5 行以下（行数をそろえるために文を足さない）', () => {
        for (const [path, help] of Object.entries(PAGE_HELP_TABLE)) {
            expect([
                path,
                help.lines.length >= 1 && help.lines.length <= 5,
            ]).toEqual([path, true]);
        }
    });

    it('サイトの一言説明がある', () => {
        expect(SITE_INTRO.length).toBeGreaterThan(0);
    });

    it('トップの説明は、サイトの一言説明から始まる', () => {
        expect(findPageHelp('/')?.lines[0]).toBe(SITE_INTRO);
    });
});
