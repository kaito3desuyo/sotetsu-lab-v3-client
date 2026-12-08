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
const OLD = cal('c-old', '平日', '2025-03-01', '2026-03-13', true);
const WEEKDAY = cal('c1', '平日', '2026-03-14', null, true);
const HOLIDAY = cal('c2', '土休日', '2026-03-14', null, false);
const CALENDARS = [OLD, WEEKDAY, HOLIDAY];

const op = (calendarId: string, operationNumber: string) => ({
    operationId: `op-${calendarId}-${operationNumber}`,
    calendarId,
    operationNumber,
});

const sighting = (
    id: string,
    sightingTime: string,
    formationNumber: string,
    extra: Record<string, unknown> = {},
) => ({
    operationSightingId: id,
    formationId: `f-${formationNumber}`,
    sightingTime,
    operationId: 'op-c1-70',
    formation: {
        formationId: `f-${formationNumber}`,
        formationNumber,
        vehicleType: '12000系',
    },
    ...extra,
});

const TRIPS = {
    operation: op('c1', '70'),
    trips: [
        {
            tripOperationListId: 't1',
            startStationId: 's1',
            endStationId: 's2',
            startTime: { departureDays: 0, departureTime: '06:00:00' },
            endTime: { arrivalDays: 0, arrivalTime: '07:00:00' },
            trip: { depotOut: true, depotIn: true },
        },
    ],
};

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
    operations$?: (calendarId: string) => Observable<unknown[]>;
    calendarDates$?: Observable<unknown[]>;
    calendarDatesFn?: () => Observable<unknown[]>;
    calendarDates?: unknown[];
}) {
    jest.useFakeTimers({
        now: options.now ?? at(12, 8),
        doNotFake: [...ONLY_DATE],
    });
    const paramMap$ = new BehaviorSubject(convertToParamMap(options.params));
    const operations = options.operationsByCalendar ?? {
        c1: [op('c1', '70'), op('c1', '71'), op('c1', '100')],
        c2: [op('c2', '70')],
        'c-old': [op('c-old', '70')],
    };
    const sightingApi = {
        findManyBySpecificPeriod: jest.fn(
            options.findMany ?? (() => of(options.sightings ?? [])),
        ),
        findOneTimeCrossSectionByOperationNumber: jest.fn(
            () =>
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
        findOneWithTrips: jest.fn(() => options.trips$ ?? of(TRIPS)),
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

const PARAMS = { calendar_id: 'c1', operation_number: '70', month: '2026-12' };

describe('RecordsOperationComponent', () => {
    afterEach(() => jest.useRealTimers());

    it('calendar_id が無ければ今日のダイヤで置き換える（replaceUrl）', () => {
        const { navigate, sightingApi } = setup({
            params: { operation_number: '70' },
        });
        expect(navigate).toHaveBeenCalledWith(
            [
                'records',
                'operation',
                { calendar_id: 'c1', operation_number: '70' },
            ],
            { replaceUrl: true },
        );
        expect(sightingApi.findManyBySpecificPeriod).not.toHaveBeenCalled();
    });

    it('calendar_id が一覧に無ければ「ダイヤが見つかりません」', () => {
        const { fixture, sightingApi } = setup({
            params: { calendar_id: 'nope', operation_number: '70' },
        });
        expect(el(fixture)).toHaveTextContent('ダイヤが見つかりません');
        expect(sightingApi.findManyBySpecificPeriod).not.toHaveBeenCalled();
    });

    it('operation_number が無ければ「運用番号を選んでください」を出し、カレンダーは出さない', () => {
        const { fixture } = setup({ params: { calendar_id: 'c1' } });
        expect(q(fixture, 'app-empty-state')!).toHaveTextContent(
            '運用番号を選んでください',
        );
        expect(q(fixture, '[data-testid="records-calendar"]')).toBeNull();
    });

    it('そのダイヤに無い番号は「このダイヤに 99運はありません」で、目撃を取らない', () => {
        const { fixture, sightingApi } = setup({
            params: { ...PARAMS, operation_number: '99' },
        });
        expect(el(fixture)).toHaveTextContent('このダイヤに 99運はありません');
        expect(sightingApi.findManyBySpecificPeriod).not.toHaveBeenCalled();
    });

    it('月を運用の id で取り、操作帯の要約は「ダイヤ 番号運 年月」', () => {
        const { fixture, sightingApi } = setup({ params: PARAMS });
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith({
            from: '2026-12-01',
            to: '2026-12-31',
            includeCarriedOver: true,
            operationId: 'op-c1-70',
        });
        expect(el(fixture)).toHaveTextContent(
            '2026年3月14日改正 平日 70運 2026年12月',
        );
    });

    it('壊れた month は範囲の最後（今の月）にする', () => {
        const { sightingApi } = setup({
            params: { ...PARAMS, month: '2026-13' },
        });
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith(
            expect.objectContaining({ from: '2026-12-01' }),
        );
    });

    it('施行の前の月は範囲外なので今の月にする。前の月ボタンは範囲の中だけ', () => {
        const { fixture, navigate, sightingApi } = setup({
            params: { ...PARAMS, month: '2026-02' },
        });
        expect(sightingApi.findManyBySpecificPeriod).toHaveBeenCalledWith(
            expect.objectContaining({ from: '2026-12-01' }),
        );
        q(fixture, '[data-testid="calendar-prev"]')!.click();
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { calendar_id: 'c1', operation_number: '70', month: '2026-11' },
        ]);
    });

    it('今の月なら次の月は無効', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(
            (q(fixture, '[data-testid="calendar-next"]') as HTMLButtonElement)
                .disabled,
        ).toBe(true);
    });

    it('施行開始の月では前の月が無効', () => {
        const { fixture } = setup({
            params: { ...PARAMS, month: '2026-03' },
        });
        expect(
            (q(fixture, '[data-testid="calendar-prev"]') as HTMLButtonElement)
                .disabled,
        ).toBe(true);
    });

    it('今日のダイヤなら要約を取り、今日の編成を出す（推定は「?」）', () => {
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

    it('今日のダイヤで今日の目撃が無ければ「今日の目撃はまだありません」', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(el(fixture)).toHaveTextContent('今日の目撃はまだありません');
    });

    it('今日のダイヤでなければ要約を取らず、月の最後の目撃を「最後の目撃」に出す', () => {
        const { fixture, sightingApi } = setup({
            params: { ...PARAMS, calendar_id: 'c2' },
            todaysCalendar: WEEKDAY,
            sightings: [
                sighting('a', '2026-12-02T01:00:00Z', '12101'),
                sighting('b', '2026-12-05T01:00:00Z', '12103'),
            ],
        });
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        expect(q(fixture, '[data-testid="last-row"]')).toHaveTextContent(
            /最後の目撃.*12\/5.*12103/,
        );
        expect(q(fixture, '[data-testid="today-row"]')).toBeNull();
    });

    it('行路のカードを出す', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(q(fixture, '[data-testid="records-route"]')).not.toBeNull();
    });

    it('行路が取れなければ行路のカードを出さない', () => {
        const { fixture } = setup({
            params: PARAMS,
            trips$: of(null),
        });
        expect(q(fixture, '[data-testid="records-route"]')).toBeNull();
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
    });

    it('充当された形式のカードは、ダイヤの日でない日の目撃を数えない', () => {
        // 2026-12-06 は日曜（平日ダイヤの日でない）
        const { fixture } = setup({
            params: PARAMS,
            sightings: [
                sighting('a', '2026-12-02T01:00:00Z', '12101'),
                sighting('b', '2026-12-06T01:00:00Z', '12102'),
            ],
        });
        expect(el(fixture)).toHaveTextContent(/12000系\s*1\s*日/);
    });

    it('上のカードが届くまでは骨組みを出し、カレンダーを出さない', () => {
        const trips$ = new Subject<unknown>();
        const summary$ = new Subject<unknown>();
        const { fixture } = setup({ params: PARAMS, trips$, summary$ });
        const skeleton = () => q(fixture, '[data-testid="records-skeleton"]');
        const calendar = () => q(fixture, '[data-testid="records-calendar"]');
        expect(skeleton()).toHaveAttribute('aria-label', '読み込み中');
        expect(calendar()).toBeNull();
        trips$.next(TRIPS);
        trips$.complete();
        fixture.detectChanges();
        expect(calendar()).toBeNull();
        summary$.next({ latestSighting: null, expectedSighting: null });
        summary$.complete();
        fixture.detectChanges();
        expect(skeleton()).toBeNull();
        expect(calendar()).not.toBeNull();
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

    it('取得に失敗したら再読み込みを出し、押すと取り直す', () => {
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

    it('ダイヤを替えるとき、番号が新しいダイヤにあれば残し、月は消す', () => {
        const { fixture, navigate } = setup({ params: PARAMS });
        (
            fixture.componentInstance as unknown as {
                onCalendarChange(id: string): void;
            }
        ).onCalendarChange('c2');
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { calendar_id: 'c2', operation_number: '70' },
        ]);
    });

    it('ダイヤを替えるとき、番号が新しいダイヤに無ければ番号を外す', () => {
        const { fixture, navigate } = setup({
            params: { ...PARAMS, operation_number: '71' },
        });
        (
            fixture.componentInstance as unknown as {
                onCalendarChange(id: string): void;
            }
        ).onCalendarChange('c2');
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { calendar_id: 'c2' },
        ]);
    });

    it('改正の境目の月には、もう一方の改正の同じ番号の運用へのリンクを置く', () => {
        const { fixture, operationApi } = setup({
            params: { ...PARAMS, month: '2026-03' },
        });
        expect(operationApi.findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: 'c-old',
        });
        const link = q(fixture, '[data-testid="boundary-link"]')!;
        expect(link).toHaveTextContent('2025年3月1日改正 平日の 70運の記録');
        expect(link).toHaveAttribute(
            'href',
            '/records/operation;calendar_id=c-old;operation_number=70;month=2026-03',
        );
    });

    it('境目の月でなければ、もう一方の運用の一覧を取らない', () => {
        const { fixture, operationApi } = setup({ params: PARAMS });
        expect(operationApi.findManyByCalendarId).toHaveBeenCalledTimes(1);
        expect(q(fixture, '[data-testid="boundary-link"]')).toBeNull();
    });

    it('もう一方の改正に同じ番号が無ければリンクを置かない', () => {
        const { fixture } = setup({
            params: { ...PARAMS, month: '2026-03' },
            operationsByCalendar: {
                c1: [op('c1', '70')],
                'c-old': [op('c-old', '71')],
            },
        });
        expect(q(fixture, '[data-testid="boundary-link"]')).toBeNull();
    });

    it('次の月のボタンで month が 1 か月進んだ URL へ移る', () => {
        const { fixture, navigate } = setup({
            params: { ...PARAMS, month: '2026-11' },
        });
        q(fixture, '[data-testid="calendar-next"]')!.click();
        expect(navigate).toHaveBeenCalledWith([
            'records',
            'operation',
            { calendar_id: 'c1', operation_number: '70', month: '2026-12' },
        ]);
    });

    it.each([
        ['別の運用', { operationId: 'op-other', month: '2026-12' }],
        ['別の月', { operationId: 'op-c1-70', month: '2026-11' }],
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

    it.each([
        ['運用番号があるとき', PARAMS],
        ['運用番号が無いとき', { calendar_id: 'c1' }],
    ])(
        '運用の一覧の取得に失敗したら、%s も再読み込みを出し、押すと一覧を取り直す',
        (_, params) => {
            let fail = true;
            const { fixture, operationApi } = setup({
                params,
                operations$: (calendarId) =>
                    fail
                        ? throwError(() => new Error('operations failed'))
                        : of([op(calendarId, '70')]),
            });
            expect(el(fixture)).toHaveTextContent('読み込めませんでした');
            expect(operationApi.findManyByCalendarId).toHaveBeenCalledTimes(1);
            fail = false;
            q(fixture, 'app-empty-state button')!.click();
            fixture.detectChanges();
            expect(operationApi.findManyByCalendarId).toHaveBeenCalledTimes(2);
            expect(el(fixture)).not.toHaveTextContent('読み込めませんでした');
        },
    );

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

    it('ダイヤの日の取得に失敗しても骨組みのままにせず、日を薄くしない', () => {
        const { fixture } = setup({
            params: {
                calendar_id: 'c2',
                operation_number: '70',
                month: '2026-12',
            },
            calendarDates$: throwError(() => new Error('dates failed')),
        });
        expect(q(fixture, '[data-testid="records-calendar"]')).not.toBeNull();
        expect(q(fixture, '[data-testid="day-off"]')).toBeNull();
    });

    it('4 時をまたいで今日のダイヤになったら、要約を取って骨組みのままにしない', () => {
        const { fixture, sightingApi } = setup({
            // 12/08 03:00（日本時間）は前日の鉄道日。今日のダイヤは土休日（c2）にしておく
            params: PARAMS,
            todaysCalendar: HOLIDAY,
            now: at(12, 8, 3),
        });
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).not.toHaveBeenCalled();
        const todays = TestBed.inject(TodaysCalendarListState);
        patchState(
            unprotected(todays),
            setAllEntities(
                [WEEKDAY] as never[],
                {
                    selectId: (c: { calendarId: string }) => c.calendarId,
                } as never,
            ),
        );
        fixture.detectChanges();
        expect(
            sightingApi.findOneTimeCrossSectionByOperationNumber,
        ).toHaveBeenCalledTimes(1);
        expect(q(fixture, '[data-testid="records-skeleton"]')).toBeNull();
    });

    it('最後の目撃と「この月の目撃はありません」は、ダイヤの日に絞った目撃から作る', () => {
        // 12/06 は日曜（平日ダイヤの日でない）。今日のダイヤでないので最後の目撃を出す
        const { fixture } = setup({
            params: PARAMS,
            todaysCalendar: HOLIDAY,
            sightings: [
                sighting('a', '2026-12-02T01:00:00Z', '12101'),
                sighting('b', '2026-12-06T01:00:00Z', '12102'),
            ],
        });
        expect(q(fixture, '[data-testid="last-row"]')).toHaveTextContent(
            /12101/,
        );
        expect(q(fixture, '[data-testid="last-row"]')).not.toHaveTextContent(
            /12102/,
        );
    });

    it('目撃がダイヤの日でない日だけなら「この月の目撃はありません」', () => {
        const { fixture } = setup({
            params: PARAMS,
            sightings: [sighting('b', '2026-12-06T01:00:00Z', '12102')],
        });
        expect(q(fixture, '[data-testid="month-empty"]')).not.toBeNull();
    });

    it('行路のカードの運用別時刻表リンクは、見ているダイヤの形', () => {
        const { fixture } = setup({ params: PARAMS });
        expect(q(fixture, '[data-testid="route-link"]')).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=70;calendar_id=c1',
        );
    });

    it('月を移る間は骨組みに戻さず、別の運用に移ったら骨組みに戻る', () => {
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

        // 次の月へ。月の取得とダイヤの日が返る前でも、カレンダーを残す
        paramMap$.next(convertToParamMap({ ...PARAMS, month: '2026-12' }));
        fixture.detectChanges();
        expect(skeleton()).toBeNull();
        expect(calendar()).not.toBeNull();

        // 別の運用へ移ったら骨組みに戻る
        paramMap$.next(
            convertToParamMap({ ...PARAMS, operation_number: '71' }),
        );
        fixture.detectChanges();
        expect(skeleton()).not.toBeNull();
        expect(calendar()).toBeNull();
    });
});
