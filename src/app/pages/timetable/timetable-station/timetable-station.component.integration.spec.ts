import {
    Component,
    ChangeDetectionStrategy,
    input,
    signal,
} from '@angular/core';
import { AdPlaceholderComponent } from 'src/app/shared/ad-placeholder/ad-placeholder.component';
import { ADSENSE_TOKEN } from 'ng2-adsense';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';
import {
    ComponentFixture,
    ComponentFixtureAutoDetect,
    DeferBlockBehavior,
    TestBed,
} from '@angular/core/testing';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelectModule } from '@angular/material/select';
import {
    ActivatedRoute,
    convertToParamMap,
    provideRouter,
} from '@angular/router';
import { of } from 'rxjs';
import { delay } from 'rxjs/operators';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { ControlBandComponent } from 'src/app/shared/control-band/control-band.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import { SegmentToggleComponent } from 'src/app/shared/segment-toggle/segment-toggle.component';
import { TimetableStationTableComponent } from './components/timetable-station-table/timetable-station-table.component';
import { TimetableStationService } from './services/timetable-station.service';
import { TimetableStationComponent } from './timetable-station.component';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';

/**
 * T6.8 再差し戻し回帰テスト: リロード相当の初回フェッチ（実際の解決順序・
 * 非同期遅延つき）の後、**追加操作なしで**充当編成が描画されることを検証する。
 * ルートコンポーネント→実ストア→実テーブル→実セルを実描画で通す。
 */
const CAL = '00000000-0000-4000-8000-000000000001';
const YOKOHAMA = '00000000-0000-4000-8000-0000000000a3';

const calendarDto = {
    calendarId: CAL,
    calendarName: '平日ダイヤ',
    startDate: '2026-03-14',
    monday: true,
    saturday: false,
    sunday: false,
} as never;

const makeTrip = (
    tripId: string,
    tripNumber: string,
    operationId: string,
    minute: string,
) =>
    ({
        tripId,
        tripNumber,
        tripClassId: 'class-local',
        tripDirection: 0,
        tripBlockId: `block-${tripId}`,
        times: [
            {
                timeId: `tm-${tripId}`,
                stationId: YOKOHAMA,
                stopSequence: 10,
                pickupType: 0,
                dropoffType: 0,
                arrivalTime: `06:${minute}:00`,
                arrivalDays: 1,
                departureTime: null,
                departureDays: null,
            },
        ],
        tripOperationLists: [{ operationId }],
    }) as never;

const trip1 = makeTrip('trip-1', '6001', 'op-1', '45');
const trip2 = makeTrip('trip-2', '6003', 'op-2', '55');

const makeCrossSection = (
    operationId: string,
    operationNumber: string,
    formationNumber: string,
) =>
    ({
        latestSighting: { sightingTime: new Date().toISOString() },
        expectedSighting: {
            operation: { operationId, operationNumber },
            formation: {
                formationId: `f-${formationNumber}`,
                formationNumber,
            },
        },
    }) as never;

