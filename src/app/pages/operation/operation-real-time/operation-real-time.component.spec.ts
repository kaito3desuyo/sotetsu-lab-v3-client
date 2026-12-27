import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import { BreakpointObserver, BreakpointState } from '@angular/cdk/layout';
import { provideHttpClient, withXhr } from '@angular/common/http';
import { NO_ERRORS_SCHEMA, PLATFORM_ID, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import {
    BehaviorSubject,
    EMPTY,
    of,
    Subject,
    switchMap,
    throwError,
    timer,
} from 'rxjs';
import { OfflineSnapshots } from 'src/app/core/offline/offline-snapshots';
import { NotificationService } from 'src/app/core/services/notification.service';
import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { SocketService } from 'src/app/core/services/socket.service';
import { UserState } from 'src/app/global-states/user.state';
import { OperationPostDialogService } from 'src/app/shared/operation-post-dialog/operation-post-dialog.service';
import { OperationPostCardService } from 'src/app/shared/operation-post-card/operation-post-card.service';
import { AD_SLOTS } from 'src/app/shared/ad-placeholder/ad-slots';
import { OperationRealTimeService } from './services/operation-real-time.service';
import { OperationRealTimeComponent } from './operation-real-time.component';
import {
    OperationRealTimeSnapshot,
    OperationRealTimeStore,
} from './stores/operation-real-time.store';

const deviceStorageStub = {
    provide: DeviceStorage,
    useValue: {
        getItem: () => Promise.resolve(null),
        setItem: () => Promise.resolve(),
        removeItem: () => Promise.resolve(),
    },
};

describe('OperationRealTimeComponent', () => {
    let component: OperationRealTimeComponent;
    let fixture: ComponentFixture<OperationRealTimeComponent>;
    const open = jest.fn();

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [OperationRealTimeComponent],
            providers: [
                provideHttpClient(withXhr()),
                provideRouter([]),
                deviceStorageStub,
                OperationRealTimeService,
                {
                    provide: SocketService,
                    useValue: { on: () => EMPTY, resync: () => EMPTY },
                },
                {
                    provide: NotificationService,
                    useValue: { open: () => {} },
                },
                {
                    provide: OperationPostCardService,
                    useValue: { submitEvent$: EMPTY },
                },
                { provide: OperationPostDialogService, useValue: { open } },
            ],
        })
            .overrideComponent(OperationRealTimeComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        fixture = TestBed.createComponent(OperationRealTimeComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('右下の投稿ボタンは、空の投稿ダイアログを開く', () => {
        fixture.detectChanges();
        const fab = (fixture.nativeElement as HTMLElement).querySelector(
            'button[data-testid="post-fab"]',
        ) as HTMLButtonElement;
        fab.click();
        expect(open).toHaveBeenCalledWith('realtime_fab');
    });

    // 子を差し替えた構成なので、枠の中の ins は描かれない。枠の位置と渡した枠 ID を見る
    it('凡例のすぐ下に、取り直さない広告枠を置く', () => {
        fixture.detectChanges();
        const ad = (fixture.nativeElement as HTMLElement).querySelector(
            'app-ad-placeholder',
        ) as
            | (HTMLElement & { adSlot?: number; refreshOnNavigation?: boolean })
            | null;
        expect(ad).not.toBeNull();
        expect(ad?.previousElementSibling?.tagName).toBe(
            'APP-OPERATION-REAL-TIME-LEGEND',
        );
        expect(ad?.adSlot).toBe(AD_SLOTS.realTime);
        expect(ad?.refreshOnNavigation).toBe(false);
    });

    it('投稿カードを出さない', () => {
        fixture.detectChanges();
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-operation-post-card',
            ),
        ).toBeNull();
    });
});

