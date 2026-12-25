import '@testing-library/jest-dom';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatSnackBar } from '@angular/material/snack-bar';
import {
    ActivatedRoute,
    convertToParamMap,
    ParamMap,
    provideRouter,
    Router,
} from '@angular/router';
import {
    BehaviorSubject,
    EMPTY,
    Observable,
    of,
    Subject,
    throwError,
} from 'rxjs';

import { PageNotFound } from 'src/app/core/page-not-found/page-not-found';
import { ErrorHandlerService } from 'src/app/core/services/error-handler.service';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { ServiceListState } from 'src/app/global-states/service-list.state';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { LoadingService } from 'src/app/shared/loading/loading.service';
import { AdminTimetableEditFormService } from './services/admin-timetable-edit-form.service';
import { EAdminTimetableEditFormMode } from './enums/admin-timetable-edit-form.enum';
import { AdminTimetableEditFormDraftStore } from './stores/admin-timetable-edit-form-draft.store';
import { AdminTimetableEditFormStore } from './stores/admin-timetable-edit-form.store';
import { AdminTimetableEditFormComponent } from './admin-timetable-edit-form.component';

const CALENDAR = '00000000-0000-4000-8000-000000000001';
const OTHER_CALENDAR = '00000000-0000-4000-8000-000000000002';
const BLOCK_A = '00000000-0000-4000-8000-0000000000a1';
const BLOCK_B = '00000000-0000-4000-8000-0000000000b2';
const ROUTE_TITLE = '列車の編集';

const flush = async () => {
    for (let i = 0; i < 50; i++) await Promise.resolve();
};

const FETCHES = [
    'fetchStations',
    'fetchRoutes',
    'fetchOperations',
    'fetchTripClasses',
    'fetchCalendar',
    'fetchTargetTripBlock',
    'fetchCopySourceCandidates',
];