@Component({
    selector: 'app-timetable-search-card',
    changeDetection: ChangeDetectionStrategy.OnPush,
    template: '',
})
class StubSearchCardComponent {
    readonly calendarId = input<string>();
    readonly tripDirection = input<number>();
    readonly stationId = input<string>();
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * 取得はどれも実時間の delay で返るので、描画が条件を満たすまで待つ。
 * 決まった時間だけ待つと、CI の遅いマシンで間に合わずに落ちた（2026-11-16、#325 の CI）
 */
async function waitForRender(
    fixture: ComponentFixture<TimetableStationComponent>,
    done: (root: HTMLElement) => boolean,
    timeoutMs = 5000,
): Promise<void> {
    const root = fixture.nativeElement as HTMLElement;
    const deadline = Date.now() + timeoutMs;
    for (;;) {
        fixture.detectChanges();
        if (done(root) || Date.now() > deadline) {
            return;
        }
        await sleep(20);
    }
}

/** 2 本の列車の行（6001・6003）が描かれたら、初回の取得が済んだとみなす */
const tripsRendered = (root: HTMLElement): boolean =>
    ['6001', '6003'].every((n) => root.textContent?.includes(n));

async function setup(overrides?: {
    operationSighting?: unknown;
    tripBlock?: unknown;
}): Promise<ComponentFixture<TimetableStationComponent>> {
    await TestBed.configureTestingModule({
        // 時の行のセルの格子は @defer（画面に入ったら描く）。ここでは中身まで描かれることを見る
        deferBlockBehavior: DeferBlockBehavior.Playthrough,
        imports: [TimetableStationComponent],
        providers: [
            provideRouter([]),
            {
                provide: ADSENSE_TOKEN,
                useValue: {
                    adClient: 'ca-pub-test',
                    fullWidthResponsive: false,
                },
            },
            { provide: ComponentFixtureAutoDetect, useValue: true },
            TimetableStationService,
            {
                provide: ActivatedRoute,
                useValue: {
                    paramMap: of(
                        convertToParamMap({
                            calendar_id: CAL,
                            station_id: YOKOHAMA,
                            trip_direction: '0',
                        }),
                    ),
                },
            },
            { provide: NotificationService, useValue: { open: () => {} } },
            {
                provide: CalendarListState,
                useValue: { calendars: signal([calendarDto]) },
            },
            {
                provide: RouteStationListState,
                useValue: {
                    stations: signal([
                        { stationId: YOKOHAMA, stationName: '横浜' },
                    ]),
                    routeStations: signal([]),
                    operatingSystemEndsByRouteId: signal({}),
                },
            },
            // ---- libs モック（初回ロードの実解決順序・非同期性をエミュレート） ----
            {
                provide: CalendarService,
                useValue: {
                    findOne: () => of(calendarDto).pipe(delay(1)),
                    findManySpecial: () => of([]),
                },
            },
            {
                provide: TripClassService,
                useValue: {
                    findMany: () =>
                        of([
                            {
                                tripClassId: 'class-local',
                                tripClassName: '各停',
                                tripClassColor: '#808080',
                            },
                        ]).pipe(delay(1)),
                },
            },
            {
                provide: OperationService,
                useValue: {
                    findManyByCalendarId: () =>
                        of([
                            { operationId: 'op-1', operationNumber: '51' },
                            { operationId: 'op-2', operationNumber: '52' },
                        ]).pipe(delay(1)),
                },
            },
            {
                provide: TripBlockService,
                useValue: overrides?.tripBlock ?? {
                    findManyByFilter: () =>
                        of([
                            { tripBlockId: 'block-trip-1', trips: [trip1] },
                            { tripBlockId: 'block-trip-2', trips: [trip2] },
                        ]).pipe(delay(30)),
                },
            },
            {
                provide: OperationSightingService,
                useValue: overrides?.operationSighting ?? {
                    findManyTimeCrossSectionsByOperationNumbers: () =>
                        of({
                            '51': makeCrossSection('op-1', '51', '10708'),
                            '52': makeCrossSection('op-2', '52', '21101'),
                        }).pipe(delay(10)),
                },
            },
        ],
    })
        .overrideComponent(TimetableStationComponent, {
            set: {
                imports: [
                    MatFormFieldModule,
                    MatProgressBarModule,
                    MatSelectModule,
                    DateFnsPipe,
                    AdPlaceholderComponent,
                    ControlBandComponent,
                    EmptyStateComponent,
                    LazyOptionsDirective,
                    SegmentToggleComponent,
                    TimetableStationTableComponent,
                    StubSearchCardComponent,
                ],
            },
        })
        .compileComponents();
    setTodaysCalendars([CAL]);

    return TestBed.createComponent(TimetableStationComponent);
}

describe('TimetableStationComponent 統合（初回ロードの表示モデル再構築）', () => {
    // jsdom には IntersectionObserver が無い。@defer の on viewport が働くよう、
    // 観測を始めたら次のタスクで「画面に入った」と通知する代役を置く
    const originalObserver = globalThis.IntersectionObserver;
    beforeAll(() => {
        globalThis.IntersectionObserver = class {
            constructor(
                private readonly callback: IntersectionObserverCallback,
            ) {}
            observe(target: Element): void {
                // Angular が観測の登録を終えてから通知する
                setTimeout(() =>
                    this.callback(
                        [{ isIntersecting: true, target }] as never,
                        this as never,
                    ),
                );
            }
            unobserve(): void {}
            disconnect(): void {}
            takeRecords(): IntersectionObserverEntry[] {
                return [];
            }
        } as never;
    });
    afterAll(() => {
        globalThis.IntersectionObserver = originalObserver;
    });

    it('操作帯のすぐ下に、このページの広告ユニットの枠を置く', async () => {
        const fixture = await setup();
        await waitForRender(fixture, tripsRendered);
        await fixture.whenStable();
        fixture.detectChanges();
        const root = fixture.nativeElement as HTMLElement;
        const ads = root.querySelectorAll('app-ad-placeholder');
        expect(ads).toHaveLength(1);
        expect(ads[0].previousElementSibling?.tagName).toBe('APP-CONTROL-BAND');
        expect(ads[0].querySelector('ins')?.getAttribute('data-ad-slot')).toBe(
            String(AD_SLOTS.timetableStation),
        );
    });

    it('初回フェッチ解決後、追加操作なしで全セルに充当編成が描画される', async () => {
        const fixture = await setup();

        // fetchData の全 await（calendar・運行・種別・駅・運用を並行 → crossSections）が
        // 実時間で解決するのを待つ
        await waitForRender(fixture, (root) =>
            ['10708', '21101'].every((n) => root.textContent?.includes(n)),
        );

        const text = (fixture.nativeElement as HTMLElement).textContent;
        expect(text).toContain('10708');
        expect(text).toContain('21101');
        expect(text).not.toContain('不明');
    });

    it('時ごとに section を作り、sr-only の h2「{時} 時」とセルの ul > li で読める', async () => {
        const fixture = await setup();
        await waitForRender(fixture, tripsRendered);

        const root = fixture.nativeElement as HTMLElement;
        const sections = root.querySelectorAll('article > section');
        expect(sections.length).toBeGreaterThan(0);
        for (const section of Array.from(sections)) {
            const h2 = section.querySelector(':scope > h2');
            expect(h2?.classList).toContain('tw-sr-only');
            expect(h2?.textContent?.trim()).toMatch(/^\d+ 時$/);
        }
        for (const ul of Array.from(
            root.querySelectorAll('article > section ul'),
        )) {
            expect(ul).toHaveAttribute('role', 'list');
        }
        // 見える時の数字は、h2 と二重に読まれないよう読み上げから外す
        for (const section of Array.from(sections)) {
            const visibleHour = section.querySelector(
                ':scope > div > span.tw-sticky',
            );
            expect(visibleHour).toHaveAttribute('aria-hidden', 'true');
        }
        const cells = root.querySelectorAll(
            'article > section ul > li[app-timetable-station-trip-cell]',
        );
        expect(cells.length).toBeGreaterThan(0);
        expect(
            root.querySelectorAll('app-timetable-station-trip-cell').length,
        ).toBe(0);
    });

    it('下部に「時刻表を検索する」カードは出ない（帯に寄せた）', async () => {
        const fixture = await setup();
        await waitForRender(fixture, tripsRendered);

        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-timetable-search-card',
            ),
        ).toBeNull();
    });

