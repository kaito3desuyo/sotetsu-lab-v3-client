import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import {
    RevisionComparisonDto,
    RevisionGroupDto,
    RevisionGroupStatus,
    RevisionTripPair,
} from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { AdminRevisionComparisonComponent } from './admin-revision-comparison.component';
import { AdminRevisionComparisonService } from './services/admin-revision-comparison.service';
import { AdminRevisionComparisonStore } from './stores/admin-revision-comparison.store';
import { DEFAULT_REVISION_FILTER } from './utils/revision-rows.util';

const NEW_ID = '11111111-1111-4111-8111-111111111111';
const OLD_ID = '22222222-2222-4222-8222-222222222222';
const HOLIDAY_ID = '33333333-3333-4333-8333-333333333333';
const ST_EBINA = '44444444-4444-4444-8444-444444444444';
const ST_YOKOHAMA = '55555555-5555-4555-8555-555555555555';

function calendar(
    calendarId: string,
    calendarName: string,
    dayPattern: 'weekday' | 'holiday',
    startDate: string,
): RegularTimetableDto {
    return {
        calendarId,
        serviceId: 'sv',
        calendarName,
        sunday: false,
        monday: false,
        tuesday: false,
        wednesday: false,
        thursday: false,
        friday: false,
        saturday: false,
        startDate,
        endDate: null,
        createdAt: '',
        updatedAt: '',
        dayPattern,
        operationCount: 0,
        tripCount: 0,
        childCalendarIds: [],
    };
}

const CALENDARS = [
    calendar(OLD_ID, '平日ダイヤ', 'weekday', '2026-03-14'),
    calendar(NEW_ID, '平日ダイヤ', 'weekday', '2027-03-13'),
    calendar(HOLIDAY_ID, '土休日ダイヤ', 'holiday', '2027-03-13'),
];

function summary(
    tripNumber: string,
    tripBlockId: string,
    firstTime: string,
    overrides: Partial<TripSummaryDto> = {},
): TripSummaryDto {
    return {
        tripId: `t-${tripNumber}`,
        tripNumber,
        tripBlockId,
        calendarId: OLD_ID,
        tripDirection: 0,
        tripClassId: 'class-1',
        tripClassName: '各停',
        tripClassColor: '#123456',
        firstStationId: ST_EBINA,
        firstDays: 1,
        firstTime,
        lastStationId: ST_YOKOHAMA,
        lastDays: 1,
        lastTime: '06:39:00',
        operationIds: [],
        stationDays: null,
        stationTime: null,
        groupSize: 1,
        ...overrides,
    };
}

function pair(
    previous: TripSummaryDto,
    current: TripSummaryDto | null = null,
    dismissed = false,
): RevisionTripPair {
    return {
        previous,
        current,
        isSame: current === null ? null : true,
        dismissed,
    };
}

function group(
    tripBlockId: string,
    status: RevisionGroupStatus,
    trips: RevisionTripPair[],
): RevisionGroupDto {
    return { tripBlockId, status, trips };
}

function entered(
    tripBlockId: string,
    status: 'same' | 'changed',
    tripNumber: string,
    time: string,
): RevisionGroupDto {
    return group(tripBlockId, status, [
        pair(
            summary(tripNumber, tripBlockId, time),
            summary(tripNumber, `cur-${tripBlockId}`, time),
        ),
    ]);
}

/** 残り 2・一部 1・入力済み 3・対象外 1。「新しい列車」が 1 本 */
function comparison(): RevisionComparisonDto {
    return {
        calendarId: NEW_ID,
        previousCalendar: { calendarId: OLD_ID, startDate: '2026-03-14' },
        groups: [
            group('gR1', 'remaining', [
                pair(summary('6001', 'gR1', '06:05:00')),
            ]),
            group('gR2', 'remaining', [
                pair(summary('6002', 'gR2', '06:30:00')),
                pair(
                    summary('6004', 'gR2', '06:50:00', {
                        tripClassName: '快速',
                    }),
                ),
            ]),
            group('gP', 'partial', [
                pair(
                    summary('7001', 'gP', '07:00:00'),
                    summary('7001', 'cur-gP', '07:00:00'),
                ),
                pair(summary('7003', 'gP', '07:20:00')),
            ]),
            entered('gS1', 'same', '8001', '08:00:00'),
            entered('gS2', 'same', '8003', '08:10:00'),
            entered('gC', 'changed', '8005', '08:20:00'),
            group('gD', 'dismissed', [
                pair(summary('9001', 'gD', '09:00:00'), null, true),
            ]),
        ],
        addedTrips: [summary('A100', 'cur-added', '10:00:00')],
    };
}