describe('AdminTimetableEditFormComponent の URL の値', () => {
    let service: Record<string, jest.Mock>;
    let params$: BehaviorSubject<ParamMap>;
    let mark: jest.Mock;
    let clear: jest.Mock;
    let store: InstanceType<typeof AdminTimetableEditFormStore>;
    let confirmOpen: jest.Mock;
    let confirmResult: boolean;
    let fixture: ComponentFixture<AdminTimetableEditFormComponent>;

    async function setup(mode: EAdminTimetableEditFormMode): Promise<void> {
        service = {
            fetchStations: jest.fn(() => of(undefined)),
            fetchRoutes: jest.fn(() => of(undefined)),
            fetchOperations: jest.fn(() => of(undefined)),
            fetchTripClasses: jest.fn(() => of(undefined)),
            fetchCalendar: jest.fn((): Observable<boolean> => of(true)),
            fetchTargetTripBlock: jest.fn((): Observable<boolean> => of(true)),
            fetchCopySourceCandidates: jest.fn(() => of(undefined)),
            selectCopySource: jest.fn(() => of(undefined)),
            createTripBlocks: jest.fn(() => of(undefined)),
            replaceTripBlock: jest.fn(() => of(undefined)),
            receiveSubmittedEvent: jest.fn(() => EMPTY),
            emitSubmittedEvent: jest.fn(),
            saveDraft: jest.fn(),
            clearDraft: jest.fn(),
            getMatchingDraft: jest.fn(() => null),
            selectRoutesTraversedBy: jest.fn(),
        };
        confirmResult = true;
        confirmOpen = jest.fn(() => ({ afterClosed: () => of(confirmResult) }));
        mark = jest.fn();
        clear = jest.fn();
        params$ = new BehaviorSubject<ParamMap>(convertToParamMap({}));
        TestBed.configureTestingModule({
            imports: [AdminTimetableEditFormComponent],
            providers: [
                provideHttpClient(withXhr()),
                provideRouter([]),
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: params$,
                        snapshot: {
                            data: { mode, title: ROUTE_TITLE },
                            get params() {
                                return params$.value.keys.reduce(
                                    (all, key) => ({
                                        ...all,
                                        [key]: params$.value.get(key),
                                    }),
                                    {},
                                );
                            },
                        },
                    },
                },
                { provide: PageNotFound, useValue: { mark, clear } },
                {
                    // 系統順（全線時刻表の路線チップと同じ並びの元）
                    provide: RouteStationListState,
                    useValue: {
                        routeStations: () => [
                            { routeId: 'r2' },
                            { routeId: 'r1' },
                        ],
                    },
                },
                {
                    provide: ConfirmDialogService,
                    useValue: { open: confirmOpen },
                },
                { provide: AdminTimetableEditFormService, useValue: service },
                {
                    provide: ServiceListState,
                    useValue: { serviceId: signal('service-1') },
                },
                {
                    provide: ErrorHandlerService,
                    useValue: { handleError: () => {} },
                },
                { provide: NotificationService, useValue: { open: jest.fn() } },
                {
                    provide: LoadingService,
                    useValue: { open: () => {}, close: () => {} },
                },
                {
                    provide: MatSnackBar,
                    useValue: { openFromComponent: jest.fn() },
                },
            ],
        }).overrideComponent(AdminTimetableEditFormComponent, {
            set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
        });
        store = TestBed.inject(AdminTimetableEditFormStore);
        fixture = TestBed.createComponent(AdminTimetableEditFormComponent);
        // 作ったときに（値の無い URL で）始まる取得は数えない
        await flush();
        Object.values(service).forEach((fn) => fn.mockClear());
    }

    async function open(params: Record<string, string>): Promise<void> {
        params$.next(convertToParamMap(params));
        await flush();
        fixture.detectChanges();
    }

    const el = () => fixture.nativeElement as HTMLElement;
    const notFoundShown = () =>
        el().querySelector('app-not-found-content') !== null;
    const bandShown = () =>
        el().querySelector('app-admin-timetable-edit-form-calendar-band') !==
        null;
    const selectCalendarShown = () =>
        el().querySelector('[data-testid="edit-form-select-calendar"]') !==
        null;
    const formShown = () =>
        el().querySelector('app-admin-timetable-edit-form-trips') !== null;
    const fetchCount = () =>
        FETCHES.reduce((n, name) => n + service[name].mock.calls.length, 0);

    const modes = [
        EAdminTimetableEditFormMode.ADD,
        EAdminTimetableEditFormMode.COPY,
        EAdminTimetableEditFormMode.UPDATE,
    ];

    describe.each(modes)('%s モード', (mode) => {
        beforeEach(() => setup(mode));

        it.each([
            ['calendar_id', 'undefined'],
            ['trip_direction', 'abc'],
            ['trip_direction', '2'],
            ['trip_block_id', 'undefined'],
        ])(
            '%s が %s なら見つからない表示にして、api を呼ばない',
            async (name, value) => {
                const valid: Record<string, string> = {
                    calendar_id: CALENDAR,
                    trip_direction: '0',
                    trip_block_id: BLOCK_A,
                };
                service.fetchStations.mockClear();
                await open({ ...valid, [name]: value });

                expect(notFoundShown()).toBe(true);
                expect(formShown()).toBe(false);
                expect(mark).toHaveBeenCalled();
                expect(fetchCount()).toBe(0);
            },
        );

        it.each(['00000000-0000-4000-8000-000000000009', 'abc'])(
            '古い operation_calendar_id（%s）が付いていても無視して、付けないときと同じ画面にする',
            async (value) => {
                await open({
                    calendar_id: CALENDAR,
                    trip_direction: '0',
                    trip_block_id: BLOCK_A,
                    operation_calendar_id: value,
                });

                expect(notFoundShown()).toBe(false);
                expect(mark).not.toHaveBeenCalled();
                expect(service.fetchOperations).toHaveBeenCalled();
            },
        );

        it('ダイヤが無いと api が返したら、見つからない表示にする', async () => {
            service.fetchCalendar.mockReturnValue(of(false));
            await open({ calendar_id: CALENDAR, trip_direction: '0' });

            expect(notFoundShown()).toBe(true);
            expect(mark).toHaveBeenCalled();
            expect(formShown()).toBe(false);
            expect(service.fetchTargetTripBlock).not.toHaveBeenCalled();
            expect(service.fetchCopySourceCandidates).not.toHaveBeenCalled();
        });

        it('ダイヤの取得が 5xx なら見つからない表示にしない（失敗の表示のまま）', async () => {
            await open({ calendar_id: CALENDAR, trip_direction: '0' });
            service.fetchCalendar.mockReturnValue(
                throwError(() => new Error('500')),
            );
            await expect(fixture.componentInstance.fetchData()).rejects.toThrow(
                '500',
            );

            expect(notFoundShown()).toBe(false);
            expect(mark).not.toHaveBeenCalled();
            expect(store.hasFetchedEditForm()).toBe(true);
        });

        it('不正な値から正しい値へ戻ったら、フォームを出して見つからない題名を捨てる', async () => {
            await open({ calendar_id: 'undefined', trip_direction: '0' });
            expect(notFoundShown()).toBe(true);

            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });

            expect(notFoundShown()).toBe(false);
            expect(formShown()).toBe(true);
            expect(clear).toHaveBeenCalledTimes(1);
        });

        it('ダイヤ A の復元の案内が出たまま B に切り替えたら、案内を閉じて復元の中身も捨てる', async () => {
            const CAL_B = '33333333-3333-4333-8333-333333333333';
            const snackBar = TestBed.inject(MatSnackBar) as unknown as {
                openFromComponent: jest.Mock;
            };
            const refs: { dismiss: jest.Mock; action$: Subject<void> }[] = [];
            snackBar.openFromComponent.mockImplementation(() => {
                const action$ = new Subject<void>();
                const ref = {
                    dismiss: jest.fn(),
                    onAction: () => action$,
                    action$,
                };
                refs.push(ref);
                return ref;
            });
            service.getMatchingDraft.mockReturnValue({ trips: [{}] });

            await open({ calendar_id: CALENDAR, trip_direction: '0' });
            expect(refs).toHaveLength(1);
            // A の復元を押したあと（復元の中身が残っている）でも、B に移れば捨てる
            refs[0].action$.next();
            expect(fixture.componentInstance.restoreTrips()).not.toBeNull();
            service.getMatchingDraft.mockReturnValue(null);

            await open({ calendar_id: CAL_B, trip_direction: '0' });
            expect(refs[0].dismiss).toHaveBeenCalled();
            expect(fixture.componentInstance.restoreTrips()).toBeNull();
        });

        it('B に合う下書きがあれば、B の案内を出す', async () => {
            const CAL_B = '33333333-3333-4333-8333-333333333333';
            const snackBar = TestBed.inject(MatSnackBar) as unknown as {
                openFromComponent: jest.Mock;
            };
            snackBar.openFromComponent.mockImplementation(() => ({
                dismiss: jest.fn(),
                onAction: () => EMPTY,
            }));
            service.getMatchingDraft.mockReturnValue({ trips: [{}] });

            await open({ calendar_id: CALENDAR, trip_direction: '0' });
            await open({ calendar_id: CAL_B, trip_direction: '0' });

            expect(snackBar.openFromComponent).toHaveBeenCalledTimes(2);
        });

        it('見つからない表示のときは下書きを消さず、復元の案内も出さない', async () => {
            await open({ calendar_id: 'undefined' });

            expect(service.clearDraft).not.toHaveBeenCalled();
            expect(service.getMatchingDraft).not.toHaveBeenCalled();
        });
    });

    describe.each([
        EAdminTimetableEditFormMode.COPY,
        EAdminTimetableEditFormMode.UPDATE,
    ])('%s モードの値が無い URL', (mode) => {
        beforeEach(() => setup(mode));

        it('今までどおり取得してフォームを出す（操作帯は追加と同じく出る）', async () => {
            await open({});

            expect(notFoundShown()).toBe(false);
            expect(mark).not.toHaveBeenCalled();
            expect(service.fetchCalendar).toHaveBeenCalled();
            expect(formShown()).toBe(true);
            expect(bandShown()).toBe(true);
            expect(selectCalendarShown()).toBe(false);
        });
    });

    describe.each(modes)('%s モードの色の帯', (mode) => {
        beforeEach(() => setup(mode));

        it('入力のカードの上の色の帯（app-calendar-band）は出さない', async () => {
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });

            expect(bandShown()).toBe(true);
            expect(el().querySelector('app-calendar-band')).toBeNull();
        });

        it('骨組みにも色の帯の分の 48px の箱は無い', async () => {
            service.fetchCalendar.mockReturnValue(new Subject());
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });

            const skeleton = el().querySelector(
                '[data-testid="edit-form-skeleton"]',
            );
            expect(skeleton).not.toBeNull();
            expect(
                skeleton?.querySelector('.-tw-mx-4.-tw-mt-4.tw-h-12'),
            ).toBeNull();
            // 路線で絞り込みの 44px の箱も無い（帯へ移した）
            expect(skeleton?.querySelector('.tw-h-11.tw-w-full')).toBeNull();
        });
    });

    describe('copy モードの操作帯', () => {
        beforeEach(() => setup(EAdminTimetableEditFormMode.COPY));

        it('ダイヤを選び替えると、コピー元（trip_block_id）などを保ち calendar_id だけ書き換えて /copy へ遷移する', async () => {
            const navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);
            await open({ calendar_id: CALENDAR, trip_block_id: BLOCK_A });

            fixture.debugElement
                .query(By.css('app-admin-timetable-edit-form-calendar-band'))
                .triggerEventHandler('calendarChange', OTHER_CALENDAR);

            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'copy',
                { calendar_id: OTHER_CALENDAR, trip_block_id: BLOCK_A },
            ]);
        });

        it('帯には copy モードを渡す（ダイヤは選べて、向きは押せない）', async () => {
            await open({ calendar_id: CALENDAR, trip_block_id: BLOCK_A });

            expect(
                fixture.debugElement.query(
                    By.css('app-admin-timetable-edit-form-calendar-band'),
                ).properties['mode'],
            ).toBe(EAdminTimetableEditFormMode.COPY);
        });
    });

    describe('update モードの操作帯', () => {
        beforeEach(() => setup(EAdminTimetableEditFormMode.UPDATE));

        it('帯には update モードを渡す', async () => {
            await open({
                calendar_id: CALENDAR,
                trip_direction: '1',
                trip_block_id: BLOCK_A,
            });

            expect(
                fixture.debugElement.query(
                    By.css('app-admin-timetable-edit-form-calendar-band'),
                ).properties['mode'],
            ).toBe(EAdminTimetableEditFormMode.UPDATE);
        });
    });

    describe('操作帯の路線チップの並び', () => {
        it('全線時刻表と同じ関数で、系統順（RouteStationListState）に並べ、順に無い路線は後ろに付ける', async () => {
            await setup(EAdminTimetableEditFormMode.ADD);
            store.setRoutes([
                { routeId: 'r1', routeName: '本線' },
                { routeId: 'r3', routeName: '厚木線' },
                { routeId: 'r2', routeName: 'いずみ野線' },
            ] as never);

            expect(
                fixture.componentInstance.routeOptions().map((o) => o.value),
            ).toEqual(['r2', 'r1', 'r3']);
        });
    });

    describe('入力の途中の切り替えの確認', () => {
        const band = () =>
            fixture.debugElement.query(
                By.css('app-admin-timetable-edit-form-calendar-band'),
            );
        let navigate: jest.SpyInstance;

        describe('add モード', () => {
            beforeEach(async () => {
                await setup(EAdminTimetableEditFormMode.ADD);
                navigate = jest
                    .spyOn(TestBed.inject(Router), 'navigate')
                    .mockResolvedValue(true);
                await open({ calendar_id: CALENDAR, trip_direction: '1' });
            });

            it('入力が無ければ確認を出さず、すぐ遷移する', () => {
                band().triggerEventHandler('calendarChange', OTHER_CALENDAR);
                band().triggerEventHandler('tripDirectionChange', 0);

                expect(confirmOpen).not.toHaveBeenCalled();
                expect(navigate).toHaveBeenCalledTimes(2);
            });

            it('コピー元や下書きを取り込んだだけ（手で入力していない）なら確認を出さない', () => {
                fixture.componentInstance.onDraftRestored();

                band().triggerEventHandler('calendarChange', OTHER_CALENDAR);

                expect(confirmOpen).not.toHaveBeenCalled();
                expect(navigate).toHaveBeenCalledTimes(1);
            });

            it('入力があるとダイヤの切り替えの確認を出し、確定すると遷移する', () => {
                fixture.componentInstance.onFormValueChange([{}]);

                band().triggerEventHandler('calendarChange', OTHER_CALENDAR);

                expect(confirmOpen).toHaveBeenCalledTimes(1);
                const config = confirmOpen.mock.calls[0][0];
                expect(config.data).toMatchObject({
                    title: 'ダイヤを切り替えますか？',
                    cancelButtonText: 'キャンセル',
                    goButtonText: '切り替える',
                });
                expect(config.data.html).toContain(
                    '入力中の内容は下書きに残ります。ただし、切り替えた先で入力すると消えます。',
                );
                expect(navigate).toHaveBeenCalledWith([
                    '/admin/timetable',
                    'add',
                    { calendar_id: OTHER_CALENDAR, trip_direction: 1 },
                ]);
            });

            it('向きだけの切り替えは「向きを切り替えますか？」と聞く', () => {
                fixture.componentInstance.onFormValueChange([{}]);

                band().triggerEventHandler('tripDirectionChange', 0);

                expect(confirmOpen.mock.calls[0][0].data.title).toBe(
                    '向きを切り替えますか？',
                );
                expect(navigate).toHaveBeenCalledWith([
                    '/admin/timetable',
                    'add',
                    { calendar_id: CALENDAR, trip_direction: 0 },
                ]);
            });

            it('キャンセルすると遷移しない', () => {
                confirmResult = false;
                fixture.componentInstance.onFormValueChange([{}]);

                band().triggerEventHandler('calendarChange', OTHER_CALENDAR);

                expect(confirmOpen).toHaveBeenCalledTimes(1);
                expect(navigate).not.toHaveBeenCalled();
            });

            it('別の URL を読み込み直したら、入力ありの状態は下ろす', async () => {
                fixture.componentInstance.onFormValueChange([{}]);
                await open({
                    calendar_id: OTHER_CALENDAR,
                    trip_direction: '1',
                });

                band().triggerEventHandler('calendarChange', CALENDAR);

                expect(confirmOpen).not.toHaveBeenCalled();
            });
        });

        describe('copy モード', () => {
            it('入力があるとダイヤの切り替えの確認を出し、確定すると trip_block_id を保って遷移する', async () => {
                await setup(EAdminTimetableEditFormMode.COPY);
                navigate = jest
                    .spyOn(TestBed.inject(Router), 'navigate')
                    .mockResolvedValue(true);
                await open({ calendar_id: CALENDAR, trip_block_id: BLOCK_A });
                fixture.componentInstance.onFormValueChange([{}]);

                band().triggerEventHandler('calendarChange', OTHER_CALENDAR);

                expect(confirmOpen).toHaveBeenCalledTimes(1);
                expect(navigate).toHaveBeenCalledWith([
                    '/admin/timetable',
                    'copy',
                    { calendar_id: OTHER_CALENDAR, trip_block_id: BLOCK_A },
                ]);
            });
        });
    });

    describe('add モードの操作帯', () => {
        beforeEach(() => setup(EAdminTimetableEditFormMode.ADD));

        it('calendar_id が無いと、操作帯と案内だけを出し、フォームも骨組みも出さず、取得もしない', async () => {
            await open({});

            expect(bandShown()).toBe(true);
            expect(selectCalendarShown()).toBe(true);
            expect(el()).toHaveTextContent(
                'ダイヤを選択すると、列車を入力できます。',
            );
            expect(formShown()).toBe(false);
            expect(
                el().querySelector('[data-testid="edit-form-skeleton"]'),
            ).toBeNull();
            expect(notFoundShown()).toBe(false);
            expect(fetchCount()).toBe(0);
            expect(store.calendarId()).toBeNull();
        });

        it('calendar_id が不正なら、操作帯は出さず見つからない表示のまま', async () => {
            await open({ calendar_id: 'undefined' });

            expect(notFoundShown()).toBe(true);
            expect(bandShown()).toBe(false);
            expect(selectCalendarShown()).toBe(false);
        });

        it('calendar_id があれば取得してフォームを出し、操作帯も出す', async () => {
            await open({ calendar_id: CALENDAR, trip_direction: '1' });

            expect(bandShown()).toBe(true);
            expect(selectCalendarShown()).toBe(false);
            expect(service.fetchCalendar).toHaveBeenCalled();
            expect(formShown()).toBe(true);
        });

        it('calendar_id だけで trip_direction が無くても、今までどおり取得し、切り替えの表示は上りにする', async () => {
            await open({ calendar_id: CALENDAR });

            expect(service.fetchCalendar).toHaveBeenCalled();
            expect(formShown()).toBe(true);
            expect(fixture.componentInstance.bandTripDirection()).toBe(0);
        });

        it('calendar_id の無い URL から選び直して calendar_id が付いたら、取得してフォームを出す', async () => {
            await open({});
            await open({ calendar_id: CALENDAR, trip_direction: '0' });

            expect(selectCalendarShown()).toBe(false);
            expect(service.fetchCalendar).toHaveBeenCalled();
            expect(formShown()).toBe(true);
        });

        it('ダイヤを選び替えると、今の向きを保ったまま calendar_id だけ書き換えて遷移する', async () => {
            const navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);
            await open({ calendar_id: CALENDAR, trip_direction: '1' });

            fixture.componentInstance.onBandChange({ calendar_id: 'new-id' });

            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: 'new-id', trip_direction: '1' },
            ]);
        });

        it('入力中に選び替えても、下書きは元のダイヤと向きのまま残り、遷移先には他の param を保って渡す', async () => {
            const draftStore = TestBed.inject(AdminTimetableEditFormDraftStore);
            // 本物の AdminTimetableEditFormService.saveDraft と同じ文脈で、本物の下書き store に書く
            service.saveDraft.mockImplementation((trips: unknown[]) =>
                draftStore.saveDraft(
                    {
                        mode: store.mode(),
                        calendarId: store.calendarId(),
                        tripDirection: store.tripDirection(),
                        tripBlockId: store.tripBlockId(),
                    },
                    trips,
                ),
            );
            const navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);
            await open({
                calendar_id: CALENDAR,
                trip_direction: '1',
            });

            const trips = [{ tripNumber: '101' }];
            fixture.componentInstance.onFormValueChange(trips);
            fixture.componentInstance.onBandChange({
                calendar_id: OTHER_CALENDAR,
                trip_direction: 0,
            });

            expect(draftStore.draft()).toMatchObject({
                mode: EAdminTimetableEditFormMode.ADD,
                calendarId: CALENDAR,
                tripDirection: 1,
                trips,
            });
            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                {
                    calendar_id: OTHER_CALENDAR,
                    trip_direction: 0,
                },
            ]);
        });

        it('calendar_id の無い URL でダイヤを選ぶと、切り替えの表示（上り）の trip_direction も書く', async () => {
            const navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);
            await open({});

            fixture.debugElement
                .query(By.css('app-admin-timetable-edit-form-calendar-band'))
                .triggerEventHandler('calendarChange', CALENDAR);

            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: CALENDAR, trip_direction: 0 },
            ]);
        });

        it('trip_direction が下りの URL でダイヤを選び替えると、下りのまま書く', async () => {
            const navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);
            await open({ calendar_id: CALENDAR, trip_direction: '1' });

            fixture.debugElement
                .query(By.css('app-admin-timetable-edit-form-calendar-band'))
                .triggerEventHandler('calendarChange', OTHER_CALENDAR);

            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: OTHER_CALENDAR, trip_direction: 1 },
            ]);
        });

        it('向きを選び替えると、今のダイヤを保ったまま trip_direction だけ書き換えて遷移する', async () => {
            const navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);
            await open({ calendar_id: CALENDAR, trip_direction: '1' });

            fixture.componentInstance.onBandChange({ trip_direction: 0 });

            expect(navigate).toHaveBeenCalledWith([
                '/admin/timetable',
                'add',
                { calendar_id: CALENDAR, trip_direction: 0 },
            ]);
        });
    });

    describe.each([
        EAdminTimetableEditFormMode.COPY,
        EAdminTimetableEditFormMode.UPDATE,
    ])('%s モードの列車の存在', (mode) => {
        beforeEach(() => setup(mode));

        it('列車が無いと api が返したら、見つからない表示にする', async () => {
            service.fetchTargetTripBlock.mockReturnValue(of(false));
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });

            expect(notFoundShown()).toBe(true);
            expect(mark).toHaveBeenCalled();
            expect(formShown()).toBe(false);
            expect(service.fetchCopySourceCandidates).not.toHaveBeenCalled();
        });

        it('列車の取得が 5xx なら見つからない表示にしない', async () => {
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });
            service.fetchTargetTripBlock.mockReturnValue(
                throwError(() => new Error('500')),
            );
            await expect(fixture.componentInstance.fetchData()).rejects.toThrow(
                '500',
            );

            expect(notFoundShown()).toBe(false);
            expect(mark).not.toHaveBeenCalled();
        });

        it('trip_block_id が無いときは今までどおり（列車を取らず、見つからない表示にしない）', async () => {
            service.fetchTargetTripBlock.mockReturnValue(of(true));
            await open({ calendar_id: CALENDAR, trip_direction: '0' });

            expect(notFoundShown()).toBe(false);
            expect(mark).not.toHaveBeenCalled();
        });

        it('遅れて届いた前の URL の「列車が無い」で、今の URL を見つからない表示にしない', async () => {
            const late = new Subject<boolean>();
            service.fetchTargetTripBlock.mockReturnValueOnce(late);
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_B,
            });

            late.next(false);
            late.complete();
            await flush();
            fixture.detectChanges();

            expect(notFoundShown()).toBe(false);
            expect(mark).not.toHaveBeenCalled();
            expect(formShown()).toBe(true);
        });
    });

    describe('取得の途中で URL が替わったとき', () => {
        beforeEach(() => setup(EAdminTimetableEditFormMode.UPDATE));

        it('遅れて届いた前の URL の「ダイヤが無い」で、今の URL を見つからない表示にしない', async () => {
            const late = new Subject<boolean>();
            service.fetchCalendar.mockReturnValueOnce(late);
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_B,
            });

            late.next(false);
            late.complete();
            await flush();
            fixture.detectChanges();

            expect(notFoundShown()).toBe(false);
            expect(mark).not.toHaveBeenCalled();
        });

        it('不正な URL へ替わったあとに前の取得が終わっても、続きの取得も表示の切り替えもしない', async () => {
            const late = new Subject<boolean>();
            service.fetchCalendar.mockReturnValueOnce(late);
            await open({
                calendar_id: CALENDAR,
                trip_direction: '0',
                trip_block_id: BLOCK_A,
            });
            await open({ calendar_id: 'undefined' });

            late.next(true);
            late.complete();
            await flush();
            fixture.detectChanges();

            expect(notFoundShown()).toBe(true);
            expect(service.fetchTargetTripBlock).not.toHaveBeenCalled();
            expect(store.hasFetchedEditForm()).toBe(false);
        });
    });
});
