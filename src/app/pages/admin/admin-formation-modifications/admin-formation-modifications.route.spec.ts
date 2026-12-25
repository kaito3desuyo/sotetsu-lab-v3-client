import { unsavedChangesGuard } from 'src/app/core/guards/unsaved-changes.guard';
import { ADMIN_FORMATION_MODIFICATIONS_ROUTES } from './admin-formation-modifications.route';

describe('ADMIN_FORMATION_MODIFICATIONS_ROUTES', () => {
    it('保存していない変更があれば離れる前に確認する（unsavedChangesGuard）', () => {
        expect(ADMIN_FORMATION_MODIFICATIONS_ROUTES[0].canDeactivate).toEqual([
            unsavedChangesGuard,
        ]);
    });
});
