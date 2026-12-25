import type { CanDeactivateFn } from '@angular/router';

export interface HasUnsavedChanges {
    hasUnsavedChanges(): boolean;
}

/** 保存していない変更があるときだけ、離れてよいか確認する。 */
export const unsavedChangesGuard: CanDeactivateFn<HasUnsavedChanges> = (
    component,
) =>
    component.hasUnsavedChanges()
        ? window.confirm(
              '保存されていない変更があります。このページから移動しますか？',
          )
        : true;
