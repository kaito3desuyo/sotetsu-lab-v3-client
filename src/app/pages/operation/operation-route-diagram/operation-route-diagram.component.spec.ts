import { AdPlaceholderComponent } from 'src/app/shared/ad-placeholder/ad-placeholder.component';
import { By } from '@angular/platform-browser';
import { NO_ERRORS_SCHEMA } from '@angular/core';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
    ActivatedRoute,
    convertToParamMap,
    provideRouter,
    Router,
} from '@angular/router';
import {
    BehaviorSubject,
    defer,
    EMPTY,
    Observable,
    of,
    Subject,
    switchMap,
    throwError,
    timer,
} from 'rxjs';
import { OfflineSnapshots } from 'src/app/core/offline/offline-snapshots';
import { NotificationService } from 'src/app/core/services/notification.service';
import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { PageMeta } from 'src/app/core/ssr/page-meta';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';

import { OperationRouteDiagramService } from './services/operation-route-diagram.service';
import { OperationRouteDiagramStore } from './stores/operation-route-diagram.store';
import { OperationRouteDiagramComponent } from './operation-route-diagram.component';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';

describe('OperationRouteDiagramComponent', () => {
    let component: OperationRouteDiagramComponent;
    let fixture: ComponentFixture<OperationRouteDiagramComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips: () => EMPTY,
                        fetchStations: () => EMPTY,
                        fetchSpecial: () => of(true),
                    },
                },
            ],
        })
            .overrideComponent(OperationRouteDiagramComponent, {
                set: {
                    imports: [LazyOptionsDirective],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();

        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        component = fixture.componentInstance;
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('列車の帯を押すと、その列車の全線時刻表へ移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);

        component.onClickNavigateTimetable({
            tripBlockId: 'block-1',
            tripDirection: ETripDirection.OUTBOUND,
        });

        expect(navigate).toHaveBeenCalledWith([
            '/timetable',
            'all-line',
            expect.objectContaining({
                trip_block_id: 'block-1',
                trip_direction: ETripDirection.OUTBOUND,
            }),
        ]);
    });

    it('途中の切り替えが 2 件あっても、列車 id で区別する', () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: { operationId: 'op-1', calendarId: 'cal-1' },
            trips: [
                { trip: { tripId: 't1', tripNumber: '1818K' } },
                { trip: { tripId: 't2', tripNumber: '1818K' } },
            ],
        } as never);
        const end = {
            tripOperationListId: 'x',
            tripId: 'x',
            operationId: 'x',
            operationNumber: '18K',
            stationId: 's',
            rule: 1,
        };
        TestBed.inject(OperationRouteDiagramStore).setItineraryLinks([
            {
                tripOperationListId: 'a',
                tripId: 't1',
                operationId: 'op-1',
                previous: null,
                next: end,
            },
            {
                tripOperationListId: 'b',
                tripId: 't2',
                operationId: 'op-1',
                previous: null,
                next: end,
            },
        ] as never);

        const labels = component.linkLabels();

        expect(Object.keys(labels?.midTrip ?? {})).toEqual(['t1', 't2']);
        expect(labels?.midTrip['t1']).toEqual(labels?.midTrip['t2']);
    });
});

describe('OperationRouteDiagramComponent の読み込み中', () => {
    let fixture: ComponentFixture<OperationRouteDiagramComponent>;
    let trips$: Subject<undefined>;

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));
    const query = (selector: string) =>
        (fixture.nativeElement as HTMLElement).querySelector(selector);

    const setup = async (params: Record<string, string>) => {
        trips$ = new Subject<undefined>();
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap: of(convertToParamMap(params)) },
                },
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips: () => trips$,
                        fetchStations: () => of(undefined),
                        fetchSpecial: () => of(true),
                        fetchItineraryLinks: () => of(undefined),
                    },
                },
            ],
        })
            .overrideComponent(OperationRouteDiagramComponent, {
                set: {
                    imports: [LazyOptionsDirective],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();
        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        fixture.detectChanges();
    };

    afterEach(() => {
        fixture.destroy();
    });

    it('運用番号があって取り終わるまでは、図の骨組みを出し、空表示を出さない', async () => {
        await setup({ operation_id: '00000000-0000-4000-8000-000000000101' });

        expect(query('[data-testid="route-diagram-skeleton"]')).not.toBeNull();
        expect(query('app-empty-state')).toBeNull();
    });

    it('取り終えたら骨組みを消す（成功）', async () => {
        await setup({ operation_id: '00000000-0000-4000-8000-000000000101' });

        trips$.next(undefined);
        trips$.complete();
        await flush();
        fixture.detectChanges();

        expect(query('[data-testid="route-diagram-skeleton"]')).toBeNull();
    });

    it('取り終えたら骨組みを消す（失敗しても）', async () => {
        // fetchData() は失敗を投げ直す（既存の振る舞い）。コンストラクタは受け止めないので、
        // 未処理の拒否としてテストを落とす。ここだけ本物の fetchData の失敗を受け流す
        const original = OperationRouteDiagramComponent.prototype.fetchData;
        const spy = jest
            .spyOn(OperationRouteDiagramComponent.prototype, 'fetchData')
            .mockImplementation(function (
                this: OperationRouteDiagramComponent,
            ) {
                return original.call(this).catch(() => undefined);
            });
        await setup({ operation_id: '00000000-0000-4000-8000-000000000101' });

        trips$.error(new Error('offline'));
        await flush();
        fixture.detectChanges();
        spy.mockRestore();

        expect(query('[data-testid="route-diagram-skeleton"]')).toBeNull();
    });

    it('main は全線時刻表と同じ高さ固定（ページ全体はスクロールしない）', async () => {
        await setup({ operation_id: '00000000-0000-4000-8000-000000000101' });

        const main = query('main');
        expect(main).toHaveClass(
            'tw-box-border',
            'tw-flex',
            'tw-flex-col',
            'tw-h-[calc(100dvh-48px)]',
            'md:tw-h-[calc(100dvh-64px)]',
            'tw-pb-4',
        );
        expect(query('[data-testid="route-diagram-skeleton"]')).toHaveClass(
            'tw-flex-1',
            'tw-min-h-0',
        );
        expect(
            query('[data-testid="route-diagram-skeleton"]')?.className,
        ).not.toContain('calc(100dvh');
    });

    it('空状態はカードの場所の中央に出す', async () => {
        await setup({});

        expect(query('app-empty-state')?.parentElement).toHaveClass(
            'tw-flex-1',
            'tw-items-center',
            'tw-justify-center',
        );
    });

    it('運用番号が無ければ、骨組みでなく「運用番号を設定して検索してください」を出す', async () => {
        await setup({});

        expect(query('[data-testid="route-diagram-skeleton"]')).toBeNull();
        expect(query('app-empty-state')).not.toBeNull();
    });

    it('取り直しが重なったとき、先に終わった古い取得は骨組みを消さない', async () => {
        await setup({ operation_id: '00000000-0000-4000-8000-000000000101' });
        const firstTrips$ = trips$;
        const secondTrips$ = new Subject<undefined>();
        trips$ = secondTrips$;
        fixture.componentInstance.fetchData().catch(() => undefined);

        firstTrips$.next(undefined);
        firstTrips$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="route-diagram-skeleton"]')).not.toBeNull();

        secondTrips$.next(undefined);
        secondTrips$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="route-diagram-skeleton"]')).toBeNull();
    });

    it('別の運用へ移って取り直すときは骨組みに戻す', async () => {
        await setup({ operation_id: '00000000-0000-4000-8000-000000000101' });
        trips$.next(undefined);
        trips$.complete();
        await flush();
        fixture.detectChanges();

        trips$ = new Subject<undefined>();
        fixture.componentInstance.fetchData().catch(() => undefined);
        fixture.detectChanges();

        expect(query('[data-testid="route-diagram-skeleton"]')).not.toBeNull();
    });

    it('ページを離れてすぐ戻ったとき、前のインスタンスの取得が後から終わっても、新しい取得が終わるまで骨組みは消えない', async () => {
        await setup({ operation_id: '00000000-0000-4000-8000-000000000101' });
        const previousTrips$ = trips$;
        fixture.destroy();
        trips$ = new Subject<undefined>();
        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        fixture.detectChanges();

        previousTrips$.next(undefined);
        previousTrips$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="route-diagram-skeleton"]')).not.toBeNull();

        trips$.next(undefined);
        trips$.complete();
        await flush();
        fixture.detectChanges();
        expect(query('[data-testid="route-diagram-skeleton"]')).toBeNull();
    });
});