    it('まとめて返る結果に無い運用だけが「不明」になり、他の充当編成は描画される', async () => {
        const fixture = await setup({
            operationSighting: {
                findManyTimeCrossSectionsByOperationNumbers: () =>
                    of({
                        '52': makeCrossSection('op-2', '52', '21101'),
                    }).pipe(delay(10)),
            },
        });

        await waitForRender(fixture, (root) =>
            ['21101', '不明'].every((s) => root.textContent?.includes(s)),
        );

        const text = (fixture.nativeElement as HTMLElement).textContent;
        // 結果に無い運用（51）のみ「不明」、ある運用（52）は編成表示
        expect(text).toContain('21101');
        expect(text).toContain('不明');
    });

    it('列車の行は方向ごとの運行 1 本の取得から作る（駅ごとの列車一覧は取らない）', async () => {
        const findManyByFilter = jest.fn(() =>
            of([
                { tripBlockId: 'block-trip-1', trips: [trip1] },
                { tripBlockId: 'block-trip-2', trips: [trip2] },
            ]).pipe(delay(30)),
        );
        const fixture = await setup({ tripBlock: { findManyByFilter } });

        await waitForRender(fixture, tripsRendered);

        const text = (fixture.nativeElement as HTMLElement).textContent;
        expect(findManyByFilter).toHaveBeenCalledTimes(1);
        expect(text).toContain('6001');
        expect(text).toContain('6003');
    });
});
