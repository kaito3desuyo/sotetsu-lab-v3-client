import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import {
    areAllSettled,
    buildBandSummary,
    buildMonthNumberDays,
    buildRouteCardRows,
    hasUnrecoveredError,
    isFirstMonthSettled,
    resolveTodayHasNumber,
    buildSummaryEntries,
    resolveOperationView,
    buildLastEntry,
    buildTodayEntry,
    restrictToServiceDays,
} from './operation-page.util';

const cal = (
    calendarId: string,
    calendarName: string,
    startDate: string,
    endDate: string | null,
) => ({ calendarId, calendarName, startDate, endDate }) as CalendarDetailsDto;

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
    it('引き継ぎでも、今日の目撃をまとめた最後が同じ編成の目撃なら「?」を付けない', () => {
        const day = (n: string, as: boolean, id: string) =>
            ({
                operationSightingId: id,
                formation: { formationNumber: n },
                sightedAsOperation: as ? { operationId: 'o' } : null,
            }) as never;
        const summary = {
            latestSighting: latest('2026-12-08T01:00:00Z', '5188'),
            expectedSighting: { formation: { formationNumber: '5188' } },
            sightedAsOperation: { operationId: 'o', operationNumber: '04K' },
        } as never;
        expect(
            buildTodayEntry(summary, '2026-12-08', [
                day('5188', false, 'a'),
                day('5188', true, 'b'),
            ]).inferred,
        ).toBe(false);
        // 最後が別の編成、または今日の目撃が無いなら「?」のまま
        expect(
            buildTodayEntry(summary, '2026-12-08', [
                day('5188', false, 'a'),
                day('5190', true, 'b'),
            ]).inferred,
        ).toBe(true);
        expect(buildTodayEntry(summary, '2026-12-08').inferred).toBe(true);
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

describe('buildLastEntry（続けて同じ編成）', () => {
    const s = (n: string, as: boolean, id: string) =>
        ({
            operationSightingId: id,
            formation: { formationNumber: n },
            sightedAsOperation: as ? { operationId: 'o' } : null,
        }) as never;
    it('最後の日が「目撃 › 同じ編成の写し」なら「?」を付けない', () => {
        expect(
            buildLastEntry({
                '2026-12-05': [s('5188', false, 'a'), s('5188', true, 'b')],
            }),
        ).toEqual({
            formationNumber: '5188',
            inferred: false,
            date: '2026-12-05',
        });
    });
    it('全部写しなら「?」のまま', () => {
        expect(
            buildLastEntry({
                '2026-12-05': [s('5188', true, 'a'), s('5188', true, 'b')],
            })?.inferred,
        ).toBe(true);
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

describe('resolveOperationView', () => {
    const base = {
        operationNumber: '70',
        listsError: false,
        numberMissing: false,
        monthError: false,
    };
    it('番号が無ければ noNumber（ほかの状態より先）', () => {
        expect(
            resolveOperationView({
                ...base,
                operationNumber: null,
                listsError: true,
            }),
        ).toBe('noNumber');
    });
    it('一覧・月の失敗は error、番号が月のどのダイヤにも無ければ operationMissing', () => {
        expect(resolveOperationView({ ...base, listsError: true })).toBe(
            'error',
        );
        expect(resolveOperationView({ ...base, monthError: true })).toBe(
            'error',
        );
        expect(
            resolveOperationView({
                ...base,
                numberMissing: true,
                listsError: true,
            }),
        ).toBe('error');
        expect(resolveOperationView({ ...base, numberMissing: true })).toBe(
            'operationMissing',
        );
        expect(resolveOperationView(base)).toBe('content');
    });
});

describe('areAllSettled / hasUnrecoveredError', () => {
    it('データがあるか失敗したものだけなら揃っている。データは失敗に優先する', () => {
        expect(areAllSettled(['a', 'b'], { a: [] }, ['b'])).toBe(true);
        expect(areAllSettled(['a', 'b'], { a: [] }, [])).toBe(false);
        expect(areAllSettled([], {}, [])).toBe(true);
        expect(hasUnrecoveredError(['a'], { a: [] }, ['a'])).toBe(false);
        expect(hasUnrecoveredError(['a'], {}, ['a'])).toBe(true);
    });
});

describe('resolveTodayHasNumber', () => {
    const op = (n: string) => ({ operationNumber: n }) as never;
    const base = {
        todayCalendarIds: ['t'],
        operationNumber: '70',
        operationsByCalendar: {} as Record<string, never[]>,
        operationsErrorCalendars: [] as string[],
    };
    it('一覧が揃うまでは unknown、番号があれば yes、無ければ no', () => {
        expect(resolveTodayHasNumber(base)).toBe('unknown');
        expect(
            resolveTodayHasNumber({
                ...base,
                operationsByCalendar: { t: [op('70')] },
            }),
        ).toBe('yes');
        expect(
            resolveTodayHasNumber({
                ...base,
                operationsByCalendar: { t: [op('71')] },
            }),
        ).toBe('no');
    });
    it('取得に失敗した今日のダイヤは no、今日のダイヤが無くても no', () => {
        expect(
            resolveTodayHasNumber({
                ...base,
                operationsErrorCalendars: ['t'],
            }),
        ).toBe('no');
        expect(resolveTodayHasNumber({ ...base, todayCalendarIds: [] })).toBe(
            'no',
        );
    });
});

describe('buildMonthNumberDays', () => {
    it('ダイヤの無い日は false、一覧の無いダイヤの日は入れない', () => {
        expect(
            buildMonthNumberDays(
                '2026-02',
                { '2026-02-01': 'a', '2026-02-02': 'b', '2026-02-03': 'c' },
                { '2026-02-01': true, '2026-02-02': false },
            ),
        ).toMatchObject({
            '2026-02-01': true,
            '2026-02-02': false,
            '2026-02-04': false,
        });
        expect('xx' in buildMonthNumberDays('2026-02', {}, {})).toBe(false);
        expect(
            '2026-02-03' in
                buildMonthNumberDays('2026-02', { '2026-02-03': 'c' }, {}),
        ).toBe(false);
        expect(
            Object.keys(buildMonthNumberDays('2026-02', {}, {})),
        ).toHaveLength(28);
    });
});

describe('buildRouteCardRows', () => {
    it('行路が取れなかった運用の行は出さず、ダイヤの見出しを付ける', () => {
        const row = (id: string, name: string) => ({
            calendar: cal(id, name, '2026-03-14', null),
            operation: { operationId: `op-${id}` } as never,
        });
        const trips = { operation: {}, trips: [] } as never;
        expect(
            buildRouteCardRows([row('a', '臨時'), row('b', '臨時2')], {
                'op-b': trips,
            }),
        ).toEqual([{ calendarLabel: '臨時2', calendarId: 'b', trips }]);
    });
});

describe('isFirstMonthSettled', () => {
    const base = {
        datesSettled: true,
        monthCalendarIds: ['a'],
        operationsByCalendar: { a: [] },
        operationsErrorCalendars: [] as string[],
        rowOperationIds: ['o1'],
        tripsByOperation: { o1: {} },
        tripsErrorOperations: [] as string[],
        todayHasNumber: 'no' as const,
        summarySettled: false,
    };
    it('全部揃えば true。今日のダイヤに番号があるときだけ要約も待つ', () => {
        expect(isFirstMonthSettled(base)).toBe(true);
        expect(isFirstMonthSettled({ ...base, datesSettled: false })).toBe(
            false,
        );
        expect(isFirstMonthSettled({ ...base, operationsByCalendar: {} })).toBe(
            false,
        );
        expect(isFirstMonthSettled({ ...base, tripsByOperation: {} })).toBe(
            false,
        );
        expect(
            isFirstMonthSettled({
                ...base,
                tripsErrorOperations: ['o1'],
                tripsByOperation: {},
            }),
        ).toBe(true);
        expect(
            isFirstMonthSettled({ ...base, todayHasNumber: 'unknown' }),
        ).toBe(false);
        expect(isFirstMonthSettled({ ...base, todayHasNumber: 'yes' })).toBe(
            false,
        );
        expect(
            isFirstMonthSettled({
                ...base,
                todayHasNumber: 'yes',
                summarySettled: true,
            }),
        ).toBe(true);
    });
});

describe('buildSummaryEntries / buildBandSummary', () => {
    const base = {
        hasNumber: true,
        todayHasNumber: false,
        summarySettled: false,
        summary: null,
        today: '2026-12-08',
        sightingsByDate: {},
    };
    it('番号が無ければ両方 null、今日のダイヤに番号が無ければ最後の欄', () => {
        expect(buildSummaryEntries({ ...base, hasNumber: false })).toEqual({
            todayEntry: null,
            lastEntry: null,
        });
        expect(buildSummaryEntries(base).todayEntry).toBeNull();
    });
    it('今日のダイヤに番号があれば、要約が届いてから今日の欄を作る', () => {
        const today = { ...base, todayHasNumber: true };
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
        expect(buildBandSummary(null, '2026-12')).toEqual([
            { text: '運用番号を選択してください' },
        ]);
        expect(buildBandSummary('70', '2026-12')).toEqual([
            { text: '70運' },
            { text: '2026年12月' },
        ]);
    });
});
