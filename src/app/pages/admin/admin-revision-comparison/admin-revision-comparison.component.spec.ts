import { PLATFORM_ID } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import { BehaviorSubject, Subject, of, throwError } from 'rxjs';
import { FetchError } from 'src/app/core/classes/custom-error';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import {
    RevisionComparisonDto,
    RevisionGroupDto,
    RevisionGroupStatus,
    RevisionTripPair,
} from 'src/app/libs/trip-block/usecase/dtos/revision-comparison.dto';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockWithTripsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import { AdminRevisionComparisonComponent } from './admin-revision-comparison.component';
import { AdminRevisionComparisonService } from './services/admin-revision-comparison.service';
import { AdminRevisionComparisonStore } from './stores/admin-revision-comparison.store';
import { DEFAULT_REVISION_FILTER } from './utils/revision-rows.util';

const NEW_ID = '11111111-1111-4111-8111-111111111111';
const OLD_ID = '22222222-2222-4222-8222-222222222222';
const HOLIDAY_ID = '33333333-3333-4333-8333-333333333333';
const ST_EBINA = '44444444-4444-4444-8444-444444444444';
const ST_YOKOHAMA = '55555555-5555-4555-8555-555555555555';
const ST_FUTAMATA = '66666666-6666-4666-8666-666666666666';
const OP_NEW = '77777777-7777-4777-8777-777777777777';
const OP_OLD = '88888888-8888-4888-8888-888888888888';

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

/** 未入力 2・一部未入力 1・入力済み 3・入力しない 1。「新しい列車」が 1 本 */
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

/** 全駅の時刻つきの列車。海老名 発 → 二俣川 通過 → 横浜 着 */
function tripWithTimes(s: TripSummaryDto): TripWithTimesDto {
    const time = (
        stopSequence: number,
        stationId: string,
        arrivalTime: string | null,
        departureTime: string | null,
    ) => ({
        timeId: `${s.tripId}-${stopSequence}`,
        tripId: s.tripId,
        stationId,
        stopSequence,
        pickupType: 0,
        dropoffType: 0,
        arrivalDays: arrivalTime === null ? null : 1,
        arrivalTime,
        departureDays: departureTime === null ? null : 1,
        departureTime,
    });
    return {
        tripId: s.tripId,
        serviceId: 'sv',
        tripNumber: s.tripNumber,
        tripClassId: s.tripClassId,
        tripName: null,
        tripDirection: s.tripDirection,
        tripBlockId: s.tripBlockId,
        depotIn: false,
        depotOut: false,
        calendarId: s.calendarId,
        createdAt: '',
        updatedAt: '',
        times: [
            time(1, ST_EBINA, null, s.firstTime),
            time(2, ST_FUTAMATA, null, null),
            time(3, ST_YOKOHAMA, s.lastTime, null),
        ],
    };
}

/** API の GET /trip-blocks/:id の代わり。照合に出てくる列車を tripBlockId でまとめる */
function blockOf(
    data: RevisionComparisonDto,
    tripBlockId: string,
): TripBlockWithTripsDto {
    const all = [
        ...data.groups.flatMap((g) =>
            g.trips.flatMap((p) =>
                p.current ? [p.previous, p.current] : [p.previous],
            ),
        ),
        ...data.addedTrips,
    ];
    const trips = new Map<string, TripWithTimesDto>();
    for (const s of all) {
        if (s.tripBlockId === tripBlockId)
            trips.set(s.tripId, tripWithTimes(s));
    }
    return { tripBlockId, trips: [...trips.values()] };
}

function operationOf(
    operationId: string,
    calendarId: string,
    operationNumber: string,
): OperationDetailsDto {
    return {
        operationId,
        calendarId,
        operationNumber,
        createdAt: '',
        updatedAt: '',
    };
}

