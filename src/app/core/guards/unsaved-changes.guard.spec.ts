import { ActivatedRouteSnapshot, RouterStateSnapshot } from '@angular/router';
import { unsavedChangesGuard } from './unsaved-changes.guard';

describe('unsavedChangesGuard', () => {
    const run = (dirty: boolean): boolean | unknown =>
        unsavedChangesGuard(
            { hasUnsavedChanges: () => dirty },
            {} as ActivatedRouteSnapshot,
            {} as RouterStateSnapshot,
            {} as RouterStateSnapshot,
        );

    afterEach(() => jest.restoreAllMocks());

    it('変更が無ければ確認せずに通す', () => {
        const confirm = jest.spyOn(window, 'confirm');

        expect(run(false)).toBe(true);
        expect(confirm).not.toHaveBeenCalled();
    });

    it.each([true, false])(
        '変更があれば confirm の答え（%s）を返す',
        (answer) => {
            const confirm = jest
                .spyOn(window, 'confirm')
                .mockReturnValue(answer);

            expect(run(true)).toBe(answer);
            expect(confirm).toHaveBeenCalledWith(
                '保存されていない変更があります。このページから移動しますか？',
            );
        },
    );
});