describe('OperationRouteDiagramComponent の帯の操作', () => {
    let component: OperationRouteDiagramComponent;
    let navigate: jest.SpyInstance;
    const paramMap$ = new BehaviorSubject(
        convertToParamMap({
            operation_id: '00000000-0000-4000-8000-000000000102',
        }),
    );
    const op = (operationId: string, operationNumber: string) =>
        ({ operationId, operationNumber }) as OperationDetailsDto;
    const byCalendar: Record<string, OperationDetailsDto[]> = {
        'cal-1': [
            op('00000000-0000-4000-8000-000000000111', '42G'),
            op('00000000-0000-4000-8000-000000000102', '43G'),
        ],
        'cal-2': [
            op('00000000-0000-4000-8000-000000000112', '43G'),
            op('00000000-0000-4000-8000-000000000113', '44G'),
        ],
        'cal-3': [op('d3', '11')],
    };

    beforeEach(async () => {
        // 前のテストで URL を変えていても、毎回 運用 b1 の URL から始める
        paramMap$.next(
            convertToParamMap({
                operation_id: '00000000-0000-4000-8000-000000000102',
            }),
        );
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    // EMPTY だと constructor の fetchData が未処理の拒否になり、テストの実行が落ちる
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips: () => of(undefined),
                        fetchStations: () => of(undefined),
                        fetchSpecial: () => of(true),
                        fetchItineraryLinks: () => of(undefined),
                    },
                },
                {
                    provide: OperationService,
                    useValue: {
                        findManyByCalendarId: ({ calendarId }) =>
                            calendarId === 'cal-broken'
                                ? throwError(() => new Error('offline'))
                                : of(byCalendar[calendarId ?? ''] ?? []),
                    },
                },
                { provide: ActivatedRoute, useValue: { paramMap: paramMap$ } },
                { provide: NotificationService, useValue: { open: jest.fn() } },
            ],
        })
            .overrideComponent(OperationRouteDiagramComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
        setTodaysCalendars(['cal-today']);

        navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        component = TestBed.createComponent(
            OperationRouteDiagramComponent,
        ).componentInstance;
        component.selectedCalendarValue.set('cal-1');
        navigate.mockClear();
    });

    it('運用の選択肢が取れなかったら、空のわけを知らせる', () => {
        const notification = TestBed.inject(NotificationService);
        component.selectedCalendarValue.set('cal-broken');
        TestBed.tick();
        expect(component.operationOptions()).toEqual([]);
        expect(notification.open).toHaveBeenCalledWith(
            '運用の一覧を取得できませんでした',
            'OK',
        );
    });

    it('運用番号を選ぶと、その運用の行路図へ移る', () => {
        component.onOperationChange('00000000-0000-4000-8000-000000000111');
        expect(navigate).toHaveBeenCalledWith([
            '/operation/route-diagram',
            { operation_id: '00000000-0000-4000-8000-000000000111' },
        ]);
    });

    it('ダイヤを替えたとき、同じ運用番号があればその運用へ移る', async () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: op('00000000-0000-4000-8000-000000000102', '43G'),
            trips: [],
        } as unknown as OperationTripsDto);
        await component.onCalendarChange({
            calendarId: 'cal-2',
            specialId: null,
        });
        expect(navigate).toHaveBeenCalledWith([
            '/operation/route-diagram',
            { operation_id: '00000000-0000-4000-8000-000000000112' },
        ]);
        expect(component.selectedCalendarValue()).toBe('cal-2');
    });

    it('同じ運用番号が無ければ運用番号を外し、選んだダイヤを残す', async () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: op('00000000-0000-4000-8000-000000000102', '43G'),
            trips: [],
        } as unknown as OperationTripsDto);
        await component.onCalendarChange({
            calendarId: 'cal-3',
            specialId: null,
        });
        expect(navigate).toHaveBeenCalledWith(['/operation/route-diagram']);
        expect(component.selectedCalendarValue()).toBe('cal-3');
    });

    it('前後の運用へ送ると、その運用へ移る', () => {
        component.onStep({
            id: '00000000-0000-4000-8000-000000000111',
            label: '42G',
        });
        expect(navigate).toHaveBeenCalledWith([
            '/operation/route-diagram',
            { operation_id: '00000000-0000-4000-8000-000000000111' },
        ]);
    });

    it('運用番号の無い URL に移ったら、前の運用の図を消す', () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: op('00000000-0000-4000-8000-000000000102', '43G'),
            trips: [],
        } as unknown as OperationTripsDto);
        paramMap$.next(convertToParamMap({}));
        expect(component.operation()).toBeUndefined();
    });

    it('運用番号の無い URL に移ったら、運用番号の選択欄も空にする', () => {
        paramMap$.next(convertToParamMap({}));
        expect(component.searchOperationId()).toBeNull();
    });

    it('運用を開いていないときにダイヤを替えても、同じ URL へは移らず選択肢だけ替える', async () => {
        paramMap$.next(convertToParamMap({}));
        await component.onCalendarChange({
            calendarId: 'cal-2',
            specialId: null,
        });
        expect(navigate).not.toHaveBeenCalled();
        expect(component.selectedCalendarValue()).toBe('cal-2');
    });

    const withCalendar = (o: OperationDetailsDto, calendarId: string) =>
        ({
            operation: { ...o, calendar: { calendarId } },
            trips: [],
        }) as unknown as OperationTripsDto;

    it('同じ番号が無いダイヤに替えた後、「戻る」で元の運用に戻ると、ダイヤの選択欄も元に戻る', async () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(
            withCalendar(
                op('00000000-0000-4000-8000-000000000102', '43G'),
                'cal-1',
            ),
        );
        expect(component.selectedCalendarValue()).toBe('cal-1');
        await component.onCalendarChange({
            calendarId: 'cal-3',
            specialId: null,
        });
        paramMap$.next(convertToParamMap({}));
        expect(component.selectedCalendarValue()).toBe('cal-3');

        paramMap$.next(
            convertToParamMap({
                operation_id: '00000000-0000-4000-8000-000000000102',
            }),
        );
        expect(component.selectedCalendarValue()).toBe('cal-3');
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(
            withCalendar(
                op('00000000-0000-4000-8000-000000000102', '43G'),
                'cal-1',
            ),
        );
        expect(component.selectedCalendarValue()).toBe('cal-1');
    });

    it('運用を開いて取り終える前は、今日のダイヤに補わない', () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(null);
        const fresh = TestBed.createComponent(
            OperationRouteDiagramComponent,
        ).componentInstance;
        expect(fresh.selectedCalendarValue()).toBeNull();
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(
            withCalendar(
                op('00000000-0000-4000-8000-000000000102', '43G'),
                'cal-1',
            ),
        );
        expect(fresh.selectedCalendarValue()).toBe('cal-1');
    });

    it('運用が無ければ今日のダイヤにする', () => {
        paramMap$.next(convertToParamMap({}));
        const fresh = TestBed.createComponent(
            OperationRouteDiagramComponent,
        ).componentInstance;
        expect(fresh.selectedCalendarValue()).toBe('cal-today');
    });

    it('ダイヤを続けて替えたとき、先に選んだダイヤの結果が後から届いても移らない', async () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(
            withCalendar(
                op('00000000-0000-4000-8000-000000000102', '43G'),
                'cal-1',
            ),
        );
        const slow = new Subject<OperationDetailsDto[]>();
        jest.spyOn(
            TestBed.inject(OperationService),
            'findManyByCalendarId',
        ).mockImplementation(({ calendarId }) =>
            calendarId === 'cal-2'
                ? slow
                : of(byCalendar[calendarId ?? ''] ?? []),
        );

        const first = component.onCalendarChange({
            calendarId: 'cal-2',
            specialId: null,
        });
        await component.onCalendarChange({
            calendarId: 'cal-3',
            specialId: null,
        });
        slow.next(byCalendar['cal-2']);
        slow.complete();
        await first;

        expect(navigate).toHaveBeenCalledTimes(1);
        expect(navigate).toHaveBeenCalledWith(['/operation/route-diagram']);
        expect(component.selectedCalendarValue()).toBe('cal-3');
    });

    it('一覧の取得に失敗したら移らず、知らせて選択を戻す', async () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(
            withCalendar(
                op('00000000-0000-4000-8000-000000000102', '43G'),
                'cal-1',
            ),
        );
        jest.spyOn(
            TestBed.inject(OperationService),
            'findManyByCalendarId',
        ).mockReturnValue(throwError(() => new Error('offline')));

        await component.onCalendarChange({
            calendarId: 'cal-2',
            specialId: null,
        });

        expect(navigate).not.toHaveBeenCalled();
        expect(component.selectedCalendarValue()).toBe('cal-1');
        expect(TestBed.inject(NotificationService).open).toHaveBeenCalled();
    });

    it('運用が無いときの要約の頭は、選んでいるダイヤ', () => {
        paramMap$.next(convertToParamMap({}));
        component.selectedCalendarValue.set('cal-x');
        jest.spyOn(component, 'calendars').mockReturnValue([
            {
                calendarId: 'cal-x',
                calendarName: '平日ダイヤ',
                startDate: '2026-03-14',
            },
        ] as never);
        expect(component.summaryLead()).toEqual([
            { text: '2026/3/14改正 平日ダイヤ', short: '3/14改正 平日' },
        ]);
    });
});