describe('AdminRevisionComparisonComponent', () => {
    let fixture: ComponentFixture<AdminRevisionComparisonComponent>;
    let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;
    const router = { navigate: jest.fn() };
    const notification = { open: jest.fn() };
    const calendarService = {
        findManyRegular: jest.fn(),
        updateDismissedTrips: jest.fn(),
    };
    const scrollIntoView = jest.fn();
    const operationService = {
        findManyByCalendarId: jest.fn(),
        findManyByCalendarIdFresh: jest.fn(),
    };
    const tripBlockService = {
        findRevisionComparison: jest.fn(),
        findOneByIdFresh: jest.fn(),
        copyToRevision: jest.fn(),
    };

    async function setup(
        initial: Record<string, string> = {
            calendarId: NEW_ID,
            trip_direction: '0',
        },
        options: {
            data?: RevisionComparisonDto;
            failFetch?: boolean;
            /** 新しいダイヤと前のダイヤの運用 */
            operations?: {
                current: OperationDetailsDto[];
                previous: OperationDetailsDto[];
            };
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
        operationService.findManyByCalendarId.mockImplementation(
            (params: { calendarId: string }) =>
                of(
                    (params.calendarId === NEW_ID
                        ? options.operations?.current
                        : options.operations?.previous) ?? [],
                ),
        );
        operationService.findManyByCalendarIdFresh.mockImplementation(
            (calendarId: string) =>
                of(
                    (calendarId === NEW_ID
                        ? options.operations?.current
                        : options.operations?.previous) ?? [],
                ),
        );
        calendarService.updateDismissedTrips.mockReturnValue(of(undefined));
        tripBlockService.copyToRevision.mockReturnValue(of(undefined));
        Element.prototype.scrollIntoView = scrollIntoView;
        tripBlockService.findRevisionComparison.mockReturnValue(
            of(options.data ?? comparison()),
        );
        tripBlockService.findOneByIdFresh.mockImplementation(
            (tripBlockId: string) =>
                of(blockOf(options.data ?? comparison(), tripBlockId)),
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
                            { stationId: ST_FUTAMATA, stationName: '二俣川' },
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
        it('最初は「未入力」と「一部未入力」の行だけが、始発の早い順に出る', async () => {
            const el = await setup();

            expect(rowKeys(el)).toEqual(['gR1', 'gR2', 'gP']);
            expect(
                tripBlockService.findRevisionComparison,
            ).toHaveBeenCalledWith({ calendarId: NEW_ID, tripDirection: 0 });
        });

        it('一覧の上に、どのダイヤの列車を並べ、何ができるかを出す', async () => {
            const el = await setup();

            expect(text(byId(el, 'comparison-intro'))).toBe(
                '2026/3/14改正 平日ダイヤの列車を、2027/3/13改正 平日ダイヤに入力済みかどうかで分けた一覧です。変わっていない列車は行を開いて時刻を確かめると、そのまま入力できます。',
            );
        });

        it('件数は絞り込みに関わらず「未入力 2 ・ 一部未入力 1 ・ 入力済み 3 ・ 入力しない 1」', async () => {
            const el = await setup();

            expect(text(byId(el, 'comparison-counts'))).toBe(
                '未入力 2 ・ 一部未入力 1 ・ 入力済み 3 ・ 入力しない 1',
            );
            TestBed.inject(AdminRevisionComparisonStore).setFilter({
                ...DEFAULT_REVISION_FILTER,
                statuses: ['dismissed'],
            });
            fixture.detectChanges();
            expect(rowKeys(el)).toEqual(['gD']);
            expect(text(byId(el, 'comparison-counts'))).toBe(
                '未入力 2 ・ 一部未入力 1 ・ 入力済み 3 ・ 入力しない 1',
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
            ).toBe('未入力');
            expect(
                text(
                    partial.querySelector('[data-testid="comparison-status"]')!,
                ),
            ).toBe('一部未入力');
        });

        it('状態の札は、「（」の前でだけ折り返す（入力済み ／ （違いあり））', async () => {
            const el = await setup(undefined, {
                beforeCreate: (store) =>
                    store.setFilter({
                        ...DEFAULT_REVISION_FILTER,
                        statuses: ['changed', 'remaining'],
                    }),
            });

            const labels = rows(el).map(
                (r) =>
                    r.querySelector(
                        '[data-testid="comparison-status"]',
                    ) as HTMLElement,
            );
            const changed = labels.find((l) => text(l).startsWith('入力済み'))!;
            expect(text(changed)).toBe('入力済み（違いあり）');
            const parts = Array.from(changed.children) as HTMLElement[];
            expect(parts.map(text)).toEqual(['入力済み', '（違いあり）']);
            for (const part of parts) {
                expect(part).toHaveClass('tw-whitespace-nowrap');
            }
            const remaining = labels.find((l) => text(l) === '未入力')!;
            expect(Array.from(remaining.children).map(text)).toEqual([
                '未入力',
            ]);
        });

        it('件数の行は、「入力しない 1」のような組を割らない', async () => {
            const el = await setup();

            const pairs = Array.from(
                byId(el, 'comparison-counts').children,
            ) as HTMLElement[];
            expect(pairs.map(text)).toEqual([
                '未入力 2 ・',
                '一部未入力 1 ・',
                '入力済み 3 ・',
                '入力しない 1',
            ]);
            for (const part of pairs) {
                expect(part).toHaveClass('tw-whitespace-nowrap');
            }
        });

        it('状態の札と矢羽根は、最初の列車の行の中心に置く（広い幅は 24px の行に合わせて横並び）', async () => {
            const el = await setup();

            for (const row of rows(el)) {
                const trips = row.querySelector(
                    '[data-testid="comparison-trip"]',
                )!.parentElement as HTMLElement;
                // 最初の列車の行は 24px。中身を縦に寄せたり、最低の高さを足したりしない
                expect(trips).not.toHaveClass('md:tw-justify-center');
                expect(trips.className).not.toContain('md:tw-min-h-');
                const side = row.querySelector(
                    '[data-testid="comparison-status"]',
                )!.parentElement!.parentElement as HTMLElement;
                expect(side).toHaveClass('md:tw-h-6');
                expect(side).toHaveClass('md:tw-items-center');
                // 札は 24px の枠の中で縦中央（20px の札を 2px 下げて 24px の行に合わせる）
                const frame = row.querySelector(
                    '[data-testid="comparison-status"]',
                )!.parentElement as HTMLElement;
                expect(frame).toHaveClass('tw-h-6');
                expect(frame).toHaveClass('tw-items-center');
            }
        });

        it('行は、固定の帯（下端 104px）の下に頭が出る分の余白（112px）を持つ', async () => {
            const el = await setup();

            for (const row of rows(el)) {
                expect(row).toHaveClass('tw-scroll-mt-28');
                expect(row).not.toHaveClass('tw-scroll-mt-20');
            }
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
                '未入力',
                '一部未入力',
                '入力済み（違いなし）',
                '入力済み（違いあり）',
                '入力しない',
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

    describe('行を開いて入力する', () => {
        const toggleOf = (el: HTMLElement, key: string): HTMLButtonElement =>
            el.querySelector(
                `[data-testid="comparison-row"][data-key="${key}"] [data-testid="comparison-toggle"]`,
            ) as HTMLButtonElement;
        const rowEl = (el: HTMLElement, key: string): HTMLElement =>
            el.querySelector(
                `[data-testid="comparison-row"][data-key="${key}"]`,
            ) as HTMLElement;
        const inRow = (el: HTMLElement, key: string, id: string): HTMLElement =>
            rowEl(el, key).querySelector(
                `[data-testid="${id}"]`,
            ) as HTMLElement;
        async function open(el: HTMLElement, key: string): Promise<void> {
            toggleOf(el, key).click();
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
        }
        /** 書き込みの応答のあとの描き直しと、afterNextRender の中のフォーカスまで進める */
        async function settle(): Promise<void> {
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
            await fixture.whenStable();
        }
        const http = (status: number, error: unknown = null) =>
            new FetchError(status, 'x', {}, null, error);

        beforeEach(() => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
        });

        it('閉じた行に「この時刻のまま入力」は無い', async () => {
            const el = await setup();

            expect(byId(el, 'comparison-same')).toBeNull();
            expect(byId(el, 'comparison-dismiss')).toBeNull();
        });

        it('開いた行に、全駅の時刻と運用の欄と「この時刻のまま入力」が出る', async () => {
            const el = await setup(undefined, {
                operations: {
                    current: [operationOf(OP_NEW, NEW_ID, '11K')],
                    previous: [operationOf(OP_OLD, OLD_ID, '11K')],
                },
            });

            await open(el, 'gR1');

            const detail = inRow(el, 'gR1', 'comparison-detail');
            expect(
                detail.querySelectorAll('[data-testid="comparison-time"]'),
            ).toHaveLength(3);
            expect(inRow(el, 'gR1', 'comparison-same')).not.toBeNull();
            expect(inRow(el, 'gR1', 'comparison-operation')).not.toBeNull();
            expect(inRow(el, 'gR1', 'comparison-same')).toBeEnabled();
        });

        it('始発駅と時刻が同じ「新しい列車」があれば、開いた行に注意を出す', async () => {
            const data = comparison();
            data.addedTrips.push(summary('6001K', 'cur-dup', '06:05:00'));
            const el = await setup(undefined, { data });

            await open(el, 'gR1');

            expect(text(inRow(el, 'gR1', 'comparison-caution'))).toContain(
                '6001 と始発駅・時刻が同じ 6001K',
            );
        });

        it('時刻を取れなかったら「再読み込み」だけが出て、押すと取り直す', async () => {
            const el = await setup();
            tripBlockService.findOneByIdFresh.mockReturnValueOnce(
                throwError(() => new Error('offline')),
            );

            await open(el, 'gR1');

            expect(inRow(el, 'gR1', 'comparison-same')).toBeNull();
            expect(inRow(el, 'gR1', 'comparison-reload')).not.toBeNull();
            inRow(el, 'gR1', 'comparison-reload').click();
            fixture.detectChanges();

            expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledTimes(2);
            expect(inRow(el, 'gR1', 'comparison-same')).not.toBeNull();
            expect(inRow(el, 'gR1', 'comparison-reload')).toBeNull();
        });

        it('「この時刻のまま入力」を押すと確認の窓なしで送り、選んだ運用を渡す', async () => {
            const el = await setup(undefined, {
                operations: {
                    current: [operationOf(OP_NEW, NEW_ID, '11K')],
                    previous: [],
                },
            });
            await open(el, 'gR2');
            // 1 本目（6002）の運用の欄で 11K を選ぶ。2 本目は選ばない
            (
                rowEl(el, 'gR2').querySelector(
                    '[data-testid="comparison-operation"]',
                ) as HTMLElement
            ).click();
            fixture.detectChanges();
            (
                Array.from(document.querySelectorAll('mat-option')).find(
                    (o) => text(o as HTMLElement) === '11K',
                ) as HTMLElement
            ).click();
            fixture.detectChanges();

            inRow(el, 'gR2', 'comparison-same').click();
            await settle();

            expect(tripBlockService.copyToRevision).toHaveBeenCalledWith(
                'gR2',
                {
                    calendarId: NEW_ID,
                    trips: [
                        { tripId: 't-6002', operationId: OP_NEW },
                        { tripId: 't-6004', operationId: null },
                    ],
                },
            );
            expect(document.querySelector('mat-dialog-container')).toBeNull();
        });

        it('「この時刻のまま入力」のあと、次の「未入力」が開き、その行の comparison-toggle にフォーカスが移る', async () => {
            const el = await setup();
            await open(el, 'gR1');

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            const store = TestBed.inject(AdminRevisionComparisonStore);
            expect(store.openKey()).toBe('gR2');
            expect(toggleOf(el, 'gR2')).toHaveAttribute(
                'aria-expanded',
                'true',
            );
            expect(toggleOf(el, 'gR2')).toHaveFocus();
        });

        it('次の「未入力」が無ければ、件数の行にフォーカスを置く', async () => {
            const el = await setup();
            await open(el, 'gR2');

            inRow(el, 'gR2', 'comparison-same').click();
            await settle();

            const store = TestBed.inject(AdminRevisionComparisonStore);
            expect(store.openKey()).toBeNull();
            const counts = byId(el, 'comparison-counts');
            expect(counts).toHaveAttribute('tabindex', '-1');
            expect(counts).toHaveFocus();
        });

        it('保存中は二重に押せない', async () => {
            const el = await setup();
            const pending = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(pending);
            await open(el, 'gR1');

            const same = inRow(el, 'gR1', 'comparison-same');
            same.click();
            fixture.detectChanges();
            expect(same).toBeDisabled();
            expect(inRow(el, 'gR1', 'comparison-dismiss')).toBeDisabled();
            same.click();

            expect(tripBlockService.copyToRevision).toHaveBeenCalledTimes(1);
            pending.next();
            pending.complete();
            await settle();
        });

        it('409 なら「ほかの人が入力しました」と通知し、一覧を取り直す。行は開いたまま', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => http(409)),
            );
            const before =
                tripBlockService.findRevisionComparison.mock.calls.length;

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).toHaveBeenCalledWith(
                'ほかの人が入力しました',
                'OK',
            );
            expect(
                tripBlockService.findRevisionComparison.mock.calls.length,
            ).toBe(before + 1);
            expect(TestBed.inject(AdminRevisionComparisonStore).openKey()).toBe(
                'gR1',
            );
            expect(toggleOf(el, 'gR1')).toHaveAttribute(
                'aria-expanded',
                'true',
            );
        });

        it('403 は権限の文を、422 は API の文を出し、行は開いたまま', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.copyToRevision.mockReturnValueOnce(
                throwError(() => http(403)),
            );

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).toHaveBeenLastCalledWith(
                '列車を入力する権限がありません',
                'OK',
            );
            tripBlockService.copyToRevision.mockReturnValueOnce(
                throwError(() =>
                    http(422, { message: '運用が見つかりません' }),
                ),
            );

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).toHaveBeenLastCalledWith(
                '運用が見つかりません',
                'OK',
            );
            expect(TestBed.inject(AdminRevisionComparisonStore).openKey()).toBe(
                'gR1',
            );
            expect(inRow(el, 'gR1', 'comparison-same')).toBeEnabled();
        });

        it('書き込みは成功して取り直しが失敗したら、更新に失敗したと通知し、ボタンを押せなくする', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                throwError(() => new Error('offline')),
            );

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).toHaveBeenCalledWith(
                '一覧の更新に失敗しました。再読み込みしてください',
                'OK',
            );
            expect(TestBed.inject(AdminRevisionComparisonStore).stale()).toBe(
                true,
            );
            // 次の行が開いていて、その「この時刻のまま入力」も押せない
            expect(inRow(el, 'gR2', 'comparison-same')).toBeDisabled();
        });

        it('一覧が古い間は「一覧の更新に失敗しました。」と「再読み込み」を件数の近くに出し、押すと取り直して消える', async () => {
            const el = await setup();
            await open(el, 'gR1');
            expect(byId(el, 'comparison-stale')).toBeNull();
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                throwError(() => new Error('offline')),
            );
            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            const line = byId(el, 'comparison-stale');
            expect(line).not.toBeNull();
            expect(text(line)).toContain('一覧の更新に失敗しました。');
            expect(inRow(el, 'gR2', 'comparison-same')).toBeDisabled();
            const reload = byId(el, 'comparison-stale-reload');
            expect(text(reload)).toBe('再読み込み');
            const fetches = calendarService.findManyRegular.mock.calls.length;

            reload.click();
            await settle();

            expect(calendarService.findManyRegular.mock.calls.length).toBe(
                fetches + 1,
            );
            expect(byId(el, 'comparison-stale')).toBeNull();
            expect(inRow(el, 'gR2', 'comparison-same')).toBeEnabled();
        });

        it('409 で取り直しも失敗したときは、通知は「ほかの人が入力しました」だけにする', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => http(409)),
            );
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                throwError(() => new Error('offline')),
            );

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).toHaveBeenCalledTimes(1);
            expect(notification.open).toHaveBeenCalledWith(
                'ほかの人が入力しました',
                'OK',
            );
            expect(byId(el, 'comparison-stale')).not.toBeNull();
        });

        it('書き込みの応答を待つ間にダイヤや向きが変わったら、新しい一覧へフォーカスを移さない', async () => {
            const el = await setup();
            const pending = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(pending);
            await open(el, 'gR1');
            inRow(el, 'gR1', 'comparison-same').click();
            fixture.detectChanges();

            params.next(
                convertToParamMap({ calendarId: NEW_ID, trip_direction: '1' }),
            );
            await settle();
            pending.next();
            pending.complete();
            await settle();

            expect(byId(el, 'comparison-counts')).not.toHaveFocus();
        });

        it('書き込みの応答を待つ間に利用者が開いている行を閉じたら、フォーカスは利用者が置いたままにする', async () => {
            const el = await setup();
            const pending = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(pending);
            await open(el, 'gR1');
            inRow(el, 'gR1', 'comparison-same').click();
            fixture.detectChanges();

            toggleOf(el, 'gR1').focus();
            toggleOf(el, 'gR1').click();
            await settle();
            pending.next();
            pending.complete();
            await settle();

            expect(toggleOf(el, 'gR1')).toHaveFocus();
            expect(byId(el, 'comparison-counts')).not.toHaveFocus();
        });

        it('書き込みの応答を待つ間に利用者が別の行を開いたら、その行の矢羽根にフォーカスがある', async () => {
            const el = await setup();
            const pending = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(pending);
            await open(el, 'gR1');
            inRow(el, 'gR1', 'comparison-same').click();
            fixture.detectChanges();

            toggleOf(el, 'gP').focus();
            toggleOf(el, 'gP').click();
            await settle();
            pending.next();
            pending.complete();
            await settle();

            expect(TestBed.inject(AdminRevisionComparisonStore).openKey()).toBe(
                'gP',
            );
            expect(toggleOf(el, 'gP')).toHaveFocus();
        });

        it('取り直しが成功したときは、更新に失敗した通知を出さない', async () => {
            const el = await setup();
            await open(el, 'gR1');

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).not.toHaveBeenCalled();
        });

        /** 取り直しで、gR1 が入力済みに変わった一覧 */
        function enteredGR1(): RevisionComparisonDto {
            const data = comparison();
            data.groups = data.groups.map((g) =>
                g.tripBlockId === 'gR1'
                    ? entered('gR1', 'same', '6001', '06:05:00')
                    : g,
            );
            return data;
        }
        const COPY_COMMANDS = [
            '/admin/timetable',
            'copy',
            { calendar_id: NEW_ID, trip_block_id: 'gR1' },
        ];

        it('「直して入力」は、照合を取り直し、まだ「未入力」ならコピー画面へ進む', async () => {
            const el = await setup();
            await open(el, 'gR1');
            const before =
                tripBlockService.findRevisionComparison.mock.calls.length;

            inRow(el, 'gR1', 'comparison-copy').click();
            await settle();

            expect(
                tripBlockService.findRevisionComparison.mock.calls.length,
            ).toBe(before + 1);
            expect(router.navigate).toHaveBeenCalledWith(COPY_COMMANDS);
        });

        it('「直して入力」: ほかの人が先に入れていたら、進まず「ほかの人が入力しました」と出し、取り直した一覧にする', async () => {
            const el = await setup();
            await open(el, 'gR1');
            inRow(el, 'gR1', 'comparison-copy').focus();
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                of(enteredGR1()),
            );

            inRow(el, 'gR1', 'comparison-copy').click();
            await settle();

            expect(router.navigate).not.toHaveBeenCalled();
            expect(notification.open).toHaveBeenCalledWith(
                'ほかの人が入力しました',
                'OK',
            );
            expect(
                TestBed.inject(AdminRevisionComparisonStore)
                    .rows()
                    .find((r) => r.key === 'gR1')?.status,
            ).toBe('same');
            // 押したボタンが消えても、フォーカスは文書の先頭に落ちない
            expect(document.body).not.toHaveFocus();
        });

        it.each([
            ['まだ「未入力」でも', comparison],
            ['ほかの人が先に入れていても', enteredGR1],
        ])(
            '「直して入力」: 取り直す間にページを離れたら、%s、移動も通知もせず、書き込みの止めも解く',
            async (_, answer) => {
                const el = await setup();
                await open(el, 'gR1');
                const pending = new Subject<RevisionComparisonDto>();
                tripBlockService.findRevisionComparison.mockReturnValueOnce(
                    pending,
                );
                inRow(el, 'gR1', 'comparison-copy').click();
                fixture.detectChanges();
                const store = TestBed.inject(AdminRevisionComparisonStore);
                expect(store.saving()).toBe(true);

                fixture.destroy();
                pending.next(answer());
                pending.complete();

                expect(router.navigate).not.toHaveBeenCalled();
                expect(notification.open).not.toHaveBeenCalled();
                expect(store.saving()).toBe(false);
            },
        );

        it('書き込みを待つ間にページを離れても、409 の通知は出る', async () => {
            const el = await setup();
            await open(el, 'gR1');
            const pending = new Subject<void>();
            tripBlockService.copyToRevision.mockReturnValue(pending);
            inRow(el, 'gR1', 'comparison-same').click();
            fixture.detectChanges();

            fixture.destroy();
            pending.error(http(409));

            expect(notification.open).toHaveBeenCalledWith(
                'ほかの人が入力しました',
                'OK',
            );
        });

        it('「直して入力」: 取り直せなかったら進まず、「再読み込み」の行を出す', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                throwError(() => new Error('offline')),
            );

            inRow(el, 'gR1', 'comparison-copy').click();
            await settle();

            expect(router.navigate).not.toHaveBeenCalled();
            expect(byId(el, 'comparison-stale')).not.toBeNull();
            expect(notification.open).toHaveBeenCalledWith(
                '一覧の更新に失敗しました。再読み込みしてください',
                'OK',
            );
        });

        it('「直して入力」: 取り直す間にもう一度押しても、取り直しは 1 回で、押せない', async () => {
            const el = await setup();
            await open(el, 'gR1');
            const pending = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                pending,
            );
            const before =
                tripBlockService.findRevisionComparison.mock.calls.length;

            inRow(el, 'gR1', 'comparison-copy').click();
            fixture.detectChanges();
            expect(inRow(el, 'gR1', 'comparison-copy')).toBeDisabled();
            inRow(el, 'gR1', 'comparison-copy').click();

            expect(
                tripBlockService.findRevisionComparison.mock.calls.length,
            ).toBe(before + 1);
            pending.next(comparison());
            pending.complete();
            await settle();
            expect(router.navigate).toHaveBeenCalledTimes(1);
        });

        it('「直して入力」: 取り直す間にダイヤか向きが変わったら、進まない', async () => {
            const el = await setup();
            await open(el, 'gR1');
            const pending = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                pending,
            );
            inRow(el, 'gR1', 'comparison-copy').click();
            fixture.detectChanges();

            params.next(
                convertToParamMap({ calendarId: NEW_ID, trip_direction: '1' }),
            );
            await settle();
            pending.next(comparison());
            pending.complete();
            await settle();

            expect(router.navigate).not.toHaveBeenCalledWith(COPY_COMMANDS);
        });

        it('「直して入力」: 取り直す間に別の行を開いたら、進まない', async () => {
            const el = await setup();
            await open(el, 'gR1');
            const pending = new Subject<RevisionComparisonDto>();
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                pending,
            );
            inRow(el, 'gR1', 'comparison-copy').click();
            fixture.detectChanges();

            await open(el, 'gP');
            pending.next(comparison());
            pending.complete();
            await settle();

            expect(router.navigate).not.toHaveBeenCalled();
            expect(TestBed.inject(AdminRevisionComparisonStore).openKey()).toBe(
                'gP',
            );
        });

        it('「列車を追加」: 足りない列車が同じなら追加画面へ、ほかの人が入れていたら進まない', async () => {
            const el = await setup();
            await open(el, 'gP');

            inRow(el, 'gP', 'comparison-add').click();
            await settle();
            expect(router.navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: NEW_ID, trip_direction: 0 },
            ]);

            router.navigate.mockClear();
            const data = comparison();
            data.groups = data.groups.map((g) =>
                g.tripBlockId === 'gP'
                    ? entered('gP', 'same', '7001', '07:00:00')
                    : g,
            );
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                of(data),
            );
            inRow(el, 'gP', 'comparison-add').click();
            await settle();

            expect(router.navigate).not.toHaveBeenCalled();
            expect(notification.open).toHaveBeenCalledWith(
                'ほかの人が入力しました',
                'OK',
            );
        });

        it('409 のあと、押したボタンが消えても、フォーカスは文書の先頭に落ちない', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => http(409)),
            );
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                of(enteredGR1()),
            );
            inRow(el, 'gR1', 'comparison-same').focus();

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(document.body).not.toHaveFocus();
            expect(byId(el, 'comparison-counts')).toHaveFocus();
        });

        it('一覧が古い行の「再読み込み」が成功したら、ボタンが消えても、フォーカスは文書の先頭に落ちない', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                throwError(() => new Error('offline')),
            );
            inRow(el, 'gR1', 'comparison-same').click();
            await settle();
            const reload = byId(el, 'comparison-stale-reload');
            reload.focus();

            reload.click();
            await settle();

            expect(byId(el, 'comparison-stale')).toBeNull();
            expect(document.body).not.toHaveFocus();
        });

        it('応答が届かなかった書き込みは、照合を取り直し、入っていれば成功として扱う', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => http(0)),
            );
            tripBlockService.findRevisionComparison.mockReturnValueOnce(
                of(enteredGR1()),
            );

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).not.toHaveBeenCalled();
            expect(
                TestBed.inject(AdminRevisionComparisonStore)
                    .rows()
                    .find((r) => r.key === 'gR1')?.status,
            ).toBe('same');
        });

        it('応答が届かなかった書き込みで、まだ「未入力」なら、失敗の文を出す', async () => {
            const el = await setup();
            await open(el, 'gR1');
            tripBlockService.copyToRevision.mockReturnValue(
                throwError(() => http(503)),
            );

            inRow(el, 'gR1', 'comparison-same').click();
            await settle();

            expect(notification.open).toHaveBeenCalledWith(
                '入力できませんでした',
                'OK',
            );
            expect(inRow(el, 'gR1', 'comparison-same')).toBeEnabled();
        });

        it('「入力しない」で、そのグループの未入力の列車を対象外にし、次の「未入力」へフォーカスが移る', async () => {
            const el = await setup();
            await open(el, 'gR1');

            inRow(el, 'gR1', 'comparison-dismiss').click();
            await settle();

            expect(calendarService.updateDismissedTrips).toHaveBeenCalledWith(
                NEW_ID,
                { add: ['t-6001'], remove: [] },
            );
            expect(document.querySelector('mat-dialog-container')).toBeNull();
            expect(toggleOf(el, 'gR2')).toHaveFocus();
        });

        it('「未入力に戻す」で、対象外の列車を戻す', async () => {
            const el = await setup(undefined, {
                beforeCreate: (store) =>
                    store.setFilter({
                        ...DEFAULT_REVISION_FILTER,
                        statuses: ['dismissed'],
                    }),
            });
            await open(el, 'gD');

            inRow(el, 'gD', 'comparison-restore').click();
            await settle();

            expect(calendarService.updateDismissedTrips).toHaveBeenCalledWith(
                NEW_ID,
                { add: [], remove: ['t-9001'] },
            );
            expect(inRow(el, 'gD', 'comparison-same')).toBeNull();
        });

        it('「未入力に戻す」で押したボタンごと行が絞り込みから外れたら、フォーカスを件数の行へ置く', async () => {
            const el = await setup(undefined, {
                beforeCreate: (store) =>
                    store.setFilter({
                        ...DEFAULT_REVISION_FILTER,
                        statuses: ['dismissed'],
                    }),
            });
            await open(el, 'gD');
            const changed = comparison();
            changed.groups = changed.groups.map((g) =>
                g.tripBlockId === 'gD'
                    ? {
                          ...g,
                          status: 'remaining',
                          trips: g.trips.map((p) => ({
                              ...p,
                              dismissed: false,
                          })),
                      }
                    : g,
            );
            tripBlockService.findRevisionComparison.mockReturnValue(
                of(changed),
            );

            inRow(el, 'gD', 'comparison-restore').click();
            await settle();

            // 状態が「未入力」になり、「入力しない」の絞り込みから外れる
            expect(rowKeys(el)).toEqual([]);
            expect(byId(el, 'comparison-counts')).toHaveFocus();
        });

        it('「直して入力」は新しいダイヤをコピー先にして、コピー画面へ移る', async () => {
            const el = await setup();
            await open(el, 'gR1');

            inRow(el, 'gR1', 'comparison-copy').click();

            expect(router.navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'copy',
                { calendar_id: NEW_ID, trip_block_id: 'gR1' },
            ]);
        });

        it('「列車を追加」は新しいダイヤと行の向きで、追加画面へ移る', async () => {
            const el = await setup();
            await open(el, 'gP');

            expect(inRow(el, 'gP', 'comparison-copy')).toBeNull();
            inRow(el, 'gP', 'comparison-add').click();

            expect(router.navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: NEW_ID, trip_direction: 0 },
            ]);
        });

        it('移動に失敗したら通知する', async () => {
            const el = await setup();
            await open(el, 'gR1');
            router.navigate.mockResolvedValue(false);

            inRow(el, 'gR1', 'comparison-copy').click();
            await fixture.whenStable();

            expect(notification.open).toHaveBeenCalledWith(
                'ページの遷移に失敗しました',
                'OK',
            );
        });

        describe('戻ってきたとき', () => {
            const withOpen =
                (key: string, extra?: (store: StoreInstance) => void) =>
                (store: StoreInstance): void => {
                    store.setCondition({
                        calendarId: NEW_ID,
                        tripDirection: 0,
                    });
                    store.setComparison(comparison());
                    store.startOpen(key, []);
                    extra?.(store);
                };
            type StoreInstance = InstanceType<
                typeof AdminRevisionComparisonStore
            >;
            const scrolledKeys = (): (string | null)[] =>
                scrollIntoView.mock.contexts.map((c: Element) =>
                    c.getAttribute('data-key'),
                );

            it('開いていた行が残っていれば、時刻を取り直して開き直し、その行へスクロールする', async () => {
                const el = await setup(undefined, {
                    beforeCreate: withOpen('gR2'),
                });

                expect(tripBlockService.findOneByIdFresh).toHaveBeenCalledWith(
                    'gR2',
                );
                expect(toggleOf(el, 'gR2')).toHaveAttribute(
                    'aria-expanded',
                    'true',
                );
                expect(inRow(el, 'gR2', 'comparison-same')).not.toBeNull();
                expect(scrolledKeys()).toEqual(['gR2']);
            });

            it('開いていた行が絞り込みから外れていれば、後ろに残る最初の行へ位置だけ合わせ、その行は開かない', async () => {
                const el = await setup(undefined, {
                    beforeCreate: withOpen('gS1', (store) =>
                        store.setFilter({
                            ...DEFAULT_REVISION_FILTER,
                            statuses: ['dismissed'],
                        }),
                    ),
                });

                expect(rowKeys(el)).toEqual(['gD']);
                expect(scrolledKeys()).toEqual(['gD']);
                expect(toggleOf(el, 'gD')).toHaveAttribute(
                    'aria-expanded',
                    'false',
                );
                expect(
                    TestBed.inject(AdminRevisionComparisonStore).openKey(),
                ).not.toBe('gD');
            });

            it('開いていた行がグループの一覧から消えていれば、閉じて、スクロールしない', async () => {
                await setup(undefined, { beforeCreate: withOpen('gX') });

                expect(
                    TestBed.inject(AdminRevisionComparisonStore).openKey(),
                ).toBeNull();
                expect(scrollIntoView).not.toHaveBeenCalled();
            });

            it('初めて開いたときは、スクロールしない', async () => {
                await setup();

                expect(scrollIntoView).not.toHaveBeenCalled();
            });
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
            expect(summaryText).toContain('状態：未入力・一部未入力');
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
            expect(text(empty)).toContain('未入力のグループはありません');
            expect(text(empty)).toContain(
                'すべて「入力済み」か「入力しない」です。',
            );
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
