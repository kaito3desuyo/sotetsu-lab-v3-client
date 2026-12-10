import { isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import type { ResolveFn } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { urlHasParam } from 'src/app/core/ssr/canonical-url';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';

/**
 * 運用表と全線時刻表を引数なしで開いたとき、サーバーだけが今日のダイヤを取る。
 * 今日のダイヤは日で変わるので、置く長さは次の 4 時まで（today）にする。
 * 取れなかったときは投げず、ページは今日のダイヤが無いものとして骨組みで返す
 * （no-store は upstream-error の interceptor が付ける）。
 */
export const todaysCalendarOnServerResolver: ResolveFn<boolean> = async (
    _route,
    state,
) => {
    if (!isPlatformServer(inject(PLATFORM_ID))) return true;
    if (urlHasParam(state.url, ['calendar_id'])) return true;

    const todaysCalendarListState = inject(TodaysCalendarListState);
    const ssrResponse = inject(SsrResponse);
    try {
        await lastValueFrom(todaysCalendarListState.fetch());
    } catch {
        return true;
    }
    // 今日のダイヤが無い日（空の一覧）は、骨組みを次の 4 時まで置かない
    if (todaysCalendarListState.todaysCalendarId()) {
        ssrResponse.setCachePolicy('today');
    }
    return true;
};
