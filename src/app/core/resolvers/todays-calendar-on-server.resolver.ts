import { isPlatformServer } from '@angular/common';
import { inject, PLATFORM_ID } from '@angular/core';
import type { ResolveFn } from '@angular/router';
import { lastValueFrom } from 'rxjs';
import { urlHasParam } from 'src/app/core/ssr/canonical-url';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';

/**
 * 運用表・全線時刻表・列車ダイヤグラムを引数なしで開いたとき、サーバーだけが今日のダイヤを取る。
 * calendar_id か date があれば何もしない（列車ダイヤグラムの date は日付モードの日）。
 * 今日のダイヤは日で変わるので、置く長さは次の 4 時まで（today）にする。
 * 取れなかったときは投げず、ページは今日のダイヤが無いものとして骨組みで返す。
 * HTTP エラーなら upstream-error の interceptor が no-store にする。ストアの中で
 * 投げた失敗（200 で本文が null など）は interceptor を通らないので、ここで short にする。
 * 今日のダイヤが無い日、取得が 4 時をまたいだときも short にする
 * （前日のダイヤを 1 日置かない）。
 */
export const todaysCalendarOnServerResolver: ResolveFn<boolean> = async (
    _route,
    state,
) => {
    if (!isPlatformServer(inject(PLATFORM_ID))) return true;
    if (urlHasParam(state.url, ['calendar_id', 'date'])) return true;

    const todaysCalendarListState = inject(TodaysCalendarListState);
    const ssrResponse = inject(SsrResponse);
    try {
        await lastValueFrom(todaysCalendarListState.fetch());
    } catch {
        ssrResponse.setCachePolicy('short');
        return true;
    }
    // 今日のダイヤが無い日（空の一覧）と、取得中に 4 時をまたいだとき
    // （取った日が今の日と違う）は、次の 4 時まで置かない
    if (
        todaysCalendarListState.todaysCalendarId() &&
        todaysCalendarListState.fetchedDate() === railwayDateKey(new Date())
    ) {
        ssrResponse.setCachePolicy('today');
    } else {
        ssrResponse.setCachePolicy('short');
    }
    return true;
};