describe('OperationRouteDiagramComponent の臨時ダイヤ', () => {
    const PARENT = '00000000-0000-4000-8000-0000000000c1';
    const OTHER = '00000000-0000-4000-8000-0000000000c2';
    const SPECIAL = '00000000-0000-4000-8000-0000000000e1';
    const OPERATION = '00000000-0000-4000-8000-000000000102';
    const op = (operationId: string, operationNumber: string) =>
        ({ operationId, operationNumber }) as OperationDetailsDto;
    let component: OperationRouteDiagramComponent;
    let navigate: jest.SpyInstance;
    let findManyByCalendarId: jest.Mock;
    let paramMap$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

    const setup = async (params: Record<string, string>) => {
        paramMap$ = new BehaviorSubject(convertToParamMap(params));
        findManyByCalendarId = jest.fn(
            ({ calendarId, asSpecial }: Record<string, string | undefined>) =>
                of(
                    calendarId === OTHER
                        ? [op('d-other', '43G')]
                        : [
                              op('d-1', '42G'),
                              op(OPERATION, '43G'),
                              ...(asSpecial ? [op('d-special', '44G')] : []),
                          ],
                ),
        );
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips: () => of(true),
                        fetchStations: () => of(undefined),
                        fetchSpecial: () => of(true),
                        fetchItineraryLinks: () => of(undefined),
                    },
                },
                {
                    provide: OperationService,
                    useValue: { findManyByCalendarId },
                },
                { provide: ActivatedRoute, useValue: { paramMap: paramMap$ } },
                { provide: NotificationService, useValue: { open: jest.fn() } },
            ],
        })
            .overrideComponent(OperationRouteDiagramComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
        setTodaysCalendars(['cal-today']);
        navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        component = TestBed.createComponent(
            OperationRouteDiagramComponent,
        ).componentInstance;
        TestBed.tick();
    };

    const specialUrl = {
        operation_id: OPERATION,
        calendar_id: PARENT,
        special_id: SPECIAL,
    };

    it('URL の calendar_id と special_id の組が、運用のダイヤが臨時でも欄の値になる', async () => {
        await setup(specialUrl);
        // 運用のダイヤが臨時 S のとき
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: { ...op(OPERATION, '43G'), calendarId: SPECIAL },
            trips: [],
        } as unknown as OperationTripsDto);

        expect(component.selectedCalendarValue()).toBe(`${PARENT}:${SPECIAL}`);
        expect(findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: PARENT,
            asSpecial: SPECIAL,
        });
    });

    it('臨時の組から定期 B に替えると、B の同じ運用番号の運用へ special_id なしで移る', async () => {
        await setup(specialUrl);
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: op(OPERATION, '43G'),
            trips: [],
        } as unknown as OperationTripsDto);
        navigate.mockClear();

        await component.onCalendarChange({
            calendarId: OTHER,
            specialId: null,
        });

        expect(findManyByCalendarId).toHaveBeenCalledWith({
            calendarId: OTHER,
            asSpecial: undefined,
        });
        expect(navigate).toHaveBeenCalledWith([
            '/operation/route-diagram',
            { operation_id: 'd-other' },
        ]);
        expect(component.selectedCalendarValue()).toBe(OTHER);
    });

    it('同じ親の定期から臨時へ替えると、臨時の組の一覧で探して calendar_id と special_id を付けて移る', async () => {
        await setup({ operation_id: OPERATION });
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: op(OPERATION, '43G'),
            trips: [],
        } as unknown as OperationTripsDto);
        component.selectedCalendarValue.set(PARENT);
        navigate.mockClear();

        await component.onCalendarChange({
            calendarId: PARENT,
            specialId: SPECIAL,
        });

        expect(navigate).toHaveBeenCalledWith([
            '/operation/route-diagram',
            {
                operation_id: OPERATION,
                calendar_id: PARENT,
                special_id: SPECIAL,
            },
        ]);
    });

    it('運用番号の選択と前後の運用への移動で、移る URL に calendar_id・special_id が付く', async () => {
        await setup(specialUrl);
        navigate.mockClear();

        component.onOperationChange('d-1');
        component.onStep({ id: 'd-special', label: '44G' });

        expect(navigate).toHaveBeenNthCalledWith(1, [
            '/operation/route-diagram',
            { operation_id: 'd-1', calendar_id: PARENT, special_id: SPECIAL },
        ]);
        expect(navigate).toHaveBeenNthCalledWith(2, [
            '/operation/route-diagram',
            {
                operation_id: 'd-special',
                calendar_id: PARENT,
                special_id: SPECIAL,
            },
        ]);
    });

    it('「今日」は今日の選択（臨時を含む）へ移る', async () => {
        await setup({ operation_id: OPERATION });
        setTodaysCalendars([PARENT], [PARENT], [
            { calendarId: SPECIAL, parentCalendarIds: [PARENT] },
        ] as never);
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips({
            operation: op(OPERATION, '43G'),
            trips: [],
        } as unknown as OperationTripsDto);
        navigate.mockClear();

        component.onSelectToday();
        await Promise.resolve();
        await Promise.resolve();

        expect(component.selectedCalendarValue()).toBe(`${PARENT}:${SPECIAL}`);
    });

    it('URL の special_id が UUID でない、calendar_id が無いときは見つからない表示にする', async () => {
        await setup({ operation_id: OPERATION, special_id: SPECIAL });
        expect(component.notFound()).toBe(true);

        paramMap$.next(
            convertToParamMap({
                operation_id: OPERATION,
                calendar_id: PARENT,
                special_id: 'abc',
            }),
        );
        expect(component.notFound()).toBe(true);
    });

    it('「戻る」で臨時の組の URL から同じ運用の special_id なしの URL へ移ると、欄は定期に戻り、題名から臨時の名前が消える', async () => {
        await setup(specialUrl);
        const store = TestBed.inject(OperationRouteDiagramStore);
        store.setOperationTrips({
            operation: {
                ...op(OPERATION, '43G'),
                calendarId: PARENT,
                calendar: { calendarId: PARENT },
            },
            trips: [],
        } as unknown as OperationTripsDto);
        store.setSpecial({
            calendarId: SPECIAL,
            calendarName: '花博臨',
            parentCalendarIds: [PARENT],
        } as never);
        expect(component.selectedCalendarValue()).toBe(`${PARENT}:${SPECIAL}`);

        paramMap$.next(convertToParamMap({ operation_id: OPERATION }));

        expect(component.selectedCalendarValue()).toBe(PARENT);
        expect(component.pageTitle()).not.toContain('花博臨');
    });

    it('選んだ臨時の名前を要約の頭と題名に出す', async () => {
        await setup(specialUrl);
        TestBed.inject(OperationRouteDiagramStore).setSpecial({
            calendarId: SPECIAL,
            calendarName: '花博臨',
            parentCalendarIds: [PARENT],
        } as never);
        jest.spyOn(component, 'calendars').mockReturnValue([
            {
                calendarId: PARENT,
                calendarName: '土休日',
                startDate: '2026-03-14',
            },
        ] as never);

        expect(JSON.stringify(component.summaryLead())).toContain('花博臨');
        expect(component.pageTitle()).toContain('花博臨');
    });

    it('組を替えたとき、前の special は題名や要約に残らない', async () => {
        await setup(specialUrl);
        const store = TestBed.inject(OperationRouteDiagramStore);
        store.setSpecial({
            calendarId: SPECIAL,
            calendarName: '花博臨',
            parentCalendarIds: [PARENT],
        } as never);
        paramMap$.next(
            convertToParamMap({ operation_id: OPERATION, calendar_id: OTHER }),
        );

        expect(store.special()).toBeNull();
        expect(component.pageTitle()).not.toContain('花博臨');
    });
});