describe('AdminRevisionComparisonComponent', () => {
    let fixture: ComponentFixture<AdminRevisionComparisonComponent>;
    let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    const router = { navigate: jest.fn() };
    const notification = { open: jest.fn() };
    const calendarService = { findManyRegular: jest.fn() };
    const operationService = { findManyByCalendarId: jest.fn() };
    const tripBlockService = {
        findRevisionComparison: jest.fn(),
        findOneByIdFresh: jest.fn(),
    };

    async function setup(
        initial: Record<string, string> = {
            calendarId: NEW_ID,
            trip_direction: '0',
        },
        options: {
            data?: RevisionComparisonDto;
            failFetch?: boolean;
            platform?: 'browser' | 'server';
            beforeCreate?: (
                store: InstanceType<typeof AdminRevisionComparisonStore>,
            ) => void;
        } = {},
    ): Promise<HTMLElement> {
        jest.resetAllMocks();
        router.navigate.mockResolvedValue(true);
        calendarService.findManyRegular.mockReturnValue(
            options.failFetch
                ? throwError(() => new Error('offline'))
                : of(CALENDARS),
        );
        operationService.findManyByCalendarId.mockReturnValue(of([]));
        tripBlockService.findRevisionComparison.mockReturnValue(
            of(options.data ?? comparison()),
        );
        tripBlockService.findOneByIdFresh.mockImplementation(
            (tripBlockId: string) => of({ tripBlockId, trips: [] }),
        );
        params = new BehaviorSubject(convertToParamMap(initial));
        await TestBed.configureTestingModule({
            imports: [AdminRevisionComparisonComponent, NoopAnimationsModule],
            providers: [
                AdminRevisionComparisonService,
                {
                    provide: PLATFORM_ID,
                    useValue: options.platform ?? 'browser',
                },
                { provide: ActivatedRoute, useValue: { paramMap: params } },
                { provide: Router, useValue: router },
                { provide: NotificationService, useValue: notification },
                { provide: CalendarService, useValue: calendarService },
                { provide: OperationService, useValue: operationService },
                { provide: TripBlockService, useValue: tripBlockService },
                {
                    provide: RouteStationListState,
                    useValue: {
                        stations: () => [
                            { stationId: ST_EBINA, stationName: '海老名' },
                            { stationId: ST_YOKOHAMA, stationName: '横浜' },
                        ],
                    },
                },
            ],
        }).compileComponents();
        options.beforeCreate?.(TestBed.inject(AdminRevisionComparisonStore));
        fixture = TestBed.createComponent(AdminRevisionComparisonComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    const byId = (el: HTMLElement, id: string): HTMLElement =>
        el.querySelector(`[data-testid="${id}"]`) as HTMLElement;
    const rows = (el: HTMLElement): HTMLElement[] =>
        Array.from(el.querySelectorAll('[data-testid="comparison-row"]'));
    const rowKeys = (el: HTMLElement): (string | null)[] =>
        rows(el).map((r) => r.getAttribute('data-key'));
    const text = (el: HTMLElement): string =>
        (el.textContent ?? '').replace(/\s+/g, ' ').trim();

    function openSelect(el: HTMLElement, id: string): HTMLElement[] {
        byId(el, id).click();
        fixture.detectChanges();
        return Array.from(document.querySelectorAll('mat-option'));
    }

    afterEach(() => {
        fixture.destroy();
        document
            .querySelectorAll('.cdk-overlay-container')
            .forEach((e) => (e.innerHTML = ''));
    });

    describe('一覧', () => {
        it('最初は「残り」と「一部」の行だけが、始発の早い順に出る', async () => {
            const el = await setup();

            expect(rowKeys(el)).toEqual(['gR1', 'gR2', 'gP']);
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledWith({ calendarId: NEW_ID, tripDirection: 0 });
        });

        it('件数は絞り込みに関わらず「残り 2 ・ 一部 1 ・ 入力済み 3 ・ 対象外 1」', async () => {
            const el = await setup();

            expect(text(byId(el, 'comparison-counts'))).toBe(
                '残り 2 ・ 一部 1 ・ 入力済み 3 ・ 対象外 1',
            );
            TestBed.inject(AdminRevisionComparisonStore).setFilter({
                ...DEFAULT_REVISION_FILTER,
                statuses: ['dismissed'],
            });
            fixture.detectChanges();
            expect(rowKeys(el)).toEqual(['gD']);
            expect(text(byId(el, 'comparison-counts'))).toBe(
                '残り 2 ・ 一部 1 ・ 入力済み 3 ・ 対象外 1',
            );
        });

        it('始発の時ごとに見出しを置き、行の数には数えない', async () => {
            const el = await setup();

            const headings = Array.from(
                el.querySelectorAll('[data-testid="comparison-hour-heading"]'),
            ).map((h) => text(h as HTMLElement));
            expect(headings).toEqual(['6時台', '7時台']);
            expect(rows(el)).toHaveLength(3);
        });

        it('行に状態の札と、列車番号・種別・始発と終着を出す', async () => {
            const el = await setup();

            const [first, , partial] = rows(el);
            expect(text(first)).toContain('6001');
            expect(text(first)).toContain('各停');
            expect(text(first)).toContain('海老名 06:05');
            expect(text(first)).toContain('横浜 06:39');
            expect(
                text(first.querySelector('[data-testid="comparison-status"]')!),
            ).toBe('残り');
            expect(
                text(
                    partial.querySelector('[data-testid="comparison-status"]')!,
                ),
            ).toBe('一部');
        });

        it('グループの列車が 2 本以上なら、1 行の中に列車を縦に並べる', async () => {
            const el = await setup();

            const [single, multi] = rows(el);
            expect(
                single.querySelectorAll('[data-testid="comparison-trip"]'),
            ).toHaveLength(1);
            const trips = Array.from(
                multi.querySelectorAll('[data-testid="comparison-trip"]'),
            );
            expect(trips.map((t) => text(t as HTMLElement))).toEqual([
                expect.stringContaining('6002'),
                expect.stringContaining('6004'),
            ]);
            expect(text(trips[1] as HTMLElement)).toContain('快速');
        });

        it('「新しい列車」の行も同じ形で、列車 1 本が出る', async () => {
            const el = await setup(undefined, {
                beforeCreate: (store) =>
                    store.setFilter({
                        ...DEFAULT_REVISION_FILTER,
                        statuses: ['added'],
                    }),
            });

            expect(rowKeys(el)).toEqual(['added-t-A100']);
            const [row] = rows(el);
            expect(
                row.querySelectorAll('[data-testid="comparison-trip"]'),
            ).toHaveLength(1);
            expect(text(row)).toContain('A100');
            expect(
                text(row.querySelector('[data-testid="comparison-status"]')!),
            ).toBe('新しい列車');
            expect(
                row.querySelector('[data-testid="comparison-toggle"]'),
            ).not.toBeNull();
        });

        it('状態を「入力済み（違いあり）」に切り替えると、その行が出る', async () => {
            const el = await setup();
            const chips = Array.from(
                byId(el, 'comparison-status-chips').querySelectorAll(
                    'mat-chip-option',
                ),
            );
            expect(chips.map((c) => text(c as HTMLElement))).toEqual([
                '残り',
                '一部',
                '入力済み（違いなし）',
                '入力済み（違いあり）',
                '対象外',
                '新しい列車',
            ]);

            (chips[3].querySelector('button') as HTMLButtonElement).click();
            fixture.detectChanges();

            expect(rowKeys(el)).toEqual(['gR1', 'gR2', 'gP', 'gC']);
        });

        it('列車番号で絞る', async () => {
            const el = await setup();
            const input = byId(el, 'comparison-query') as HTMLInputElement;

            input.value = '6004';
            input.dispatchEvent(new Event('input'));
            fixture.detectChanges();

            expect(rowKeys(el)).toEqual(['gR2']);
        });

        it('時間帯の「何時台から」で絞る', async () => {
            const el = await setup();

            const options = openSelect(el, 'comparison-from-hour');
            expect(text(options[0])).toBe('指定なし');
            (options.find((o) => text(o) === '7時台') as HTMLElement).click();
            fixture.detectChanges();

            expect(rowKeys(el)).toEqual(['gP']);
        });

        it('「解除」で絞り込みを最初の状態に戻し、ダイヤと向きは動かさない', async () => {
            const el = await setup();
            const input = byId(el, 'comparison-query') as HTMLInputElement;
            input.value = '6004';
            input.dispatchEvent(new Event('input'));
            fixture.detectChanges();
            expect(rowKeys(el)).toEqual(['gR2']);
            router.navigate.mockClear();

            byId(el, 'control-band-clear').click();
            fixture.detectChanges();

            expect(rowKeys(el)).toEqual(['gR1', 'gR2', 'gP']);
            expect(
                TestBed.inject(AdminRevisionComparisonStore).filter(),
            ).toEqual(DEFAULT_REVISION_FILTER);
            expect(router.navigate).not.toHaveBeenCalled();
            expect(byId(el, 'control-band-clear')).toBeNull();
        });

        it('戻ってきたときは、ストアに残る絞り込みと開いた行をそのまま使う', async () => {
            const el = await setup(undefined, {
                beforeCreate: (store) => {
                    store.setFilter({
                        ...DEFAULT_REVISION_FILTER,
                        statuses: ['dismissed'],
                    });
                },
            });

            expect(rowKeys(el)).toEqual(['gD']);
            expect(
                TestBed.inject(AdminRevisionComparisonStore).filter().statuses,
            ).toEqual(['dismissed']);
        });

        it('同じ条件で戻ってきたときは、開いていた行を開いたままにする', async () => {
            const el = await setup(undefined, {
                beforeCreate: (store) => {
                    store.setCondition({
                        calendarId: NEW_ID,
                        tripDirection: 0,
                    });
                    store.setComparison(comparison());
                    store.startOpen('gR2', []);
                },
            });

            const toggle = rows(el)[1].querySelector(
                '[data-testid="comparison-toggle"]',
            );
            expect(toggle).toHaveAttribute('aria-expanded', 'true');
        });
    });

    describe('行を開く', () => {
        it('矢羽根を押すと開き、時刻を取りに行く。閉じた間は aria-controls を付けない', async () => {
            const el = await setup();
            const toggle = rows(el)[0].querySelector(
                '[data-testid="comparison-toggle"]',
            ) as HTMLButtonElement;
            expect(toggle).toHaveAttribute('aria-expanded', 'false');
            expect(toggle).not.toHaveAttribute('aria-controls');
            expect(toggle).toHaveAttribute('aria-label', '6001 の時刻');
            expect(
                el.querySelector('[data-testid="comparison-detail"]'),
            ).toBeNull();

            toggle.click();
            fixture.detectChanges();

            expect(toggle).toHaveAttribute('aria-expanded', 'true');
            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'gR1',
            );
            const detail = rows(el)[0].querySelector(
                '[data-testid="comparison-detail"]',
            ) as HTMLElement;
            expect(detail).not.toBeNull();
            expect(detail.id).not.toBe('');
            expect(toggle).toHaveAttribute('aria-controls', detail.id);
        });

        it('もう一度押すと閉じ、別の行を開くと前の行は閉じる', async () => {
            const el = await setup();
            const toggles = rows(el).map(
                (r) =>
                    r.querySelector(
                        '[data-testid="comparison-toggle"]',
                    ) as HTMLButtonElement,
            );

            toggles[0].click();
            fixture.detectChanges();
            toggles[1].click();
            fixture.detectChanges();

            expect(toggles[0]).toHaveAttribute('aria-expanded', 'false');
            expect(toggles[1]).toHaveAttribute('aria-expanded', 'true');
            expect(
                el.querySelectorAll('[data-testid="comparison-detail"]'),
            ).toHaveLength(1);

            toggles[1].click();
            fixture.detectChanges();

            expect(toggles[1]).toHaveAttribute('aria-expanded', 'false');
            expect(
                el.querySelector('[data-testid="comparison-detail"]'),
            ).toBeNull();
            expect(
                TestBed.inject(AdminRevisionComparisonStore).openKey(),
            ).toBeNull();
        });

        it('「新しい列車」の行を開いても、その列車のグループの時刻を取る', async () => {
            const el = await setup(undefined, {
                beforeCreate: (store) =>
                    store.setFilter({
                        ...DEFAULT_REVISION_FILTER,
                        statuses: ['added'],
                    }),
            });

            byId(el, 'comparison-toggle').click();
            fixture.detectChanges();

            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                'cur-added',
            );
            expect(byId(el, 'comparison-toggle')).toHaveAttribute(
                'aria-expanded',
                'true',
            );
        });
    });

    describe('条件', () => {
        it('向きを変えると trip_direction が変わり、ダイヤは残る', async () => {
            const el = await setup();

            const buttons = Array.from(
                byId(el, 'comparison-direction').querySelectorAll(
                    'mat-button-toggle button',
                ),
            ) as HTMLButtonElement[];
            expect(buttons.map((b) => text(b))).toEqual(['上り', '下り']);
            buttons[1].click();
            fixture.detectChanges();

            expect(router.navigate).toHaveBeenCalledWith(
                [
                    '/admin/regular-timetable',
                    NEW_ID,
                    'comparison',
                    { trip_direction: 1 },
                ],
                { replaceUrl: false },
            );
        });

        it('ダイヤを変えると :calendarId が変わり、向きは残る', async () => {
            const el = await setup({
                calendarId: NEW_ID,
                trip_direction: '1',
            });

            const options = openSelect(el, 'comparison-calendar');
            expect(options.map((o) => text(o))).toEqual([
                '2027/3/13改正 平日ダイヤ',
                '2027/3/13改正 土休日ダイヤ',
                '2026/3/14改正 平日ダイヤ',
            ]);
            options[1].click();
            fixture.detectChanges();

            expect(router.navigate).toHaveBeenCalledWith(
                [
                    '/admin/regular-timetable',
                    HOLIDAY_ID,
                    'comparison',
                    { trip_direction: 1 },
                ],
                { replaceUrl: false },
            );
        });

        it('向きが無い URL は上りとして取る', async () => {
            await setup({ calendarId: NEW_ID });

            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledWith({ calendarId: NEW_ID, tripDirection: 0 });
            expect(router.navigate).not.toHaveBeenCalled();
        });

        it('要約の行にダイヤ・向き・状態を出す', async () => {
            const el = await setup({
                calendarId: NEW_ID,
                trip_direction: '1',
            });

            const summaryText = text(byId(el, 'control-band-summary'));
            expect(summaryText).toContain('2027/3/13改正 平日ダイヤ');
            expect(summaryText).toContain('下り');
            expect(summaryText).toContain('状態：残り・一部');
        });

        it('ダイヤか向きを変えて URL が変わると、取り直す', async () => {
            await setup();
            tripBlockService.findRevisionComparison.mockClear();

            params.next(
                convertToParamMap({ calendarId: NEW_ID, trip_direction: '1' }),
            );
            fixture.detectChanges();

            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledWith({ calendarId: NEW_ID, tripDirection: 1 });
        });
    });

    describe('前のダイヤが無いとき', () => {
        it('その旨だけを出し、一覧と件数は出さない', async () => {
            const el = await setup(undefined, {
                data: {
                    calendarId: NEW_ID,
                    previousCalendar: null,
                    groups: [],
                    addedTrips: [],
                },
            });

            expect(text(byId(el, 'comparison-no-previous'))).toBe(
                'このダイヤの前に、同じ形の定期ダイヤはありません。',
            );
            expect(rows(el)).toHaveLength(0);
            expect(byId(el, 'comparison-counts')).toBeNull();
        });
    });

    describe('見つからないとき', () => {
        it.each([
            ['trip_direction=9', { calendarId: NEW_ID, trip_direction: '9' }],
            ['uuid でない id', { calendarId: 'abc', trip_direction: '0' }],
        ])('%s は「見つかりません」', async (_, initial) => {
            const el = await setup(initial);

            expect(text(el)).toContain('見つかりません');
            expect(rows(el)).toHaveLength(0);
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
        });

        it('定期ダイヤの一覧に無い id も「見つかりません」', async () => {
            const el = await setup({
                calendarId: '99999999-9999-4999-8999-999999999999',
                trip_direction: '0',
            });

            expect(text(el)).toContain('見つかりません');
            expect(
                tripBlockService.findRevisionComparison,
            ).not.toHaveBeenCalled();
        });
    });

    describe('取得に失敗したとき', () => {
        it('「再読み込み」を出し、押すと取り直す。ダイヤの欄は空でも壊れない', async () => {
            const el = await setup(undefined, { failFetch: true });

            expect(text(el)).toContain('再読み込み');
            expect(notification.open).toHaveBeenCalledWith(
                'データの取得に失敗しました',
                'OK',
            );
            expect(rows(el)).toHaveLength(0);
            expect(byId(el, 'comparison-calendar')).not.toBeNull();
            expect(openSelect(el, 'comparison-calendar')).toHaveLength(0);

            calendarService.findManyRegular.mockReturnValue(of(CALENDARS));
            const retry = Array.from(el.querySelectorAll('button')).find((b) =>
                text(b).includes('再読み込み'),
            ) as HTMLButtonElement;
            retry.click();
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(rowKeys(el)).toEqual(['gR1', 'gR2', 'gP']);
            expect(text(el)).not.toContain('再読み込み');
        });
    });

    describe('一覧が空のとき', () => {
        it('絞り込みで 0 件のときは、条件を解除できる文を出す', async () => {
            const el = await setup();
            const input = byId(el, 'comparison-query') as HTMLInputElement;

            input.value = 'zzz';
            input.dispatchEvent(new Event('input'));
            fixture.detectChanges();

            const empty = byId(el, 'comparison-empty');
            expect(text(empty)).toContain('条件に合うグループはありません');
            expect(text(empty)).toContain('条件を解除');
        });

        it('全部入力済みのときは、残りが無いと伝える', async () => {
            const el = await setup(undefined, {
                data: {
                    calendarId: NEW_ID,
                    previousCalendar: {
                        calendarId: OLD_ID,
                        startDate: '2026-03-14',
                    },
                    groups: [entered('gS1', 'same', '8001', '08:00:00')],
                    addedTrips: [],
                },
            });

            const empty = byId(el, 'comparison-empty');
            expect(text(empty)).toContain('残りのグループはありません');
            expect(text(empty)).toContain('すべて入力済みか、対象外です。');
            expect(text(empty)).not.toContain('条件に合うグループ');
        });

        it('照合する列車がまったく無いときは、そう伝える', async () => {
            const el = await setup(undefined, {
                data: {
                    calendarId: NEW_ID,
                    previousCalendar: {
                        calendarId: OLD_ID,
                        startDate: '2026-03-14',
                    },
                    groups: [],
                    addedTrips: [],
                },
            });

            const empty = byId(el, 'comparison-empty');
            expect(text(empty)).toContain(
                'このダイヤと方向に、照合するグループはありません',
            );
        });
    });

    describe('条件の変わり方', () => {
        it('ダイヤを続けて 2 回変え、最初の応答があとに届いても、2 つ目のダイヤの行が残る', async () => {
            const el = await setup();
            const first = new Subject<RevisionComparisonDto>();
            const second: RevisionComparisonDto = {
                calendarId: OLD_ID,
                previousCalendar: {
                    calendarId: HOLIDAY_ID,
                    startDate: '2025-03-15',
                },
                groups: [
                    group('gX', 'remaining', [
                        pair(summary('B100', 'gX', '05:00:00')),
                    ]),
                ],
                addedTrips: [],
            };
            tripBlockService.findRevisionComparison
                .mockReturnValueOnce(first)
                .mockReturnValueOnce(of(second));

            params.next(
                convertToParamMap({
                    calendarId: HOLIDAY_ID,
                    trip_direction: '0',
                }),
            );
            params.next(
                convertToParamMap({ calendarId: OLD_ID, trip_direction: '0' }),
            );
            fixture.detectChanges();
            first.next(comparison());
            first.complete();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(rowKeys(el)).toEqual(['gX']);
            expect(text(el)).not.toContain('6001');
        });

        it('開けるダイヤのあとに uuid でない id が来たら、一覧は消えて「見つかりません」を出す', async () => {
            const el = await setup();
            expect(rows(el)).toHaveLength(3);

            params.next(
                convertToParamMap({ calendarId: 'abc', trip_direction: '0' }),
            );
            fixture.detectChanges();

            expect(rows(el)).toHaveLength(0);
            expect(byId(el, 'comparison-counts')).toBeNull();
            expect(text(el)).toContain('見つかりません');
        });
    });

    it('帯を開くと列車番号の欄にフォーカスが移る', async () => {
        const el = await setup();
        const input = byId(el, 'comparison-query') as HTMLInputElement;
        expect(input).not.toHaveFocus();

        byId(el, 'control-band-toggle').click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(input).toHaveFocus();
    });

    it('サーバーでは取得しない', async () => {
        await setup(undefined, { platform: 'server' });

        expect(calendarService.findManyRegular).not.toHaveBeenCalled();
        expect(tripBlockService.findRevisionComparison).not.toHaveBeenCalled();
    });
});
