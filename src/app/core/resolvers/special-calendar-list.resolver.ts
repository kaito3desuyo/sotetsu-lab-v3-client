import { inject } from '@angular/core';
import type { ResolveFn } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';

/**
 * ダイヤを選ぶ欄に並べる臨時ダイヤの一覧を取る。
 * 取れなくても遷移は止めない（欄は定期ダイヤだけになる）。
 */
export const specialCalendarListResolver: ResolveFn<boolean> = async () => {
    try {
        await lastValueFrom(inject(SpecialCalendarListState).fetch());
    } catch {
        // 欄が定期だけになるだけなので握りつぶす
    }
    return true;
};