describe('OperationRouteDiagramComponent の帯の配線（本物のテンプレート）', () => {
    it('「今日」を押すと onSelectToday、前後の運用を押すと onStep が呼ばれる', async () => {
        const op = (operationId: string, operationNumber: string) =>
            ({ operationId, operationNumber }) as OperationDetailsDto;
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips: () => of(undefined),
                        fetchStations: () => of(undefined),
                        fetchSpecial: () => of(true),
                        fetchItineraryLinks: () => of(undefined),
                    },
                },
                {
                    provide: OperationService,
                    useValue: {
                        findManyByCalendarId: () =>
                            of([
                                op(
                                    '00000000-0000-4000-8000-000000000111',
                                    '42G',
                                ),
                                op(
                                    '00000000-0000-4000-8000-000000000102',
                                    '43G',
                                ),
                            ]),
                    },
                },
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(
                            convertToParamMap({
                                operation_id:
                                    '00000000-0000-4000-8000-000000000102',
                            }),
                        ),
                    },
                },
            ],
        }).compileComponents();
        setTodaysCalendars(['cal-today']);
        jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

        const fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        const component = fixture.componentInstance;
        component.selectedCalendarValue.set('cal-old');
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const onSelectToday = jest
            .spyOn(component, 'onSelectToday')
            .mockReturnValue();
        const onStep = jest.spyOn(component, 'onStep').mockReturnValue();
        const root = fixture.nativeElement as HTMLElement;

        (
            root.querySelector(
                'app-today-calendar-button button',
            ) as HTMLButtonElement
        ).click();
        expect(onSelectToday).toHaveBeenCalled();

        (
            root.querySelector('app-step-nav button') as HTMLButtonElement
        ).click();
        expect(onStep).toHaveBeenCalledWith({
            id: '00000000-0000-4000-8000-000000000111',
            label: '42G',
        });
    });

    it('操作帯のすぐ下に、このページの広告ユニットの枠を置く', async () => {
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips: () => of(undefined),
                        fetchStations: () => of(undefined),
                        fetchSpecial: () => of(true),
                        fetchItineraryLinks: () => of(undefined),
                    },
                },
                {
                    provide: OperationService,
                    useValue: { findManyByCalendarId: () => of([]) },
                },
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(
                            convertToParamMap({
                                operation_id:
                                    '00000000-0000-4000-8000-000000000102',
                            }),
                        ),
                    },
                },
            ],
        }).compileComponents();
        setTodaysCalendars(['cal-today']);

        const fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const root = fixture.nativeElement as HTMLElement;
        const ads = root.querySelectorAll('app-ad-placeholder');
        expect(ads).toHaveLength(1);
        expect(ads[0].previousElementSibling?.tagName).toBe(
            'APP-OPERATION-ROUTE-DIAGRAM-ROUTE-FILTER',
        );
        // jsdom では枠の高さが 0 なので ins は描かれない。枠に渡した ID を見る
        expect(
            fixture.debugElement
                .query(By.directive(AdPlaceholderComponent))
                .componentInstance.adSlot(),
        ).toBe(AD_SLOTS.operationRouteDiagram);
    });
});

