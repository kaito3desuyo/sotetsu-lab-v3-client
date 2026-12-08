import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import {
    buildBandSummary,
    buildBoundaryLink,
    buildSummaryEntries,
    resolveOperationView,
    buildLastEntry,
    buildTodayEntry,
    findAdjacentCalendar,
    findBoundary,
    restrictToServiceDays,
} from './operation-page.util';

const cal = (
    calendarId: string,
    calendarName: string,
    startDate: string,
    endDate: string | null,
) => ({ calendarId, calendarName, startDate, endDate }) as CalendarDetailsDto;

describe('findAdjacentCalendar', () => {
    const old = cal('o', '平日', '2025-03-01', '2026-03-13');
    const now = cal('n', '平日', '2026-03-14', null);
    const other = cal('x', '土休日', '2025-03-01', '2026-03-13');
    it('前の改正は、終わりの翌日がこのダイヤの始まりの同名ダイヤ', () => {
        expect(findAdjacentCalendar(now, [old, other, now], 'prev')).toBe(old);
    });
    it('次の改正は、始まりがこのダイヤの終わりの翌日の同名ダイヤ', () => {
        expect(findAdjacentCalendar(old, [old, other, now], 'next')).toBe(now);
    });
    it('終わりの無いダイヤに次は無い', () => {
        expect(findAdjacentCalendar(now, [old, now], 'next')).toBeNull();
    });
});

describe('buildTodayEntry', () => {
    const latest = (time: string, number: string) =>
        ({
            sightingTime: time,
            formation: { formationNumber: number },
        }) as never;
    it('今日の目撃の編成を返す', () => {
        expect(
            buildTodayEntry(
                {
                    latestSighting: latest('2026-12-08T01:00:00Z', '12101'),
                    expectedSighting: null,
                },
                '2026-12-08',
            ),
        ).toEqual({
            formationNumber: '12101',
            inferred: false,
            date: '2026-12-08',
        });
    });
    it('引き継ぎなら推定した編成と inferred', () => {
        expect(
            buildTodayEntry(
                {
                    latestSighting: latest('2026-12-08T01:00:00Z', '12101'),
                    expectedSighting: {
                        formation: { formationNumber: '12102' },
                    },
                    sightedAsOperation: {
                        operationId: 'o',
                        operationNumber: '71',
                    },
                },
                '2026-12-08',
            ),
        ).toEqual({
            formationNumber: '12102',
            inferred: true,
            date: '2026-12-08',
        });
    });
    it('最新の目撃が今日でなければ編成は null', () => {
        expect(
            buildTodayEntry(
                {
                    latestSighting: latest('2026-12-07T01:00:00Z', '12101'),
                    expectedSighting: null,
                },
                '2026-12-08',
            ).formationNumber,
        ).toBeNull();
    });
});

describe('buildLastEntry', () => {
    it('最後の日の最後の目撃を返す。無ければ null', () => {
        const s = (n: string, as?: boolean) =>
            ({
                formation: { formationNumber: n },
                sightedAsOperation: as ? { operationId: 'o' } : null,
            }) as never;
        expect(
            buildLastEntry({
                '2026-12-02': [s('1')],
                '2026-12-05': [s('2'), s('3', true)],
            }),
        ).toEqual({ formationNumber: '3', inferred: true, date: '2026-12-05' });
        expect(buildLastEntry({})).toBeNull();
    });
});

describe('restrictToServiceDays', () => {
    it('ダイヤの日でない日（false）だけを除く', () => {
        expect(
            restrictToServiceDays(
                { '2026-12-01': 1, '2026-12-06': 2, '2026-12-07': 3 },
                { '2026-12-01': true, '2026-12-06': false },
            ),
        ).toEqual({ '2026-12-01': 1, '2026-12-07': 3 });
    });
});

describe('findBoundary / buildBoundaryLink', () => {
    const old = cal('o', '平日', '2025-03-01', '2026-03-13');
    const now = cal('n', '平日', '2026-03-14', null);
    const bounds = { min: '2026-03', max: '2026-12' };
    it('最初の月は前の改正、途中の月は境目でない', () => {
        expect(findBoundary(now, [old, now], bounds, '2026-03')?.side).toBe(
            'prev',
        );
        expect(findBoundary(now, [old, now], bounds, '2026-05')).toBeNull();
    });
    it('同じ番号の運用があるときだけリンクを作る', () => {
        const boundary = findBoundary(now, [old, now], bounds, '2026-03');
        const ops = (n: string) => ({
            calendarId: 'o',
            operations: [{ operationNumber: n } as never],
        });
        expect(buildBoundaryLink(boundary, '70', ops('70'))?.label).toBe(
            '平日の 70運の記録',
        );
        expect(buildBoundaryLink(boundary, '70', ops('71'))).toBeNull();
        expect(buildBoundaryLink(boundary, '70', null)).toBeNull();
    });
});

describe('resolveOperationView', () => {
    const base = {
        calendarIdParam: 'c1',
        hasCalendar: true,
        canWaitForCalendar: false,
        operationNumber: '70',
        operationsLoaded: true,
        operationsError: false,
        hasOperation: true,
        monthError: false,
    };
    it('ダイヤの指定が無いときは待てるなら content、待てないなら noCalendar', () => {
        const none = { ...base, calendarIdParam: null };
        expect(
            resolveOperationView({ ...none, canWaitForCalendar: true }),
        ).toBe('content');
        expect(resolveOperationView(none)).toBe('noCalendar');
    });
    it('ダイヤ・番号・運用・月の失敗を順に見る', () => {
        expect(resolveOperationView({ ...base, hasCalendar: false })).toBe(
            'noCalendar',
        );
        expect(resolveOperationView({ ...base, operationNumber: null })).toBe(
            'noNumber',
        );
        expect(resolveOperationView({ ...base, hasOperation: false })).toBe(
            'operationMissing',
        );
        expect(resolveOperationView({ ...base, monthError: true })).toBe(
            'error',
        );
        expect(resolveOperationView(base)).toBe('content');
    });
    it('運用の一覧の取得に失敗していたら、番号が無くても error', () => {
        const failed = { ...base, operationsError: true };
        expect(resolveOperationView(failed)).toBe('error');
        expect(resolveOperationView({ ...failed, operationNumber: null })).toBe(
            'error',
        );
    });
});

describe('buildSummaryEntries / buildBandSummary', () => {
    const base = {
        hasOperation: true,
        isTodaysCalendar: false,
        summarySettled: false,
        summary: null,
        today: '2026-12-08',
        sightingsByDate: {},
    };
    it('運用が無ければ両方 null、今日のダイヤでなければ最後の欄', () => {
        expect(buildSummaryEntries({ ...base, hasOperation: false })).toEqual({
            todayEntry: null,
            lastEntry: null,
        });
        expect(buildSummaryEntries(base).todayEntry).toBeNull();
    });
    it('今日のダイヤは要約が届いてから今日の欄を作る', () => {
        const today = { ...base, isTodaysCalendar: true };
        expect(buildSummaryEntries(today).todayEntry).toBeNull();
        expect(
            buildSummaryEntries({ ...today, summarySettled: true }).todayEntry,
        ).toEqual({
            formationNumber: null,
            inferred: false,
            date: '2026-12-08',
        });
    });
    it('操作帯の要約は番号が無ければ案内', () => {
        expect(buildBandSummary(null, null, '2026-12')).toBe(
            '運用番号を選んでください',
        );
        expect(
            buildBandSummary(
                cal('c', '臨時', '2026-01-01', null),
                '70',
                '2026-12',
            ),
        ).toBe('臨時 70運 2026年12月');
    });
});
