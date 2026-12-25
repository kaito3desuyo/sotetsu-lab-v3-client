import { PLATFORM_ID } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import type {
    ActivatedRouteSnapshot,
    RouterStateSnapshot,
} from '@angular/router';
import { of, throwError } from 'rxjs';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { todaysCalendarOnServerResolver } from './todays-calendar-on-server.resolver';

describe('todaysCalendarOnServerResolver', () => {
    const fetch = jest.fn();
    const setCachePolicy = jest.fn();
    const todaysCalendarId = jest.fn();
    const fetchedDate = jest.fn();

    function setup(platform: 'server' | 'browser'): void {
        TestBed.configureTestingModule({
            providers: [
                { provide: PLATFORM_ID, useValue: platform },
                {
                    provide: TodaysCalendarListState,
                    useValue: { fetch, todaysCalendarId, fetchedDate },
                },
                { provide: SsrResponse, useValue: { setCachePolicy } },
            ],
        });
    }

    function run(url: string): Promise<unknown> {
        return TestBed.runInInjectionContext(
            () =>
                todaysCalendarOnServerResolver(
                    {} as ActivatedRouteSnapshot,
                    { url } as RouterStateSnapshot,
                ) as Promise<unknown>,
        );
    }

    beforeEach(() => {
        jest.clearAllMocks();
        fetch.mockReturnValue(of([]));
        todaysCalendarId.mockReturnValue('cal-today');
        fetchedDate.mockReturnValue(railwayDateKey(new Date()));
    });

    it('サーバーで calendar_id が無ければ、今日のダイヤを取り today にする', async () => {
        setup('server');
        expect(await run('/operation/table')).toBe(true);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(setCachePolicy).toHaveBeenCalledWith('today');
    });

    it('サーバーで今日のダイヤが無い（空の一覧）ときは short にする', async () => {
        setup('server');
        todaysCalendarId.mockReturnValue(undefined);
        expect(await run('/operation/table')).toBe(true);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(setCachePolicy).toHaveBeenCalledTimes(1);
        expect(setCachePolicy).toHaveBeenCalledWith('short');
    });

    it('取得が 4 時をまたぎ、取った日が今の日と違えば short にする', async () => {
        setup('server');
        fetchedDate.mockReturnValue('2000-01-01');
        expect(await run('/operation/table')).toBe(true);
        expect(setCachePolicy).toHaveBeenCalledTimes(1);
        expect(setCachePolicy).toHaveBeenCalledWith('short');
    });

    it('サーバーでも calendar_id があれば何もしない', async () => {
        setup('server');
        expect(await run('/operation/table;calendar_id=x')).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
        expect(setCachePolicy).not.toHaveBeenCalled();
    });

    it('サーバーでも date があれば何もしない（列車ダイヤグラムの日付モード）', async () => {
        setup('server');
        expect(await run('/train-diagram;date=2027-03-19')).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
        expect(setCachePolicy).not.toHaveBeenCalled();
    });

    it('列車ダイヤグラムを引数なしで開いたときも、今日を取って today にする', async () => {
        setup('server');
        expect(await run('/train-diagram')).toBe(true);
        expect(fetch).toHaveBeenCalledTimes(1);
        expect(setCachePolicy).toHaveBeenCalledWith('today');
    });

    it('ブラウザでは何もしない', async () => {
        setup('browser');
        expect(await run('/operation/table')).toBe(true);
        expect(fetch).not.toHaveBeenCalled();
        expect(setCachePolicy).not.toHaveBeenCalled();
    });

    it('サーバーで取得に失敗しても true を返し、short にする', async () => {
        setup('server');
        fetch.mockReturnValue(throwError(() => new Error('boom')));
        expect(await run('/operation/table')).toBe(true);
        expect(setCachePolicy).toHaveBeenCalledTimes(1);
        expect(setCachePolicy).toHaveBeenCalledWith('short');
    });
});