describe('OperationRouteDiagramComponent のサーバー', () => {
    it('取った運用のダイヤでタグを付ける（運用の URL にダイヤは無い）', async () => {
        const addCacheTags = jest.fn();
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(
                            convertToParamMap({
                                operation_id:
                                    '00000000-0000-4000-8000-000000000101',
                            }),
                        ),
                    },
                },
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        // 運用を取ると、そのダイヤがストアに入る
                        fetchOperationTrips: () =>
                            defer(() => {
                                TestBed.inject(
                                    OperationRouteDiagramStore,
                                ).setOperationTrips({
                                    operation: {
                                        operationId: 'op-1',
                                        calendarId: 'cal-1',
                                    },
                                    trips: [],
                                } as never);
                                return of(undefined);
                            }),
                        fetchStations: () => of(undefined),
                        fetchSpecial: () => of(true),
                        fetchItineraryLinks: () => of(undefined),
                    },
                },
                {
                    provide: SsrResponse,
                    useValue: { addCacheTags, setCachePolicy: jest.fn() },
                },
            ],
        })
            .overrideComponent(OperationRouteDiagramComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();

        const fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(addCacheTags).toHaveBeenCalledWith(['calendar:cal-1']);

        fixture.destroy();
    });
});

describe('OperationRouteDiagramComponent の圏外の保存', () => {
    let fixture: ComponentFixture<OperationRouteDiagramComponent>;
    let fetchDataSpy: jest.SpyInstance;
    let trips$: Observable<undefined>;
    let stations$: Observable<undefined>;
    let links$: Observable<undefined>;
    const save = jest.fn(() => Promise.resolve());
    const restore = jest.fn();
    // spy に差し替わる前の本物の fetchData
    const originalFetchData =
        OperationRouteDiagramComponent.prototype.fetchData;

    const operationTrips = {
        operation: { operationId: 'op-1', calendarId: 'cal-1' },
        trips: [],
    } as never;
    const itineraryLinks = [{ tripOperationListId: 'link-1' }] as never;
    const stations = [{ stationId: 'st-1' }] as never;
    const stationAliases = { 'st-2': 'st-1' };
    const conditions = {
        operationId: '00000000-0000-4000-8000-000000000101',
        specialId: null,
    };

    const flush = () => new Promise((resolve) => setTimeout(resolve, 10));
    // 次のタスクで失敗する取得。すぐ失敗させると、Zone の Promise と async/await の順序の都合で
    // 「処理されない拒否」と見なされ、ComponentFixture が投げ直してしまう
    const failLater = (message: string) =>
        timer(0).pipe(switchMap(() => throwError(() => new Error(message))));

    const setup = async () => {
        // fetchData() は失敗を投げ直す（既存の振る舞い）。コンストラクタは受け止めないので、
        // 本物の fetchData の失敗だけ受け流す
        const original = OperationRouteDiagramComponent.prototype.fetchData;
        fetchDataSpy = jest
            .spyOn(OperationRouteDiagramComponent.prototype, 'fetchData')
            .mockImplementation(function (
                this: OperationRouteDiagramComponent,
            ) {
                return original.call(this).catch(() => undefined);
            });
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(
                            convertToParamMap({
                                operation_id:
                                    '00000000-0000-4000-8000-000000000101',
                            }),
                        ),
                    },
                },
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips: () => trips$,
                        fetchStations: () => stations$,
                        fetchSpecial: () => of(true),
                        fetchItineraryLinks: () => links$,
                    },
                },
                { provide: OfflineSnapshots, useValue: { save, restore } },
            ],
        })
            .overrideComponent(OperationRouteDiagramComponent, {
                set: { template: '', imports: [] },
            })
            .compileComponents();
    };

    // 取得は成功した形のストア（サービスの差し替えはストアへ書かないので、先に入れておく）
    const fillStore = () => {
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(
            operationTrips,
        );
        TestBed.inject(OperationRouteDiagramStore).setItineraryLinks(
            itineraryLinks,
        );
        TestBed.inject(OperationRouteDiagramStore).setStations(stations);
        TestBed.inject(OperationRouteDiagramStore).setStationAliases(
            stationAliases,
        );
    };

    afterEach(() => {
        fetchDataSpy.mockRestore();
        fixture?.destroy();
        jest.clearAllMocks();
        restore.mockReset();
    });

    it('成功したら条件と中身を保存する', async () => {
        trips$ = of(undefined);
        stations$ = of(undefined);
        links$ = of(undefined);
        await setup();
        fillStore();

        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        await flush();

        expect(save).toHaveBeenCalledWith({
            key: 'OperationRouteDiagram',
            conditions,
            data: {
                operationTrips,
                special: null,
                itineraryLinks,
                stations,
                stationAliases,
            },
        });
        expect(restore).not.toHaveBeenCalled();
    });

    it('前後の運用の取得だけが失敗したときは、保存も戻しもしない', async () => {
        trips$ = of(undefined);
        stations$ = of(undefined);
        links$ = failLater('offline-links');
        await setup();
        fillStore();

        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        await flush();

        expect(save).not.toHaveBeenCalled();
        expect(restore).not.toHaveBeenCalled();
        expect(fixture.componentInstance.isLoading()).toBe(false);
    });

    it('失敗したら保存した中身を、読み込み中を解く前に戻し、路線の選択を中身に合わせる', async () => {
        trips$ = failLater('offline');
        stations$ = of(undefined);
        links$ = of(undefined);
        await setup();
        let isLoadingWhenRestored: boolean | undefined;
        restore.mockImplementation(
            (params: { apply: (data: unknown, savedAt: number) => void }) => {
                isLoadingWhenRestored = fixture.componentInstance.isLoading();
                params.apply(
                    {
                        operationTrips: {
                            operation: {
                                operationId: 'op-1',
                                calendarId: 'cal-1',
                            },
                            trips: [
                                {
                                    startTime: { stationId: 'st-1' },
                                    endTime: { stationId: 'st-1' },
                                },
                            ],
                        },
                        itineraryLinks,
                        stations: [
                            {
                                stationId: 'st-1',
                                routeStationLists: [
                                    { route: { routeId: 'route-9' } },
                                ],
                            },
                        ],
                        stationAliases,
                    },
                    0,
                );
                return Promise.resolve(null);
            },
        );

        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        await flush();

        expect(save).not.toHaveBeenCalled();
        expect(restore).toHaveBeenCalledWith({
            key: 'OperationRouteDiagram',
            conditions,
            apply: expect.any(Function),
        });
        expect(isLoadingWhenRestored).toBe(true);
        expect(TestBed.inject(OperationRouteDiagramStore).stations()).toEqual([
            expect.objectContaining({ stationId: 'st-1' }),
        ]);
        expect(
            TestBed.inject(OperationRouteDiagramStore).itineraryLinks(),
        ).toEqual(itineraryLinks);
        // 戻した駅・運用の経由路線に選択を合わせている
        expect(
            TestBed.inject(OperationRouteDiagramStore).selectedRouteIds(),
        ).toEqual(['route-9']);
        expect(fixture.componentInstance.isLoading()).toBe(false);
    });

    it('片方が先に失敗しても、残りの取得（前後の運用を含む）が終わってから戻す', async () => {
        const stationsLate = new Subject<undefined>();
        const linksLate = new Subject<undefined>();
        trips$ = failLater('offline');
        stations$ = stationsLate;
        links$ = linksLate;
        await setup();

        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        await flush();
        expect(restore).not.toHaveBeenCalled();

        stationsLate.next(undefined);
        stationsLate.complete();
        await flush();
        expect(restore).not.toHaveBeenCalled();

        linksLate.next(undefined);
        linksLate.complete();
        await flush();

        expect(restore).toHaveBeenCalledTimes(1);
        expect(save).not.toHaveBeenCalled();
    });

    it('古い取得が失敗しても、保存した中身は戻さない', async () => {
        trips$ = failLater('offline-first');
        stations$ = of(undefined);
        links$ = of(undefined);
        await setup();
        fixture = TestBed.createComponent(OperationRouteDiagramComponent);

        // 取り直しを始めてから、先の取得の失敗が届く
        trips$ = of(undefined);
        await fixture.componentInstance.fetchData();
        await flush();

        expect(restore).not.toHaveBeenCalled();
    });

    it('戻す処理が壊れていても、読み込み中を解き、取得の失敗を投げる', async () => {
        trips$ = of(undefined);
        stations$ = of(undefined);
        links$ = of(undefined);
        await setup();
        restore.mockRejectedValue(new Error('broken snapshot'));
        fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        // コンストラクタの取得は受け流す
        await flush();

        trips$ = failLater('offline-again');
        await expect(
            originalFetchData.call(fixture.componentInstance),
        ).rejects.toThrow('offline-again');

        expect(restore).toHaveBeenCalled();
        expect(fixture.componentInstance.isLoading()).toBe(false);
    });
});

