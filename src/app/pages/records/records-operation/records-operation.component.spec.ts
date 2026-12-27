import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import {
    ActivatedRoute,
    convertToParamMap,
    provideRouter,
    Router,
} from '@angular/router';
import { patchState } from '@ngrx/signals';
import { setAllEntities } from '@ngrx/signals/entities';
import { unprotected } from '@ngrx/signals/testing';
import { BehaviorSubject, Observable, of, Subject, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { RecordsOperationComponent } from './records-operation.component';
import { RecordsOperationService } from './services/records-operation.service';
import { RecordsOperationStore } from './stores/records-operation.store';

/** 営業日は日本時間で 4 時区切りなので、日本時間（UTC+9）の時刻で組む */
const at = (month: number, day: number, hour = 15): Date =>
    new Date(Date.UTC(2026, month - 1, day, hour - 9));

const ONLY_DATE = [
    'hrtime',
    'nextTick',
    'performance',
    'queueMicrotask',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'requestIdleCallback',
    'cancelIdleCallback',
    'setImmediate',
    'clearImmediate',
    'setInterval',
    'clearInterval',
    'setTimeout',
    'clearTimeout',
] as const;

const cal = (
    calendarId: string,
    calendarName: string,
    startDate: string,
    endDate: string | null,
    weekdays: boolean,
) => ({
    calendarId,
    calendarName,
    startDate,
    endDate,
    sunday: !weekdays,
    monday: weekdays,
    tuesday: weekdays,
    wednesday: weekdays,
    thursday: weekdays,
    friday: weekdays,
    saturday: !weekdays,
});
const OLD_WEEKDAY = cal(
    'c-old-w',
    '平日ダイヤ',
    '2025-03-15',
    '2026-03-13',
    true,
);
const OLD_HOLIDAY = cal(
    'c-old-h',
    '土休日ダイヤ',
    '2025-03-15',
    '2026-03-13',
    false,
);
const WEEKDAY = cal('c1', '平日ダイヤ', '2026-03-14', null, true);
const HOLIDAY = cal('c2', '土休日ダイヤ', '2026-03-14', null, false);
// 12/10（木）だけ、type 1 の追加で臨時ダイヤに当たる
const SPECIAL = {
    ...cal('c-sp', '臨時ダイヤ', '2026-12-10', '2026-12-10', false),
    sunday: false,
    saturday: false,
};
const CALENDARS = [OLD_WEEKDAY, OLD_HOLIDAY, WEEKDAY, HOLIDAY, SPECIAL];

const op = (calendarId: string, operationNumber: string) => ({
    operationId: `op-${calendarId}-${operationNumber}`,
    calendarId,
    operationNumber,
});
const OPERATIONS: Record<string, unknown[]> = {
    c1: [op('c1', '70'), op('c1', '71'), op('c1', '95'), op('c1', '100')],
    c2: [op('c2', '70'), op('c2', '71')],
    'c-old-w': [op('c-old-w', '70')],
    'c-old-h': [op('c-old-h', '70')],
    'c-sp': [op('c-sp', '70')],
};

const sighting = (
    id: string,
    sightingTime: string,
    formationNumber: string,
    extra: Record<string, unknown> = {},
) => ({
    operationSightingId: id,
    formationId: `f-${formationNumber}`,
    sightingTime,
    formation: {
        formationId: `f-${formationNumber}`,
        formationNumber,
        vehicleType: '12000系',
    },
    ...extra,
});

const tripsOf = (operationId: string) => ({
    operation: { operationId },
    trips: [
        {
            tripOperationListId: `t-${operationId}`,
            startStationId: 's1',
            endStationId: 's2',
            startTime: { departureDays: 0, departureTime: '06:00:00' },
            endTime: { arrivalDays: 0, arrivalTime: '07:00:00' },
            trip: { depotOut: true, depotIn: true },
        },
    ],
});

function setup(options: {
    params: Record<string, string>;
    now?: Date;
    todaysCalendar?: unknown;
    sightings?: unknown[];
    operationsByCalendar?: Record<string, unknown[]>;
    server?: boolean;
    findMany?: () => Observable<unknown[]>;
    trips$?: Observable<unknown>;
    summary?: unknown;
    summary$?: Observable<unknown>;
    /** 呼ぶたびに前から順に返す（足りなければ summary と同じ） */
    summaries$?: Observable<unknown>[];
    operations$?: (calendarId: string) => Observable<unknown[]>;
    calendarDates$?: Observable<unknown[]>;
    calendarDatesFn?: () => Observable<unknown[]>;
    calendarDates?: unknown[];
    /** findManyActive の返す運用（日付ごと） */
    active?: Record<string, unknown[]>;
    /** findManyActive が失敗する日 */
    activeFailDates?: string[];
    /** CalendarService.findManyActive の返すダイヤ（日付ごと） */
    activeCalendars?: Record<string, unknown[]>;
}) {
    jest.useFakeTimers({
        now: options.now ?? at(12, 8),
        doNotFake: [...ONLY_DATE],
    });
    const paramMap$ = new BehaviorSubject(convertToParamMap(options.params));
    const operations = options.operationsByCalendar ?? OPERATIONS;
    const sightingApi = {
        findManyBySpecificPeriod: jest.fn(
            options.findMany ?? (() => of(options.sightings ?? [])),
        ),
        findOneTimeCrossSectionByOperationNumber: jest.fn(
            () =>
                options.summaries$?.shift() ??
                options.summary$ ??
                of(
                    options.summary ?? {
                        latestSighting: null,
                        expectedSighting: null,
                    },
                ),
        ),
    };
    const operationApi = {
        findManyByCalendarId: jest.fn(
            (p: { calendarId: string }) =>
                options.operations$?.(p.calendarId) ??
                of(operations[p.calendarId] ?? []),
        ),
        findManyActive: jest.fn((p: { date: string }) =>
            options.activeFailDates?.includes(p.date)
                ? throwError(() => new Error('fail'))
                : of(options.active?.[p.date] ?? []),
        ),
        findOneWithTrips: jest.fn(
            (p: { operationId: string }) =>
                options.trips$ ?? of(tripsOf(p.operationId)),
        ),
    };
    const calendarApi = {
        findMany: jest.fn(
            () =>
                options.calendarDatesFn?.() ??
                options.calendarDates$ ??
                of(options.calendarDates ?? []),
        ),
    };
    TestBed.configureTestingModule({
        imports: [RecordsOperationComponent],
        providers: [
            provideHttpClient(),
            provideHttpClientTesting(),
            provideRouter([]),
            { provide: ActivatedRoute, useValue: { paramMap: paramMap$ } },
            { provide: OperationSightingService, useValue: sightingApi },
            { provide: OperationService, useValue: operationApi },
            { provide: CalendarDateService, useValue: calendarApi },
            {
                provide: CalendarService,
                useValue: {
                    findMany: jest.fn(() => of([])),
                    findManyActive: jest.fn((p: { date: string }) =>
                        of(options.activeCalendars?.[p.date] ?? []),
                    ),
                },
            },
            { provide: NotificationService, useValue: { open: jest.fn() } },
            ...(options.server
                ? [{ provide: PLATFORM_ID, useValue: 'server' }]
                : []),
        ],
    });
    TestBed.overrideComponent(RecordsOperationComponent, {
        add: { providers: [RecordsOperationService] },
    });
    const config = {
        selectId: (c: { calendarId: string }) => c.calendarId,
    } as never;
    patchState(
        unprotected(TestBed.inject(CalendarListState)),
        setAllEntities(CALENDARS as never[], config),
    );
    patchState(
        unprotected(TestBed.inject(TodaysCalendarListState)),
        setAllEntities([options.todaysCalendar ?? WEEKDAY] as never[], config),
    );
    const navigate = jest
        .spyOn(TestBed.inject(Router), 'navigate')
        .mockResolvedValue(true);
    const fixture: ComponentFixture<RecordsOperationComponent> =
        TestBed.createComponent(RecordsOperationComponent);
    fixture.detectChanges();
    return {
        fixture,
        sightingApi,
        operationApi,
        navigate,
        paramMap$,
        store: TestBed.inject(RecordsOperationStore),
    };
}

const el = (f: ComponentFixture<unknown>): HTMLElement => f.nativeElement;
const q = (f: ComponentFixture<unknown>, selector: string) =>
    el(f).querySelector<HTMLElement>(selector);
const qa = (f: ComponentFixture<unknown>, selector: string) =>
    Array.from(el(f).querySelectorAll<HTMLElement>(selector));
const cell = (f: ComponentFixture<unknown>, date: string) =>
    q(f, `[data-date="${date}"]`)!;

const PARAMS = { operation_number: '70', month: '2026-12' };

describe('RecordsOperationComponent', () => {
    afterEach(() => jest.useRealTimers());

    it.each([
        ['operation_number が無いとき', { month: '2026-12' }],
        ['calendar_id だけ来たとき', { calendar_id: 'c1' }],
    ])(
        '%s は「運用番号を選択してください」を出し、カレンダーも取得も出さない',
        (_, params) => {
            const { fixture, sightingApi, navigate } = setup({ params });
            expect(q(fixture, 'app-empty-state')!).toHaveTextContent(
                '運用番号を選択してください',
            );
            expect(q(fixture, '[data-testid="records-calendar"]')).toBeNull();
            expect(sightingApi.findManyBySpecificPeriod).not.toHaveBeenCalled();
            expect(navigate).not.toHaveBeenCalled();
        },
    );

    it('calendar_id が来ても読まず、今日のダイヤへの置き換えもしない', () => {
        const { sightingApi, navigate } = setup({
            params: { ...PARAMS, calendar_id: 'c2' },
        });
        expect(navigate).not.toHaveBeenCalled();
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith({
            from: '2026-12-01',
            to: '2026-12-31',
            includeCarriedOver: true,
            operationNumber: '70',
        });
    });

    it('月を運用番号で取り、操作帯の要約は「番号運 年月」', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(el(fixture)).toHaveTextContent('70運 2026年12月');
    });

    it('改正の境目の 2026-03 は、3/13 と 3/16 の両方に 70運のマスが出て、行路が 4 行（新しい改正が先）並ぶ', () => {
        const { fixture } = setup({
            params: { ...PARAMS, month: '2026-03' },
            sightings: [
                sighting('a', '2026-03-13T01:00:00Z', '12101'),
                sighting('b', '2026-03-16T01:00:00Z', '12102'),
            ],
        });
        expect(cell(fixture, '2026-03-13')).toHaveAttribute(
            'data-testid',
            'day-link',
        );
        expect(cell(fixture, '2026-03-16')).toHaveAttribute(
            'data-testid',
            'day-link',
        );
        expect(qa(fixture, '[data-testid="day-off"]')).toHaveLength(0);
        expect(
            qa(fixture, '[data-testid="route-calendar"]').map((e) =>
                e.textContent?.trim(),
            ),
        ).toEqual([
            '2026年3月14日改正 平日ダイヤ',
            '2026年3月14日改正 土休日ダイヤ',
            '2025年3月15日改正 平日ダイヤ',
            '2025年3月15日改正 土休日ダイヤ',
        ]);
    });

    it('土休日ダイヤに無い番号は土日が薄く、形式の日数は平日だけを数える', () => {
        // 12/02 は水曜、12/05 は土曜
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '95' },
            sightings: [
                sighting('a', '2026-12-02T01:00:00Z', '12101'),
                sighting('b', '2026-12-05T01:00:00Z', '12102'),
            ],
        });
        expect(cell(fixture, '2026-12-05')).toHaveAttribute(
            'data-testid',
            'day-off',
        );
        expect(cell(fixture, '2026-12-06')).toHaveAttribute(
            'data-testid',
            'day-off',
        );
        expect(cell(fixture, '2026-12-02')).toHaveAttribute(
            'data-testid',
            'day-link',
        );
        expect(el(fixture)).toHaveTextContent(/12000系\s*1\s*日/);
        // 行路は平日ダイヤの 1 行だけ
        expect(qa(fixture, '[data-testid="route-row"]')).toHaveLength(1);
    });

    it('月のどのダイヤにも番号が無いと「この月に 99運はありません」', () => {
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '99' },
        });
        expect(el(fixture)).toHaveTextContent('この月に 99運はありません');
        expect(q(fixture, '[data-testid="records-calendar"]')).toBeNull();
    });

    it('壊れた month は範囲の最後（今の月）にする', () => {
        const { sightingApi } = setup({
            params: { ...PARAMS, month: '2026-13' },
        });
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith(
            expect.objectContaining({ from: '2026-12-01' }),
        );
    });

    it('一番古いダイヤの施行の月より前は範囲外。前の月ボタンは範囲の中だけ', () => {
        const { fixture, navigate, sightingApi } = setup({
            params: { ...PARAMS, month: '2025-02' },
        });
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith(
            expect.objectContaining({ from: '2026-12-01' }),
        );
        q(fixture, '[data-testid="calendar-prev"]')!.click();
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { operation_number: '70', month: '2026-11' },
        ]);
    });

    it('今の月なら次の月は無効', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(
            (q(fixture, '[data-testid="calendar-next"]') as HTMLButtonElement)
                .disabled,
        ).toBe(true);
    });

    it('一番古い施行の月では前の月が無効', () => {
        const { fixture } = setup({ params: { ...PARAMS, month: '2025-03' } });
        expect(
            (q(fixture, '[data-testid="calendar-prev"]') as HTMLButtonElement)
                .disabled,
        ).toBe(true);
    });

    it('次の月のボタンで month が 1 か月進んだ URL へ移る', () => {
        const { fixture, navigate } = setup({
            params: { ...PARAMS, month: '2026-11' },
        });
        q(fixture, '[data-testid="calendar-next"]')!.click();
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { operation_number: '70', month: '2026-12' },
        ]);
    });

    it('番号を替えると、番号と（URL にある）月だけで移る', () => {
        const { fixture, navigate } = setup({ params: PARAMS });
        (
            fixture.componentInstance as unknown as {
                onOperationNumberChange(n: string): void;
            }
        ).onOperationNumberChange('71');
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { operation_number: '71', month: '2026-12' },
        ]);
    });

    it('今日のダイヤに番号があれば要約を取り、今日の編成を出す（推定は「?」）', () => {
        const { fixture, sightingApi } = setup({
            params: PARAMS,
            summary: {
                latestSighting: sighting('a', '2026-12-08T01:00:00Z', '12101'),
                expectedSighting: { formation: { formationNumber: '12102' } },
                sightedAsOperation: { operationId: 'x', operationNumber: '71' },
            },
        });
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalledWith({ operationNumber: '70' });
        expect(q(fixture, '[data-testid="today-row"]')).toHaveTextContent(
            /今日.*12\/08.*12102\s*\?/,
        );
    });

    it('今日のダイヤに番号があって今日の目撃が無ければ「今日の目撃はまだありません」', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(el(fixture)).toHaveTextContent('今日の目撃はまだありません');
    });

    it('今日のダイヤに番号が無ければ要約を取らず、月の最後の目撃（番号のある日だけ）を出す', () => {
        // 95運は平日ダイヤだけ。今日は土休日ダイヤ。12/05 は土曜（95運の無い日）
        const { fixture, sightingApi } = setup({
            params: { ...PARAMS, operation_number: '95' },
            now: at(12, 6),
            sightings: [
                sighting('a', '2026-12-02T01:00:00Z', '12101'),
                sighting('b', '2026-12-05T01:00:00Z', '12103'),
            ],
        });
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        expect(q(fixture, '[data-testid="last-row"]')).toHaveTextContent(
            /最後の目撃.*12\/2.*12101/,
        );
        expect(q(fixture, '[data-testid="last-row"]')).not.toHaveTextContent(
            /12103/,
        );
        expect(q(fixture, '[data-testid="today-row"]')).toBeNull();
    });

    it('要約の取得に失敗したら、要約のカードに失敗の文を出す（目撃が無いのとは別）', () => {
        const { fixture } = setup({
            params: PARAMS,
            summary$: throwError(() => new Error('summary failed')),
        });
        expect(el(fixture)).toHaveTextContent(
            '最新の目撃を読み込めませんでした',
        );
        expect(el(fixture)).not.toHaveTextContent('今日の目撃はまだありません');
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
    });

    it('4 時をまたいで今日のダイヤに番号が入ったら、今月なら日のダイヤから決めて要約を取り、骨組みのままにしない', () => {
        // 12/07（月）03:00 は前日（日曜）の鉄道日で土休日ダイヤ。95運は平日ダイヤだけ
        const { fixture, sightingApi } = setup({
            params: { ...PARAMS, operation_number: '95' },
            now: at(12, 7, 3),
        });
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        (
            fixture.componentInstance as unknown as {
                now: { set(d: Date): void };
            }
        ).now.set(at(12, 7, 5));
        fixture.detectChanges();
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalledTimes(1);
        expect(q(fixture, '[data-testid="records-skeleton"]')).toBeNull();
        expect(q(fixture, '[data-testid="today-row"]')).not.toBeNull();
    });

    it('4 時をまたいで今日のダイヤから番号が外れたら、今日の欄をやめて最後の目撃にする', () => {
        // 12/05（土）03:00 は前日（金曜）の鉄道日で平日ダイヤ
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '95' },
            now: at(12, 5, 3),
            sightings: [sighting('a', '2026-12-02T01:00:00Z', '12101')],
        });
        expect(q(fixture, '[data-testid="today-row"]')).not.toBeNull();
        (
            fixture.componentInstance as unknown as {
                now: { set(d: Date): void };
            }
        ).now.set(at(12, 5, 5));
        fixture.detectChanges();
        expect(q(fixture, '[data-testid="today-row"]')).toBeNull();
        expect(q(fixture, '[data-testid="last-row"]')).not.toBeNull();
    });

    it('行路のカードを出し、リンクは行のダイヤの運用別時刻表', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(q(fixture, '[data-testid="records-route"]')).not.toBeNull();
        expect(
            qa(fixture, '[data-testid="route-link"]').map((a) =>
                a.getAttribute('href'),
            ),
        ).toEqual([
            '/timetable/operation;operation_number=70;calendar_id=c1',
            '/timetable/operation;operation_number=70;calendar_id=c2',
        ]);
    });

    it('行路が取れなければ行路のカードを出さず、カレンダーは出す', () => {
        const { fixture } = setup({ params: PARAMS, trips$: of(null) });
        expect(q(fixture, '[data-testid="records-route"]')).toBeNull();
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
    });

    it('上のカードが届くまでは骨組みを出し、カレンダーを出さない', () => {
        const trips$ = new Subject<unknown>();
        const summary$ = new Subject<unknown>();
        const { fixture } = setup({ params: PARAMS, trips$, summary$ });
        const skeleton = () => q(fixture, '[data-testid="records-skeleton"]');
        const calendar = () => q(fixture, '[data-testid="records-calendar"]');
        expect(skeleton()).toHaveAttribute('aria-label', '読み込み中');
        expect(calendar()).toBeNull();
        // 行路が全部届く（2 つのダイヤの分）
        trips$.next(tripsOf('x'));
        trips$.complete();
        fixture.detectChanges();
        expect(calendar()).toBeNull();
        summary$.next({ latestSighting: null, expectedSighting: null });
        summary$.complete();
        fixture.detectChanges();
        expect(skeleton()).toBeNull();
        expect(calendar()).not.toBeNull();
    });

    it('ダイヤの日が届くまでは骨組みを出し、カレンダーを動かさない', () => {
        const dates$ = new Subject<unknown[]>();
        const { fixture } = setup({ params: PARAMS, calendarDates$: dates$ });
        expect(q(fixture, '[data-testid="records-skeleton"]')).not.toBeNull();
        expect(q(fixture, '[data-testid="records-calendar"]')).toBeNull();
        dates$.next([]);
        dates$.complete();
        fixture.detectChanges();
        expect(q(fixture, '[data-testid="records-skeleton"]')).toBeNull();
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
    });

    it('ダイヤの日の取得に失敗しても骨組みのままにせず、何も薄くしない', () => {
        // 95運は平日ダイヤだけ。12/05 は土曜
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '95' },
            calendarDates$: throwError(() => new Error('dates failed')),
            sightings: [
                sighting('a', '2026-12-02T01:00:00Z', '12101'),
                sighting('b', '2026-12-05T01:00:00Z', '12102'),
            ],
        });
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
        expect(qa(fixture, '[data-testid="day-off"]')).toHaveLength(0);
        expect(cell(fixture, '2026-12-05')).toHaveAttribute(
            'data-testid',
            'day-link',
        );
        // 形式の日数も絞らない
        expect(el(fixture)).toHaveTextContent(/12000系\s*2\s*日/);
    });

    it('ダイヤの日が取れないときは、番号が無いように見えても「ありません」を出さない', () => {
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '99' },
            calendarDates$: throwError(() => new Error('dates failed')),
        });
        expect(el(fixture)).not.toHaveTextContent('運はありません');
    });

    it('臨時ダイヤの日（type 1 の追加）は薄くならず、その行が行路に出る', () => {
        const { fixture } = setup({
            params: PARAMS,
            calendarDates: [
                {
                    calendarId: 'c-sp',
                    date: '2026-12-10',
                    exceptionType: 1,
                },
            ],
            sightings: [sighting('a', '2026-12-10T01:00:00Z', '12101')],
        });
        expect(cell(fixture, '2026-12-10')).toHaveAttribute(
            'data-testid',
            'day-link',
        );
        expect(
            qa(fixture, '[data-testid="route-calendar"]').map((e) =>
                e.textContent?.trim(),
            ),
        ).toContain('臨時ダイヤ');
    });

    it('定期のカレンダーだけの月は、その日の運用を取りにいかない', () => {
        const { operationApi } = setup({
            params: PARAMS,
            calendarDates: [
                { calendarId: 'c2', date: '2026-12-23', exceptionType: 1 },
                { calendarId: 'c-sp', date: '2026-12-10', exceptionType: 1 },
                { calendarId: 'c1', date: '2026-12-29', exceptionType: 2 },
            ],
        });
        expect(operationApi.findManyActive).not.toHaveBeenCalled();
    });

    it('定期の一覧に無いカレンダーの type 1 の日だけ、その日の運用を取り、そのマスに出す', () => {
        const { fixture, operationApi } = setup({
            params: { ...PARAMS, operation_number: '91K' },
            calendarDates: [
                { calendarId: 'c-x', date: '2026-12-12', exceptionType: 1 },
                { calendarId: 'c-x', date: '2026-12-12', exceptionType: 1 },
                { calendarId: 'c2', date: '2026-12-13', exceptionType: 1 },
            ],
            active: {
                '2026-12-12': [op('c-x', '91K')],
            },
            activeCalendars: {
                '2026-12-12': [
                    {
                        ...SPECIAL,
                        calendarId: 'c-x',
                        calendarName: '花博臨ダイヤ',
                        startDate: '2026-12-12',
                        endDate: '2026-12-12',
                        kind: 'special',
                    },
                ],
            },
            sightings: [sighting('a', '2026-12-12T01:00:00Z', '12101')],
        });
        expect(operationApi.findManyActive.mock.calls).toEqual([
            [{ date: '2026-12-12' }],
        ]);
        expect(cell(fixture, '2026-12-12')).toHaveAttribute(
            'data-testid',
            'day-link',
        );
        expect(
            qa(fixture, '[data-testid="route-calendar"]').map((e) =>
                e.textContent?.trim(),
            ),
        ).toContain('花博臨ダイヤ');
        expect(el(fixture)).not.toHaveTextContent('運はありません');
    });

    it('臨時の日の取得が失敗しても、月の残りは出し、その日は定期のダイヤに戻る', () => {
        const error = jest
            .spyOn(console, 'error')
            .mockImplementation(() => undefined);
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '91K' },
            calendarDates: [
                { calendarId: 'c-x', date: '2026-12-12', exceptionType: 1 },
                { calendarId: 'c-y', date: '2026-12-13', exceptionType: 1 },
            ],
            active: { '2026-12-12': [op('c-x', '91K')] },
            activeFailDates: ['2026-12-13'],
            sightings: [
                sighting('a', '2026-12-12T01:00:00Z', '12101'),
                sighting('b', '2026-12-13T01:00:00Z', '12102'),
            ],
            activeCalendars: {
                '2026-12-12': [
                    {
                        ...SPECIAL,
                        calendarId: 'c-x',
                        calendarName: '花博臨ダイヤ',
                        startDate: '2026-12-12',
                        endDate: '2026-12-12',
                    },
                ],
            },
        });
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
        expect(cell(fixture, '2026-12-12')).toHaveAttribute(
            'data-testid',
            'day-link',
        );
        expect(cell(fixture, '2026-12-13')).not.toHaveAttribute(
            'data-testid',
            'day-link',
        );
        expect(error).toHaveBeenCalled();
    });

    it('URL の番号が候補に無くても、セレクトに出す', async () => {
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '999' },
        });
        await fixture.whenStable();
        fixture.detectChanges();
        expect(
            q(fixture, '[data-testid="operation-select"]'),
        ).toHaveTextContent('999');
    });

    it('サーバーでは取得せず、骨組みを描く', () => {
        const { fixture, sightingApi, operationApi } = setup({
            params: PARAMS,
            server: true,
        });
        expect(sightingApi.findManyBySpecificPeriod).not.toHaveBeenCalled();
        expect(operationApi.findManyByCalendarId).not.toHaveBeenCalled();
        expect(q(fixture, '[data-testid="records-skeleton"]')).not.toBeNull();
        expect(q(fixture, '[data-testid="records-calendar"]')).toBeNull();
    });

    it('今の改正のダイヤの運用の一覧も取り、番号の候補にする（100 は外す）', () => {
        const { operationApi } = setup({ params: PARAMS });
        const ids = operationApi.findManyByCalendarId.mock.calls.map(
            ([p]) => p.calendarId,
        );
        expect(ids).toEqual(expect.arrayContaining(['c1', 'c2']));
        expect(ids).not.toContain('c-old-w');
    });

    it('月の目撃の取得に失敗したら再読み込みを出し、押すと取り直す', () => {
        let fail = true;
        const { fixture, sightingApi } = setup({
            params: PARAMS,
            findMany: () =>
                fail ? new Observable((s) => s.error(new Error('x'))) : of([]),
        });
        expect(el(fixture)).toHaveTextContent('読み込めませんでした');
        fail = false;
        q(fixture, 'app-empty-state button')!.click();
        fixture.detectChanges();
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledTimes(2);
        expect(el(fixture)).not.toHaveTextContent('読み込めませんでした');
    });

    it('月のダイヤの運用の一覧の取得に失敗したら再読み込みを出し、押すと force で取り直す', () => {
        let fail = true;
        const { fixture, operationApi } = setup({
            params: PARAMS,
            operations$: (calendarId) =>
                fail
                    ? throwError(() => new Error('operations failed'))
                    : of(OPERATIONS[calendarId] ?? []),
        });
        expect(el(fixture)).toHaveTextContent('読み込めませんでした');
        fail = false;
        q(fixture, 'app-empty-state button')!.click();
        fixture.detectChanges();
        expect(operationApi.findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: 'c1',
            forceReload: true,
        });
        expect(el(fixture)).not.toHaveTextContent('読み込めませんでした');
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
    });

    it.each([
        ['別の番号', { operationNumber: '71', month: '2026-12' }],
        ['別の月', { operationNumber: '70', month: '2026-11' }],
    ])('ストアに残った%sの目撃はカレンダーに出さない', (_, sightingsFor) => {
        const { fixture, store } = setup({
            params: PARAMS,
            findMany: () => new Subject<unknown[]>(),
        });
        patchState(unprotected(store), {
            sightings: [
                sighting('x', '2026-12-02T01:00:00Z', '99999'),
            ] as never[],
            sightingsFor,
        });
        fixture.detectChanges();
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
        expect(el(fixture)).not.toHaveTextContent('99999');
    });

    it('番号を替えたとき、前の番号の目撃を出さない', () => {
        let call = 0;
        const { fixture, paramMap$ } = setup({
            params: PARAMS,
            findMany: () =>
                call++ === 0
                    ? of([sighting('s', '2026-12-02T01:00:00Z', '12111')])
                    : new Subject<unknown[]>(),
        });
        expect(el(fixture)).toHaveTextContent('12111');
        paramMap$.next(
            convertToParamMap({ ...PARAMS, operation_number: '71' }),
        );
        fixture.detectChanges();
        expect(el(fixture)).not.toHaveTextContent('12111');
    });

    it('月を移る間は骨組みに戻さず、別の番号に移ったら骨組みに戻る', () => {
        const sightings = [new Subject<unknown[]>(), new Subject<unknown[]>()];
        const dates = [new Subject<unknown[]>(), new Subject<unknown[]>()];
        let sightingCall = 0;
        let dateCall = 0;
        const { fixture, paramMap$ } = setup({
            params: { ...PARAMS, month: '2026-11' },
            findMany: () =>
                sightings[sightingCall++] ?? new Subject<unknown[]>(),
            calendarDatesFn: () =>
                dates[dateCall++] ?? new Subject<unknown[]>(),
        });
        const skeleton = () => q(fixture, '[data-testid="records-skeleton"]');
        const calendar = () => q(fixture, '[data-testid="records-calendar"]');
        expect(skeleton()).not.toBeNull();
        sightings[0].next([]);
        sightings[0].complete();
        dates[0].next([]);
        dates[0].complete();
        fixture.detectChanges();
        expect(calendar()).not.toBeNull();

        // 次の月へ。月の取得とダイヤの日が返る前でも、カレンダーと行路を残す
        paramMap$.next(convertToParamMap({ ...PARAMS, month: '2026-12' }));
        fixture.detectChanges();
        expect(skeleton()).toBeNull();
        expect(calendar()).not.toBeNull();
        expect(q(fixture, '[data-testid="records-route"]')).not.toBeNull();

        // 別の番号へ移ったら骨組みに戻る
        paramMap$.next(
            convertToParamMap({ ...PARAMS, operation_number: '71' }),
        );
        fixture.detectChanges();
        expect(skeleton()).not.toBeNull();
        expect(calendar()).toBeNull();
    });

    it('番号なしでも今の改正のダイヤの一覧を取り、候補を出す', async () => {
        const { fixture, operationApi } = setup({ params: {} });
        const ids = operationApi.findManyByCalendarId.mock.calls.map(
            ([p]) => p.calendarId,
        );
        expect(ids).toEqual(expect.arrayContaining(['c1', 'c2']));
        await fixture.whenStable();
        fixture.detectChanges();
        q(fixture, '[data-testid="operation-select"]')!.click();
        fixture.detectChanges();
        const options = Array.from(document.querySelectorAll('mat-option')).map(
            (o) => o.textContent?.trim(),
        );
        expect(options).toEqual(['70', '71', '95']);
    });

    it('番号なしでも、サーバーでは一覧を取らない', () => {
        const { operationApi } = setup({ params: {}, server: true });
        expect(operationApi.findManyByCalendarId).not.toHaveBeenCalled();
    });

    it('今日のダイヤにある番号 → 無い番号 → 元の番号と移っても、要約を取り直して骨組みで止まらない', () => {
        // 70（今日の平日ダイヤにある）→ 99（どこにも無い）→ 70
        const { fixture, paramMap$, sightingApi } = setup({
            params: PARAMS,
            summaries$: [new Subject<unknown>()],
        });
        paramMap$.next(
            convertToParamMap({ ...PARAMS, operation_number: '99' }),
        );
        fixture.detectChanges();
        paramMap$.next(convertToParamMap(PARAMS));
        fixture.detectChanges();
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalledTimes(2);
        expect(q(fixture, '[data-testid="records-skeleton"]')).toBeNull();
    });

    it('「この月に ○運はありません」の画面にも、前後の月へ移る操作を出す', () => {
        const { fixture, navigate } = setup({
            params: { ...PARAMS, operation_number: '99', month: '2026-11' },
        });
        expect(el(fixture)).toHaveTextContent('この月に 99運はありません');
        expect(q(fixture, '[data-testid="records-calendar"]')).toBeNull();
        q(fixture, '[data-testid="calendar-next"]')!.click();
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { operation_number: '99', month: '2026-12' },
        ]);
        expect(
            (q(fixture, '[data-testid="calendar-prev"]') as HTMLButtonElement)
                .disabled,
        ).toBe(false);
    });

    it('今日のダイヤに番号が無く月に目撃も無いとき、「この月の目撃はありません」は 1 回だけ出す', () => {
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '95' },
            now: at(12, 6),
        });
        const count = (el(fixture).textContent ?? '').split(
            'この月の目撃はありません',
        ).length;
        expect(count - 1).toBe(1);
    });

    it('URL の番号が 100 のときは、番号が無いときと同じに扱う', () => {
        const { fixture, sightingApi } = setup({
            params: { ...PARAMS, operation_number: '100' },
        });
        expect(q(fixture, 'app-empty-state')!).toHaveTextContent(
            '運用番号を選択してください',
        );
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        expect(sightingApi.findManyBySpecificPeriod).not.toHaveBeenCalled();
    });

    it('番号の無い臨時ダイヤの日は薄くなる', () => {
        // 12/10（木）は type 1 の追加で臨時ダイヤに当たる。95運は平日ダイヤだけ
        const { fixture } = setup({
            params: { ...PARAMS, operation_number: '95' },
            calendarDates: [
                { calendarId: 'c-sp', date: '2026-12-10', exceptionType: 1 },
            ],
        });
        expect(cell(fixture, '2026-12-10')).toHaveAttribute(
            'data-testid',
            'day-off',
        );
    });

    it('行路の行は、臨時ダイヤが同じ改正の平日・土休日の後ろに並ぶ', () => {
        const { fixture } = setup({
            params: PARAMS,
            calendarDates: [
                { calendarId: 'c-sp', date: '2026-12-10', exceptionType: 1 },
            ],
        });
        expect(
            qa(fixture, '[data-testid="route-calendar"]').map((e) =>
                e.textContent?.trim(),
            ),
        ).toEqual([
            '2026年3月14日改正 平日ダイヤ',
            '2026年3月14日改正 土休日ダイヤ',
            '臨時ダイヤ',
        ]);
    });

    it('ダイヤの日が取れなかった月は、今日のダイヤを日のダイヤから決めず、今日のダイヤの一覧を使う', () => {
        // 12/08（火）が祝日で今日のダイヤは土休日だが、ダイヤの日の取得に失敗した。95運は平日ダイヤだけ
        const { fixture, sightingApi } = setup({
            params: { ...PARAMS, operation_number: '95' },
            todaysCalendar: HOLIDAY,
            calendarDates$: throwError(() => new Error('dates failed')),
        });
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        expect(q(fixture, '[data-testid="today-row"]')).toBeNull();
    });
});