describe('OperationRealTimeComponent の配置', () => {
    let fixture: ComponentFixture<OperationRealTimeComponent>;
    let breakpoint$: BehaviorSubject<BreakpointState>;

    const setup = async (desktop: boolean) => {
        breakpoint$ = new BehaviorSubject<BreakpointState>({
            matches: desktop,
            breakpoints: {},
        });
        await TestBed.configureTestingModule({
            imports: [OperationRealTimeComponent],
            providers: [
                provideHttpClient(withXhr()),
                provideRouter([]),
                deviceStorageStub,
                OperationRealTimeService,
                {
                    provide: SocketService,
                    useValue: { on: () => EMPTY, resync: () => EMPTY },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: OperationPostCardService,
                    useValue: { submitEvent$: EMPTY },
                },
                {
                    provide: BreakpointObserver,
                    useValue: {
                        observe: () => breakpoint$,
                        isMatched: () => breakpoint$.value.matches,
                    },
                },
            ],
        })
            .overrideComponent(OperationRealTimeComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        fixture = TestBed.createComponent(OperationRealTimeComponent);
        fixture.detectChanges();
    };

    const count = (selector: string) =>
        (fixture.nativeElement as HTMLElement).querySelectorAll(selector)
            .length;

    afterEach(() => fixture.destroy());

    it('md 以上では横並びだけを作り、タブは作らない', async () => {
        await setup(true);

        expect(count('mat-tab-group')).toBe(0);
        expect(count('app-operation-real-time-operation-table')).toBe(1);
        expect(count('app-operation-real-time-formation-table')).toBe(1);
    });

    it('md 未満ではタブだけを作り、横並びは作らない', async () => {
        await setup(false);

        expect(count('mat-tab-group')).toBe(1);
        expect(
            count('mat-tab-group app-operation-real-time-operation-table'),
        ).toBe(1);
        expect(count('app-operation-real-time-operation-table')).toBe(1);
    });

    it('画面幅が md をまたいだら、作る方を入れ替える', async () => {
        await setup(false);

        breakpoint$.next({ matches: true, breakpoints: {} });
        fixture.detectChanges();

        expect(count('mat-tab-group')).toBe(0);
        expect(count('app-operation-real-time-operation-table')).toBe(1);
    });
});

describe('OperationRealTimeComponent の取得の失敗', () => {
    let fixture: ComponentFixture<OperationRealTimeComponent>;
    let service: Record<string, jest.Mock>;
    let notification: { open: jest.Mock };
    let socket$: Subject<unknown>;
    let resync$: Subject<void>;
    let submit$: Subject<void>;

    let store: InstanceType<typeof OperationRealTimeStore>;
    const isLoading = () => store.isLoading();
    const finalUpdateTime = () => store.finalUpdateTime();
    const fail = () => throwError(() => new Error('offline'));
    const signal = (data: string) =>
        socket$.next(new MessageEvent('message', { data }));

    beforeEach(async () => {
        jest.useFakeTimers();
        const ok = () => jest.fn(() => of(undefined));
        service = {
            fetchRoutes: ok(),
            fetchStations: ok(),
            fetchTripClasses: ok(),
            fetchCalendar: ok(),
            fetchOperations: ok(),
            fetchItineraryLinks: ok(),
            fetchFormations: ok(),
            fetchCurrentPositions: ok(),
            fetchOperationSightingTimeCrossSections: ok(),
            fetchFormationSightingTimeCrossSections: ok(),
            fetchSightingHistories: ok(),
            fetchCurrentPositionThatShouldUpdate: ok(),
        };
        notification = { open: jest.fn() };
        socket$ = new Subject<unknown>();
        resync$ = new Subject<void>();
        submit$ = new Subject<void>();

        await TestBed.configureTestingModule({
            imports: [OperationRealTimeComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                { provide: OperationRealTimeService, useValue: service },
                {
                    provide: SocketService,
                    useValue: { on: () => socket$, resync: () => resync$ },
                },
                { provide: NotificationService, useValue: notification },
                {
                    provide: OperationPostCardService,
                    useValue: { submitEvent$: submit$ },
                },
            ],
        })
            .overrideComponent(OperationRealTimeComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        store = TestBed.inject(OperationRealTimeStore);
        store.resetLoading();
        store.setIsEnableAutoReload(true);
        fixture = TestBed.createComponent(OperationRealTimeComponent);
        fixture.detectChanges();
        // 開いたときの fetchData() を終わらせる
        await jest.advanceTimersByTimeAsync(0);
        store.setFinalUpdateTime(0);
        notification.open.mockClear();
    });

    afterEach(() => {
        fixture.destroy();
        jest.useRealTimers();
    });

    it('1 秒ごとの現在位置の取得が続けて失敗しても、読み込み中が残らず、通知も出ない', async () => {
        service['fetchCurrentPositionThatShouldUpdate'].mockImplementation(
            fail,
        );

        await jest.advanceTimersByTimeAsync(3000);

        expect(
            service['fetchCurrentPositionThatShouldUpdate'],
        ).toHaveBeenCalledTimes(3);
        expect(isLoading()).toBe(false);
        expect(notification.open).not.toHaveBeenCalled();
    });

    it('投稿後の取り直しが失敗したら、読み込み中が残らず失敗を知らせ、最終更新時刻は進めない', async () => {
        service['fetchFormationSightingTimeCrossSections'].mockImplementation(
            fail,
        );

        submit$.next();
        await jest.advanceTimersByTimeAsync(0);

        expect(isLoading()).toBe(false);
        expect(notification.open).toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(finalUpdateTime()).toBe(0);
    });

    it('他人の投稿後の取り直しが失敗したら、読み込み中が残らず失敗を知らせ、更新できたとは言わない', async () => {
        service['fetchSightingHistories'].mockImplementation(fail);

        signal('{"type":"sighting"}');
        await jest.advanceTimersByTimeAsync(0);

        expect(isLoading()).toBe(false);
        expect(notification.open).toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(notification.open).not.toHaveBeenCalledWith(
            'データが更新されました',
            'OK',
        );
        expect(finalUpdateTime()).toBe(0);
        expect(notification.open).toHaveBeenCalledTimes(1);
    });

    it('他人の投稿後の取り直しが成功したら、更新できたと知らせ、最終更新時刻を進める', async () => {
        signal('{"type":"sighting"}');
        await jest.advanceTimersByTimeAsync(0);

        expect(isLoading()).toBe(false);
        expect(notification.open).toHaveBeenCalledWith(
            'データが更新されました',
            'OK',
        );
        expect(finalUpdateTime()).toBeGreaterThan(0);
        expect(notification.open).toHaveBeenCalledTimes(1);
        expect(notification.open).not.toHaveBeenCalledWith('更新中...', 'OK');
    });

    it('resync でも目撃を取り直すが、更新できたとは知らせない', async () => {
        service['fetchOperationSightingTimeCrossSections'].mockClear();

        resync$.next();
        await jest.advanceTimersByTimeAsync(0);

        expect(
            service['fetchOperationSightingTimeCrossSections'],
        ).toHaveBeenCalledTimes(1);
        expect(isLoading()).toBe(false);
        expect(finalUpdateTime()).toBeGreaterThan(0);
        expect(notification.open).not.toHaveBeenCalled();
    });

    it('自動更新が無効なら、resync で取り直さない', async () => {
        store.setIsEnableAutoReload(false);
        service['fetchOperationSightingTimeCrossSections'].mockClear();

        resync$.next();
        await jest.advanceTimersByTimeAsync(0);

        expect(
            service['fetchOperationSightingTimeCrossSections'],
        ).not.toHaveBeenCalled();
    });

    it('resync の取り直しが失敗したら、失敗を知らせる', async () => {
        service['fetchSightingHistories'].mockImplementation(fail);

        resync$.next();
        await jest.advanceTimersByTimeAsync(0);

        expect(isLoading()).toBe(false);
        expect(notification.open).toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(finalUpdateTime()).toBe(0);
    });

    it('timetable の合図でも目撃を取り直す', async () => {
        service['fetchOperationSightingTimeCrossSections'].mockClear();

        signal('{"type":"timetable"}');
        await jest.advanceTimersByTimeAsync(0);

        expect(
            service['fetchOperationSightingTimeCrossSections'],
        ).toHaveBeenCalledTimes(1);
    });

    it('合図が続けて来たら、前の取り直しが終わってから次を取る（古い応答が新しい断面を上書きしない）', async () => {
        const first = new Subject<void>();
        const crossSections =
            service['fetchOperationSightingTimeCrossSections'];
        crossSections.mockClear();
        crossSections
            .mockImplementationOnce(() => first)
            .mockImplementation(() => of(undefined));

        signal('{"type":"sighting"}');
        signal('{"type":"sighting"}');
        await jest.advanceTimersByTimeAsync(0);
        expect(crossSections).toHaveBeenCalledTimes(1);

        first.next();
        first.complete();
        await jest.advanceTimersByTimeAsync(0);
        expect(crossSections).toHaveBeenCalledTimes(2);
        expect(isLoading()).toBe(false);
    });

    it('前の取り直しが失敗しても、次の合図では取り直す', async () => {
        const crossSections =
            service['fetchOperationSightingTimeCrossSections'];
        crossSections.mockClear();
        crossSections.mockImplementationOnce(fail);

        signal('{"type":"sighting"}');
        await jest.advanceTimersByTimeAsync(0);
        signal('{"type":"sighting"}');
        await jest.advanceTimersByTimeAsync(0);

        expect(crossSections).toHaveBeenCalledTimes(2);
        expect(notification.open).toHaveBeenLastCalledWith(
            'データが更新されました',
            'OK',
        );
    });

    it('古い sendSighting の転送（{action}）では取り直さない', async () => {
        service['fetchOperationSightingTimeCrossSections'].mockClear();

        signal('{"action":"sendSighting","data":"{}"}');
        await jest.advanceTimersByTimeAsync(0);

        expect(
            service['fetchOperationSightingTimeCrossSections'],
        ).not.toHaveBeenCalled();
        expect(notification.open).not.toHaveBeenCalled();
    });
});

describe('OperationRealTimeComponent の目撃募集の札', () => {
    let fixture: ComponentFixture<OperationRealTimeComponent>;
    let store: InstanceType<typeof OperationRealTimeStore>;
    const isViewer = signal(false);

    const running = { current: {}, prev: null, next: null } as never;

    beforeEach(async () => {
        isViewer.set(false);
        const ok = () => jest.fn(() => of(undefined));
        const service = {
            fetchRoutes: ok(),
            fetchStations: ok(),
            fetchTripClasses: ok(),
            fetchCalendar: ok(),
            fetchOperations: ok(),
            fetchItineraryLinks: ok(),
            fetchFormations: ok(),
            fetchCurrentPositions: ok(),
            fetchOperationSightingTimeCrossSections: ok(),
            fetchFormationSightingTimeCrossSections: ok(),
            fetchSightingHistories: ok(),
            fetchCurrentPositionThatShouldUpdate: ok(),
        };
        await TestBed.configureTestingModule({
            imports: [OperationRealTimeComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                { provide: OperationRealTimeService, useValue: service },
                {
                    provide: SocketService,
                    useValue: { on: () => EMPTY, resync: () => EMPTY },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                { provide: UserState, useValue: { isViewer } },
                {
                    provide: OperationPostCardService,
                    useValue: { submitEvent$: EMPTY },
                },
            ],
        })
            .overrideComponent(OperationRealTimeComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        store = TestBed.inject(OperationRealTimeStore);
        store.setOperations([
            { operationNumber: '12K' },
            { operationNumber: '52K' },
            { operationNumber: '100' },
        ] as never);
        for (const operationNumber of ['12K', '52K']) {
            store.setCurrentPosition(operationNumber, running);
            store.setOperationSightingHistory(operationNumber, []);
        }
        store.setHistoriesFresh(true);
        fixture = TestBed.createComponent(OperationRealTimeComponent);
        fixture.detectChanges();
    });

    afterEach(() => fixture.destroy());

    const callOperations = () =>
        fixture.componentInstance
            .callOperations()
            .map((o) => o.operationNumber);
    const chip = () =>
        fixture.debugElement.query(
            By.css('app-operation-real-time-sighting-call'),
        );
    const chipInputs = () =>
        chip().properties as { count: number; active: boolean };
    const onlyNumbers = () => {
        const set = fixture.componentInstance.callOperationNumbers();
        return set === null ? null : [...set];
    };

    it('募集中の運用は絞り込み後の運用から選ぶ', () => {
        expect(callOperations()).toEqual(['12K', '52K']);

        store.setSelectedGroupNames(['5K群']);
        fixture.detectChanges();

        expect(callOperations()).toEqual(['52K']);
        expect(chipInputs().count).toBe(1);
    });

    it('今日の履歴を取れていない間は、在線と空の履歴があっても募集中の運用を出さない', () => {
        store.setHistoriesFresh(false);
        fixture.detectChanges();

        expect(callOperations()).toEqual([]);

        store.setHistoriesFresh(true);
        fixture.detectChanges();

        expect(callOperations()).toEqual(['12K', '52K']);
    });

    it('スマホでは札を画面の左下に浮かせ、件数と絞りの状態を渡す（行を足さない）', () => {
        const el = chip().nativeElement as HTMLElement;

        expect(chipInputs()).toEqual(
            expect.objectContaining({ count: 2, active: false }),
        );
        // 白い帯の行に入れない。後から現れても一覧を押し下げない（CLS）
        expect(el.className).toContain('!tw-fixed');
        expect(el.parentElement?.className ?? '').not.toContain('tw-bg-white');
        expect(
            (fixture.nativeElement as HTMLElement).querySelectorAll(
                'app-operation-real-time-sighting-call',
            ).length,
        ).toBe(1);
    });

    it('スマホで編成順のタブを開いている間は札を出さない（札が絞るのは運用順）', () => {
        fixture.componentInstance.onMobileTabChange(1);
        fixture.detectChanges();
        expect(chip()).toBeNull();

        fixture.componentInstance.onMobileTabChange(0);
        fixture.detectChanges();
        expect(chip()).not.toBeNull();
    });

    it('0 件なら札を描かない', () => {
        store.setHistoriesFresh(false);
        fixture.detectChanges();

        expect(chip()).toBeNull();
    });

    it('viewer には札を出さない（絞りも効かない）', () => {
        fixture.componentInstance.onToggleCallFilter();
        fixture.detectChanges();
        expect(onlyNumbers()).toEqual(['12K', '52K']);

        isViewer.set(true);
        fixture.detectChanges();

        expect(chip()).toBeNull();
        expect(fixture.componentInstance.showCallChip()).toBe(false);
        expect(onlyNumbers()).toBeNull();
    });

    it('札を押すと運用順が募集中だけに絞られ、もう一度押すと解ける', () => {
        expect(onlyNumbers()).toBeNull();

        chip().triggerEventHandler('toggled', undefined);
        fixture.detectChanges();

        expect(chipInputs().active).toBe(true);
        expect(onlyNumbers()).toEqual(['12K', '52K']);

        chip().triggerEventHandler('toggled', undefined);
        fixture.detectChanges();

        expect(chipInputs().active).toBe(false);
        expect(onlyNumbers()).toBeNull();
    });

    it('絞り中に募集中が入れ替わっても 1 件以上あるうちは絞りを解かない', () => {
        fixture.componentInstance.onToggleCallFilter();
        fixture.detectChanges();

        // 毎分の更新で在線と履歴が書き換わり、募集中の顔ぶれが変わる
        store.setOperationSightingHistory('12K', [{}] as never);
        fixture.detectChanges();

        expect(callOperations()).toEqual(['52K']);
        expect(fixture.componentInstance.callOnly()).toBe(true);
        expect(onlyNumbers()).toEqual(['52K']);
    });

    it('絞り中に募集中が 0 件になると絞りを解き、1 件に戻っても絞りは戻らない', () => {
        fixture.componentInstance.onToggleCallFilter();
        fixture.detectChanges();
        expect(fixture.componentInstance.callOnly()).toBe(true);

        store.setHistoriesFresh(false);
        fixture.detectChanges();

        expect(fixture.componentInstance.callOnly()).toBe(false);
        expect(onlyNumbers()).toBeNull();

        store.setHistoriesFresh(true);
        fixture.detectChanges();

        expect(callOperations().length).toBeGreaterThan(0);
        expect(fixture.componentInstance.callOnly()).toBe(false);
        expect(onlyNumbers()).toBeNull();
    });
});

describe('OperationRealTimeComponent の圏外の保存', () => {
    let fixture: ComponentFixture<OperationRealTimeComponent>;
    let service: Record<string, jest.Mock>;
    let notification: { open: jest.Mock };
    let submit$: Subject<void>;
    const save = jest.fn(() => Promise.resolve());
    const restore = jest.fn();

    let store: InstanceType<typeof OperationRealTimeStore>;
    const isLoading = () => store.isLoading();
    const finalUpdateTime = () => store.finalUpdateTime();
    // 次のタスクで失敗する取得。すぐ失敗させると「処理されない拒否」と見なされ、
    // ComponentFixture が投げ直してしまう
    const failLater = () =>
        timer(0).pipe(switchMap(() => throwError(() => new Error('offline'))));

    const savedAt = 1_700_000_000_000;
    const saved: OperationRealTimeSnapshot = {
        routes: [{ routeId: 'saved-route' }] as never,
        agencyOrder: ['saved-agency'],
        stations: [{ stationId: 'saved-station' }] as never,
        tripClasses: [{ tripClassId: 'saved-class' }] as never,
        calendar: { calendarId: 'saved-calendar' } as never,
        operations: [{ operationId: 'saved-operation' }] as never,
        itineraryLinks: [{ operationItineraryLinkId: 'saved-link' }] as never,
        formations: [{ formationId: 'saved-formation' }] as never,
        operationSightingTimeCrossSections: { '1': { a: 1 } } as never,
        formationSightingTimeCrossSections: { '2': { a: 2 } } as never,
        operationSightingHistories: { '3': [] },
        formationSightingHistories: { '4': [] },
        currentPositions: { '5': { prev: null } } as never,
    };
    const restoreSaved = async (params: {
        apply: (data: OperationRealTimeSnapshot, savedAt: number) => void;
    }) => {
        params.apply(saved, savedAt);
        return { data: saved, savedAt };
    };

    const create = async () => {
        fixture = TestBed.createComponent(OperationRealTimeComponent);
        fixture.detectChanges();
        // 開いたときの fetchData() を終わらせる
        await jest.advanceTimersByTimeAsync(0);
        await jest.advanceTimersByTimeAsync(0);
    };

    beforeEach(async () => {
        jest.useFakeTimers();
        save.mockClear();
        restore.mockReset();
        const ok = () => jest.fn(() => of(undefined));
        service = {
            fetchRoutes: ok(),
            fetchStations: ok(),
            fetchTripClasses: ok(),
            fetchCalendar: ok(),
            fetchOperations: ok(),
            fetchItineraryLinks: ok(),
            fetchFormations: ok(),
            fetchCurrentPositions: ok(),
            fetchOperationSightingTimeCrossSections: ok(),
            fetchFormationSightingTimeCrossSections: ok(),
            fetchSightingHistories: ok(),
            fetchCurrentPositionThatShouldUpdate: ok(),
        };
        notification = { open: jest.fn() };
        submit$ = new Subject<void>();

        await TestBed.configureTestingModule({
            imports: [OperationRealTimeComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                { provide: OperationRealTimeService, useValue: service },
                {
                    provide: SocketService,
                    useValue: { on: () => EMPTY, resync: () => EMPTY },
                },
                { provide: NotificationService, useValue: notification },
                {
                    provide: OperationPostCardService,
                    useValue: { submitEvent$: submit$ },
                },
                { provide: OfflineSnapshots, useValue: { save, restore } },
            ],
        })
            .overrideComponent(OperationRealTimeComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        store = TestBed.inject(OperationRealTimeStore);
        store.resetLoading();
        // 前のテストの取得・復元が「取得済みの中身」として残らないように
        store.resetHasFetched();
        store.setIsEnableAutoReload(true);
    });

    afterEach(() => {
        fixture.destroy();
        jest.useRealTimers();
    });

    it('成功したら条件と中身を保存する', async () => {
        store.setRoutes(saved.routes);
        store.setCurrentPosition('5', {
            prev: null,
        } as never);

        await create();

        expect(save).toHaveBeenCalledTimes(1);
        const [params] = save.mock.calls[0] as unknown as [
            {
                key: string;
                conditions: unknown;
                data: OperationRealTimeSnapshot;
            },
        ];
        expect(params.key).toBe('OperationRealTime');
        expect(params.conditions).toEqual({});
        expect(params.data.routes).toEqual(saved.routes);
        expect(params.data.currentPositions['5']).toEqual({ prev: null });
        expect(Object.keys(params.data).sort()).toEqual(
            Object.keys(saved).sort(),
        );
        expect(restore).not.toHaveBeenCalled();
    });

    it('取得が 1 本でも失敗したら保存しない', async () => {
        service['fetchSightingHistories'].mockImplementation(failLater);
        restore.mockResolvedValue(null);

        await create();

        expect(save).not.toHaveBeenCalled();
    });

    it('前後の運用の取得だけ失敗したら保存しない（戻しも失敗の通知もしない）', async () => {
        service['fetchItineraryLinks'].mockImplementation(() =>
            of({ failed: true }),
        );

        await create();

        expect(save).not.toHaveBeenCalled();
        expect(restore).not.toHaveBeenCalled();
        expect(notification.open).not.toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(isLoading()).toBe(false);
    });

    it('前後の運用の取得だけ失敗したら、凡例の下に「一部取れませんでした」を出す', async () => {
        service['fetchItineraryLinks'].mockImplementation(() =>
            of({ failed: true }),
        );

        await create();
        fixture.detectChanges();

        expect(store.partialFailure()).toBe(true);
        // 帯の中身は共通部品の spec で確かめる（ここは部品が置かれているかだけ）
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-partial-failure-notice',
            ),
        ).not.toBeNull();
    });

    it('全部取れたら「一部取れませんでした」を出さない', async () => {
        await create();
        fixture.detectChanges();

        expect(store.partialFailure()).toBe(false);
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-partial-failure-notice',
            ),
        ).toBeNull();
    });

    it('失敗したら保存した中身を戻し、最終更新に保存した時刻を出し、失敗の通知は出さない', async () => {
        service['fetchCalendar'].mockImplementation(failLater);
        restore.mockImplementation(restoreSaved);

        await create();

        expect(restore).toHaveBeenCalledTimes(1);
        expect(restore.mock.calls[0][0].key).toBe('OperationRealTime');
        expect(restore.mock.calls[0][0].conditions).toEqual({});
        expect(store.routes()).toEqual(saved.routes);
        expect(store.calendar()).toEqual(saved.calendar);
        expect(store.formations()).toEqual(saved.formations);
        expect(finalUpdateTime()).toBe(Math.floor(savedAt / 1000));
        expect(store.hasFetchedOperations()).toBe(true);
        expect(store.hasFetchedFormations()).toBe(true);
        expect(notification.open).not.toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(isLoading()).toBe(false);
        expect(save).not.toHaveBeenCalled();
    });

    describe('取得の順番（依存の 3 波）', () => {
        const WAVE1 = [
            'fetchRoutes',
            'fetchStations',
            'fetchTripClasses',
            'fetchCalendar',
            'fetchFormations',
        ];
        const WAVE2 = ['fetchOperations', 'fetchItineraryLinks'];
        const WAVE3 = [
            'fetchCurrentPositions',
            'fetchOperationSightingTimeCrossSections',
            'fetchFormationSightingTimeCrossSections',
            'fetchSightingHistories',
        ];
        let pending: Record<string, Subject<unknown>>;

        const hold = (names: string[]) => {
            for (const name of names) {
                pending[name] = new Subject<unknown>();
                service[name].mockImplementation(() => pending[name]);
            }
        };
        const finish = async (name: string, value: unknown = undefined) => {
            pending[name].next(value);
            pending[name].complete();
            await jest.advanceTimersByTimeAsync(0);
        };
        const called = (names: string[]) =>
            names.filter((name) => service[name].mock.calls.length > 0);

        beforeEach(() => {
            pending = {};
            hold([...WAVE1, ...WAVE2, ...WAVE3]);
        });

        it('互いに依存しない 5 本を同時に投げ、ダイヤの後に運用を、運用と編成の後に断面と現在位置を投げる', async () => {
            await create();
            expect(called(WAVE1)).toEqual(WAVE1);
            expect(called([...WAVE2, ...WAVE3])).toEqual([]);

            for (const name of WAVE1) await finish(name);
            expect(called(WAVE2)).toEqual(WAVE2);
            expect(called(WAVE3)).toEqual([]);

            await finish('fetchOperations');
            await finish('fetchItineraryLinks', { failed: false });
            expect(called(WAVE3)).toEqual(WAVE3);

            for (const name of WAVE3) await finish(name);
            expect(save).toHaveBeenCalledTimes(1);
            expect(isLoading()).toBe(false);
        });

        it('同じ波の 1 本が失敗しても、残りが終わるまで保存した中身に戻さず、次の波は投げない', async () => {
            restore.mockImplementation(restoreSaved);
            await create();

            pending['fetchCalendar'].error(new Error('offline'));
            await jest.advanceTimersByTimeAsync(0);
            for (const name of [
                'fetchRoutes',
                'fetchStations',
                'fetchTripClasses',
            ])
                await finish(name);
            expect(restore).not.toHaveBeenCalled();

            await finish('fetchFormations');
            expect(restore).toHaveBeenCalledTimes(1);
            expect(called([...WAVE2, ...WAVE3])).toEqual([]);
            expect(isLoading()).toBe(false);
        });
    });

    it('取得済みの中身があるときは、失敗しても保存した中身に戻さず、今の失敗の文言を出す', async () => {
        // 前の訪問や自動更新で、今の中身の方が新しい
        const freshRoutes = [{ routeId: 'fresh-route' }] as never;
        store.setRoutes(freshRoutes);
        store.setOperations([]);
        service['fetchCalendar'].mockImplementation(failLater);
        restore.mockImplementation(restoreSaved);

        await create();

        expect(restore).not.toHaveBeenCalled();
        expect(store.routes()).toBe(freshRoutes);
        expect(notification.open).toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(isLoading()).toBe(false);
    });

    it('戻せなかったら、今の失敗の文言を出す', async () => {
        service['fetchCalendar'].mockImplementation(failLater);
        restore.mockResolvedValue(null);

        await create();

        expect(notification.open).toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(isLoading()).toBe(false);
    });

    it('戻す処理が壊れていても、読み込み中を解いて今の失敗の文言を出す', async () => {
        service['fetchCalendar'].mockImplementation(failLater);
        restore.mockRejectedValue(new Error('broken snapshot'));

        await create();

        expect(notification.open).toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
        expect(isLoading()).toBe(false);
    });

    it('自動更新の取得が失敗しても戻さず知らせない', async () => {
        await create();
        restore.mockClear();
        save.mockClear();
        notification.open.mockClear();
        service['fetchCurrentPositionThatShouldUpdate'].mockImplementation(
            failLater,
        );

        await jest.advanceTimersByTimeAsync(3000);

        expect(
            service['fetchCurrentPositionThatShouldUpdate'],
        ).toHaveBeenCalled();
        expect(restore).not.toHaveBeenCalled();
        expect(save).not.toHaveBeenCalled();
        expect(notification.open).not.toHaveBeenCalled();
    });

    it('投稿後の取り直しが失敗しても戻さない', async () => {
        await create();
        restore.mockClear();
        notification.open.mockClear();
        service['fetchSightingHistories'].mockImplementation(failLater);

        submit$.next();
        await jest.advanceTimersByTimeAsync(0);
        await jest.advanceTimersByTimeAsync(0);

        expect(restore).not.toHaveBeenCalled();
        expect(notification.open).toHaveBeenCalledWith(
            'データを読み込めませんでした',
            'OK',
        );
    });
});

describe('OperationRealTimeComponent の操作帯の要約（ストアの並べ替え・旧い群名の読み替え）', () => {
    let fixture: ComponentFixture<OperationRealTimeComponent>;
    let store: InstanceType<typeof OperationRealTimeStore>;

    beforeEach(async () => {
        const ok = () => jest.fn(() => of(undefined));
        await TestBed.configureTestingModule({
            imports: [OperationRealTimeComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                {
                    provide: OperationRealTimeService,
                    useValue: {
                        fetchRoutes: ok(),
                        fetchStations: ok(),
                        fetchTripClasses: ok(),
                        fetchCalendar: ok(),
                        fetchOperations: ok(),
                        fetchItineraryLinks: ok(),
                        fetchFormations: ok(),
                        fetchCurrentPositions: ok(),
                        fetchOperationSightingTimeCrossSections: ok(),
                        fetchFormationSightingTimeCrossSections: ok(),
                        fetchSightingHistories: ok(),
                        fetchCurrentPositionThatShouldUpdate: ok(),
                    },
                },
                {
                    provide: SocketService,
                    useValue: { on: () => EMPTY, resync: () => EMPTY },
                },
                { provide: NotificationService, useValue: { open: () => {} } },
                {
                    provide: OperationPostCardService,
                    useValue: { submitEvent$: EMPTY },
                },
                {
                    provide: OfflineSnapshots,
                    useValue: { save: jest.fn(), restore: jest.fn() },
                },
            ],
        })
            .overrideComponent(OperationRealTimeComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        store = TestBed.inject(OperationRealTimeStore);
        fixture = TestBed.createComponent(OperationRealTimeComponent);
        fixture.detectChanges();
    });

    afterEach(() => fixture.destroy());

    it('何も選んでいなければ、絞り込み中にならない', () => {
        expect(fixture.componentInstance.filterActive()).toBe(false);
    });

    it('総数は、休車の 100 を除いた運用の数', () => {
        store.setOperations([
            { operationId: 'op-12', operationNumber: '12' },
            { operationId: 'op-100', operationNumber: '100' },
            { operationId: 'op-51', operationNumber: '51' },
        ] as never);
        store.setSelectedGroupNames(['1群']);

        expect(
            summaryPartsText(fixture.componentInstance.bandSummary()),
        ).toContain('1/2 運用');
    });

    it('2026-10-06 より前に保存した群名は、今の名前にして要約に出す', () => {
        store.setOperations([
            { operationId: 'op-12', operationNumber: '12' },
        ] as never);
        store.setSelectedGroupNames(['3G群']);

        expect(fixture.componentInstance.filterActive()).toBe(true);
        const text = summaryPartsText(fixture.componentInstance.bandSummary());
        expect(text).toContain('G群（目黒線）');
        expect(text).not.toContain('3G群');
    });
});

describe('OperationRealTimeComponent をサーバーで描くとき', () => {
    it('中身を取らず、引き継がない', async () => {
        const fetchRoutes = jest.fn(() => of(undefined));
        await TestBed.configureTestingModule({
            imports: [OperationRealTimeComponent],
            providers: [
                provideRouter([]),
                deviceStorageStub,
                { provide: PLATFORM_ID, useValue: 'server' },
                {
                    provide: OperationRealTimeService,
                    useValue: { fetchRoutes },
                },
                {
                    provide: SocketService,
                    useValue: {
                        on: () => new Subject(),
                        resync: () => EMPTY,
                    },
                },
                { provide: NotificationService, useValue: { open: jest.fn() } },
                {
                    provide: OperationPostCardService,
                    useValue: { submitEvent$: new Subject<void>() },
                },
            ],
        })
            .overrideComponent(OperationRealTimeComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        const fixture = TestBed.createComponent(OperationRealTimeComponent);

        expect(fetchRoutes).not.toHaveBeenCalled();
        expect(fixture.nativeElement).toHaveAttribute('ngskiphydration');
    });
});