describe('OperationRouteDiagramComponent の URL の値', () => {
    const OPERATION = '00000000-0000-4000-8000-0000000000a1';
    const OTHER_OPERATION = '00000000-0000-4000-8000-0000000000a2';
    const mark = jest.fn();
    const clear = jest.fn();
    const setTitle = jest.fn();
    const fetchOperationTrips = jest.fn();
    const fetchStations = jest.fn();
    const fetchSpecial = jest.fn();
    const fetchItineraryLinks = jest.fn();
    const save = jest.fn(() => Promise.resolve());
    let params$: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

    const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

    async function create(
        params: Record<string, string>,
    ): Promise<ComponentFixture<OperationRouteDiagramComponent>> {
        params$ = new BehaviorSubject(convertToParamMap(params));
        await TestBed.configureTestingModule({
            imports: [OperationRouteDiagramComponent],
            providers: [
                provideRouter([]),
                { provide: ActivatedRoute, useValue: { paramMap: params$ } },
                { provide: PageNotFound, useValue: { mark, clear } },
                { provide: PageMeta, useValue: { setTitle } },
                {
                    provide: OfflineSnapshots,
                    useValue: { save, restore: jest.fn() },
                },
                {
                    provide: OperationRouteDiagramService,
                    useValue: {
                        fetchOperationTrips,
                        fetchStations,
                        fetchSpecial,
                        fetchItineraryLinks,
                    },
                },
            ],
        })
            .overrideComponent(OperationRouteDiagramComponent, {
                set: {
                    imports: [LazyOptionsDirective],
                    schemas: [NO_ERRORS_SCHEMA],
                },
            })
            .compileComponents();
        const fixture = TestBed.createComponent(OperationRouteDiagramComponent);
        fixture.detectChanges();
        await flush();
        fixture.detectChanges();
        return fixture;
    }

    const hasNotFound = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector('app-not-found-content') !== null;
    const hasBand = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector(
            'app-operation-route-diagram-route-filter',
        ) !== null;
    /** 取り終えたあと、図が無いときの本体（運用番号の案内） */
    const hasBody = (f: ComponentFixture<unknown>) =>
        f.nativeElement.querySelector('app-empty-state[icon="route"]') !== null;

    beforeEach(() => {
        fetchOperationTrips.mockReturnValue(of(true));
        fetchStations.mockReturnValue(of(undefined));
        fetchSpecial.mockReturnValue(of(true));
        fetchItineraryLinks.mockReturnValue(of(undefined));
    });
    afterEach(() => {
        jest.clearAllMocks();
        jest.restoreAllMocks();
    });

    // Angular は matrix の値の undefined を "undefined" と書く（2026-11-07 の本番で 422）
    it.each(['undefined', 'abc', 'op-1'])(
        'operation_id=%s は見つからない表示にして、取得しない',
        async (operationId) => {
            const fixture = await create({ operation_id: operationId });

            expect(mark).toHaveBeenCalledTimes(1);
            expect(fetchOperationTrips).not.toHaveBeenCalled();
            expect(fetchStations).not.toHaveBeenCalled();
            expect(fetchItineraryLinks).not.toHaveBeenCalled();
            expect(hasNotFound(fixture)).toBe(true);
            expect(hasBody(fixture)).toBe(false);
            expect(hasBand(fixture)).toBe(true);
        },
    );

    it('取得の途中で不正な URL へ移ると、前の取得が終わっても保存せず、見つからない表示は 1 回だけ', async () => {
        const first$ = new Subject<boolean>();
        fetchOperationTrips.mockReturnValueOnce(first$);
        const fixture = await create({ operation_id: OPERATION });

        params$.next(convertToParamMap({ operation_id: 'abc' }));
        await flush();
        expect(mark).toHaveBeenCalledTimes(1);
        first$.next(true);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(save).not.toHaveBeenCalled();
        expect(mark).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(true);
    });

    it('正しい operation_id なら取得し、見つからない表示にしない', async () => {
        const fixture = await create({ operation_id: OPERATION });

        expect(mark).not.toHaveBeenCalled();
        expect(fetchOperationTrips).toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('operation_id が無い URL は今までどおり（取得せず、空の案内を出す）', async () => {
        const fixture = await create({});

        expect(mark).not.toHaveBeenCalled();
        expect(fetchOperationTrips).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('存在しない運用（api が null を返す）は、取得のあとで見つからない表示にする', async () => {
        fetchOperationTrips.mockReturnValue(of(false));
        const fixture = await create({ operation_id: OPERATION });

        expect(fetchOperationTrips).toHaveBeenCalled();
        expect(mark).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(true);
        expect(hasBody(fixture)).toBe(false);
        expect(hasBand(fixture)).toBe(true);
        expect(
            fixture.nativeElement.querySelector(
                '[data-testid="route-diagram-skeleton"]',
            ),
        ).toBeNull();
        expect(TestBed.inject(OperationRouteDiagramStore).isLoading()).toBe(
            false,
        );
    });

    it('臨時が無い・親でない組（fetchSpecial が false）は見つからない表示にし、同じ取得の 422 を別に投げない', async () => {
        const SPECIAL = '00000000-0000-4000-8000-0000000000e1';
        const PARENT = '00000000-0000-4000-8000-0000000000c1';
        fetchSpecial.mockReturnValue(of(false));
        fetchOperationTrips.mockReturnValue(throwError(() => new Error('422')));
        const errors: unknown[] = [];
        const original = OperationRouteDiagramComponent.prototype.fetchData;
        jest.spyOn(
            OperationRouteDiagramComponent.prototype,
            'fetchData',
        ).mockImplementation(function (this: OperationRouteDiagramComponent) {
            return original.call(this).catch((e: unknown) => {
                errors.push(e);
            });
        });
        const fixture = await create({
            operation_id: OPERATION,
            calendar_id: PARENT,
            special_id: SPECIAL,
        });

        expect(mark).toHaveBeenCalledTimes(1);
        expect(hasNotFound(fixture)).toBe(true);
        expect(errors).toEqual([]);
        expect(save).not.toHaveBeenCalled();
    });

    it('取得の失敗（5xx・通信の失敗）は見つからない表示にせず、今までどおり失敗として扱う', async () => {
        fetchOperationTrips.mockReturnValue(throwError(() => new Error('500')));
        // fetchData() は失敗を投げ直す（既存の振る舞い）。本物の失敗だけ受け流す
        const original = OperationRouteDiagramComponent.prototype.fetchData;
        jest.spyOn(
            OperationRouteDiagramComponent.prototype,
            'fetchData',
        ).mockImplementation(function (this: OperationRouteDiagramComponent) {
            return original.call(this).catch(() => undefined);
        });
        const fixture = await create({ operation_id: OPERATION });

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(TestBed.inject(OperationRouteDiagramStore).isLoading()).toBe(
            false,
        );
    });

    it('前の URL の「無い」が遅れて届いても、今の正しい URL を見つからない表示にしない', async () => {
        const first$ = new Subject<boolean>();
        fetchOperationTrips
            .mockReturnValueOnce(first$)
            .mockReturnValue(of(true));
        const fixture = await create({ operation_id: OPERATION });

        params$.next(convertToParamMap({ operation_id: OTHER_OPERATION }));
        await flush();
        first$.next(false);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('運用番号を外した URL へ移ったあと、前の運用の「無い」が遅れて届いても見つからない表示にしない', async () => {
        const first$ = new Subject<boolean>();
        fetchOperationTrips.mockReturnValueOnce(first$);
        const fixture = await create({ operation_id: OPERATION });

        params$.next(convertToParamMap({}));
        await flush();
        first$.next(false);
        first$.complete();
        await flush();
        fixture.detectChanges();

        expect(mark).not.toHaveBeenCalled();
        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('見つからない表示から正しい URL へ移ると、本体に戻って取得し題名も付け直す', async () => {
        const fixture = await create({ operation_id: 'undefined' });
        expect(hasNotFound(fixture)).toBe(true);
        setTitle.mockClear();

        params$.next(convertToParamMap({ operation_id: OPERATION }));
        await flush();
        fixture.detectChanges();

        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
        expect(fetchOperationTrips).toHaveBeenCalled();
        expect(setTitle).toHaveBeenCalledWith(
            expect.stringContaining('運用行路図'),
        );
    });

    it('存在しない運用から正しい運用へ移ると、本体に戻る', async () => {
        fetchOperationTrips.mockReturnValueOnce(of(false));
        const fixture = await create({ operation_id: OPERATION });
        expect(hasNotFound(fixture)).toBe(true);

        params$.next(convertToParamMap({ operation_id: OTHER_OPERATION }));
        await flush();
        fixture.detectChanges();

        expect(hasNotFound(fixture)).toBe(false);
        expect(hasBody(fixture)).toBe(true);
    });

    it('見つからない表示のとき、題名を上書きしない', async () => {
        await create({ operation_id: 'undefined' });
        setTitle.mockClear();
        const operationTrips: OperationTripsDto = {
            operation: {
                operationId: OPERATION,
                operationNumber: '11',
            } as OperationDetailsDto,
            trips: [],
        };
        TestBed.inject(OperationRouteDiagramStore).setOperationTrips(
            operationTrips,
        );
        TestBed.tick();

        expect(setTitle).not.toHaveBeenCalled();
    });

    it('見つからない表示のとき、読み込みの帯は出さない', async () => {
        const fixture = await create({ operation_id: 'undefined' });
        TestBed.inject(OperationRouteDiagramStore).enableLoading();
        fixture.detectChanges();

        expect(
            fixture.nativeElement.querySelector('mat-progress-bar'),
        ).toBeNull();
    });
});
