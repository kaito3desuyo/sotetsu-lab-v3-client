import { managerGuard } from 'src/app/core/guards/manager.guard';
import { unsavedChangesGuard } from 'src/app/core/guards/unsaved-changes.guard';
import { RECORDS_FORMATION_EDIT_ROUTES } from './records-formation-edit/records-formation-edit.route';
import { RECORDS_ROUTES } from './records.route';

describe('records routes', () => {
    it("'formation/edit' は 'formation' より前にある", () => {
        const paths = RECORDS_ROUTES.map((r) => r.path);

        expect(paths).toContain('formation/edit');
        expect(paths.indexOf('formation/edit')).toBeLessThan(
            paths.indexOf('formation'),
        );
    });

    it('編集ページは manager のみ開け、未保存の変更があれば離れる前に確かめる', () => {
        const [route] = RECORDS_FORMATION_EDIT_ROUTES;

        expect(route.canActivate).toEqual([managerGuard]);
        expect(route.canDeactivate).toEqual([unsavedChangesGuard]);
    });
});
