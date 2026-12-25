import '@testing-library/jest-dom';
import {
    computed,
    PLATFORM_ID,
    Provider,
    signal,
    WritableSignal,
} from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { patchState } from '@ngrx/signals';
import { unprotected } from '@ngrx/signals/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { DeviceStorage } from 'src/app/core/storage/device-storage';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { TodaysListsRefresher } from 'src/app/global-states/todays-lists-refresher';
import { RouteDetailsDto } from 'src/app/libs/route/usecase/dtos/route-details.dto';
import { TripBlockDetailsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { PickableTrain } from './pickable-train.interface';
import { TrainPickerComponent } from './train-picker.component';
import { TrainPickerStore } from './train-picker.store';

const TRAIN: PickableTrain = {
    tripId: 't1',
    direction: 'inbound',
    time: new Date(),
    displayTime: '7:12',
    isArrivalOnly: false,
    isPast: false,
    tripNumber: '101K',
    tripClassName: '各停',
    tripClassColor: '#123456',
    destinationName: '横浜',
    operationNumber: '1001',
    operationId: 'op1',
};

jest.mock('./build-pickable-trains.util', () => ({
    buildPickableTrains: jest.fn(),
}));
import { buildPickableTrains } from './build-pickable-trains.util';

describe('TrainPickerComponent', () => {
    let fixture: ComponentFixture<TrainPickerComponent>;
    let findMany: jest.Mock<Observable<unknown>>;
    let routes: RouteDetailsDto[];
    let calendarIdSignal: WritableSignal<string | null>;
    const blocks = [{ trips: [] }] as unknown as TripBlockDetailsDto[];

    const setup = (
        calendarId: string | null = 'cal-1',
        extraProviders: Provider[] = [],
    ) => {
        calendarIdSignal = signal(calendarId);
        TestBed.configureTestingModule({
            imports: [TrainPickerComponent, NoopAnimationsModule],
            providers: [
                ...extraProviders,
                provideRouter([]),
                { provide: PLATFORM_ID, useValue: 'browser' },
                {
                    provide: DeviceStorage,
                    useValue: {
                        getItem: jest.fn().mockResolvedValue(null),
                        setItem: jest.fn().mockResolvedValue(undefined),
                    },
                },
                {
                    provide: TodaysCalendarListState,
                    useValue: {
                        activeCalendarIds: computed(() =>
                            calendarIdSignal()
                                ? [calendarIdSignal() as string]
                                : [],
                        ),
                        isForToday: () => true,
                    },
                },
                {
                    provide: RouteStationListState,
                    useValue: { routeStations: signal(routes) },
                },
                {
                    provide: AgencyListState,
                    useValue: { agencies: signal([]) },
                },
                {
                    provide: TripBlockService,
                    useValue: { findManyByCalendarIds: findMany },
                },
                {
                    provide: TripClassService,
                    useValue: { findMany: () => of([]) },
                },
            ],
        });
        const store = TestBed.inject(TrainPickerStore);
        fixture = TestBed.createComponent(TrainPickerComponent);
        return store;
    };

    beforeEach(() => {
        routes = [];
        findMany = jest.fn(() => of([...blocks, ...blocks]));
        (buildPickableTrains as jest.Mock).mockReset();
        (buildPickableTrains as jest.Mock).mockReturnValue([TRAIN]);
    });

    it('駅が未選択なら案内文が出て、一覧は無い', async () => {
        setup();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.nativeElement).toHaveTextContent(/駅を選択してください/);
        expect(
            fixture.nativeElement.querySelector('[data-train-row]'),
        ).toBeNull();
    });

    it('行を押すと picked がその列車で出る', async () => {
        const store = setup();
        patchState(unprotected(store), { stationId: 'st-1' });
        const picked = jest.fn();
        fixture.componentInstance.picked.subscribe(picked);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const row: HTMLButtonElement =
            fixture.nativeElement.querySelector('[data-train-row]');
        expect(row).toHaveTextContent(/7:12/);
        expect(row).toHaveTextContent(/101K/);
        expect(row).toHaveTextContent(/横浜/);
        expect(row).toHaveTextContent(/1001/);
        row.click();

        expect(picked).toHaveBeenCalledWith(TRAIN);
    });

    it('戻るで cancelled が出る', async () => {
        setup();
        const cancelled = jest.fn();
        fixture.componentInstance.cancelled.subscribe(cancelled);
        fixture.detectChanges();
        await fixture.whenStable();

        fixture.nativeElement.querySelector('[data-back]').click();

        expect(cancelled).toHaveBeenCalled();
    });

    it('取得に失敗したら読み込めない旨と再読み込みボタンが出て、押すと取り直す', async () => {
        findMany.mockReturnValueOnce(throwError(() => new Error('x')));
        const store = setup();
        patchState(unprotected(store), { stationId: 'st-1' });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.nativeElement).toHaveTextContent(
            /列車を読み込めませんでした/,
        );
        fixture.nativeElement.querySelector('[data-reload] button').click();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(findMany).toHaveBeenCalledTimes(2);
        expect(fixture.nativeElement).not.toHaveTextContent(
            /列車を読み込めませんでした/,
        );
    });

    it('該当 0 本なら、その旨ともっと前・もっと後を出す', async () => {
        (buildPickableTrains as jest.Mock).mockReturnValue([]);
        const store = setup();
        patchState(unprotected(store), { stationId: 'st-1' });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.nativeElement).toHaveTextContent(
            /この時間帯に選択できる列車がありません/,
        );
        fixture.nativeElement.querySelector('[data-widen-before]').click();
        expect(store.minutesBefore()).toBe(20);
    });

    it('今日のダイヤが無ければ取得失敗として扱う', async () => {
        setup(null);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.nativeElement).toHaveTextContent(
            /列車を読み込めませんでした/,
        );
    });

    it('一覧が古ければ引き直してから、その今日のダイヤの ID で列車を取る', async () => {
        const refreshIfStale = jest.fn(async () => {
            calendarIdSignal.set('cal-new');
            return true;
        });
        setup('cal-old', [
            {
                provide: TodaysListsRefresher,
                useValue: { isStale: () => true, refreshIfStale },
            },
        ]);
        fixture.detectChanges();
        await fixture.whenStable();

        expect(refreshIfStale).toHaveBeenCalled();
        expect(findMany).toHaveBeenCalledWith(
            expect.objectContaining({ calendarIds: ['cal-new'] }),
        );
    });

    it('一覧を引き直せなかったら、古いダイヤで列車を取らず読み込み失敗の表示にする', async () => {
        const refreshIfStale = jest.fn(async () => false);
        setup('cal-old', [
            {
                provide: TodaysListsRefresher,
                useValue: { isStale: () => true, refreshIfStale },
            },
        ]);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(findMany).not.toHaveBeenCalled();
        expect(fixture.nativeElement).toHaveTextContent(
            /列車を読み込めませんでした/,
        );
        expect(
            fixture.nativeElement.querySelector('[data-reload]'),
        ).not.toBeNull();
    });

    it('方向のトグルを押すとストアの方向が変わる', async () => {
        const store = setup();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const inbound = Array.from(
            fixture.nativeElement.querySelectorAll('mat-button-toggle button'),
        ).find((b) => (b as HTMLElement).textContent?.includes('上り'));
        (inbound as HTMLButtonElement).click();

        expect(store.direction()).toBe('inbound');
    });

    it('過ぎた行は薄い色で data-past が true、過ぎていない行はそうでない', async () => {
        (buildPickableTrains as jest.Mock).mockReturnValue([
            { ...TRAIN, tripId: 'past', isPast: true },
            { ...TRAIN, tripId: 'future', isPast: false },
        ]);
        const store = setup();
        patchState(unprotected(store), { stationId: 'st-1' });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const [past, future] = Array.from(
            fixture.nativeElement.querySelectorAll('[data-train-row]'),
        ) as HTMLElement[];
        expect(past.dataset['past']).toBe('true');
        expect(past).toHaveClass('tw-text-muted');
        expect(future.dataset['past']).toBe('false');
        expect(future).not.toHaveClass('tw-text-muted');
    });

    it('着だけの列車は時刻に「着」が付く', async () => {
        (buildPickableTrains as jest.Mock).mockReturnValue([
            { ...TRAIN, isArrivalOnly: true },
        ]);
        const store = setup();
        patchState(unprotected(store), { stationId: 'st-1' });
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(
            fixture.nativeElement.querySelector('[data-train-row]'),
        ).toHaveTextContent(/7:12着/);
    });

    it('駅を選ぶ前でも、駅名の選択肢が 1 回目のタップの前から描かれている', async () => {
        routes = [
            {
                routeId: 'r1',
                agencyId: 'a1',
                routeName: '本線',
                routeStationLists: [
                    { station: { stationId: 's1', stationName: '横浜' } },
                    { station: { stationId: 's2', stationName: '西谷' } },
                ],
            },
        ] as unknown as RouteDetailsDto[];
        setup();
        fixture.detectChanges();

        const select: MatSelect = fixture.debugElement.query(
            By.directive(MatSelect),
        ).componentInstance;
        expect(select.options.length).toBe(2);
    });

    it('設定を戻し終えるまでは、駅を選んでくださいを出さない', async () => {
        setup();
        const store = TestBed.inject(TrainPickerStore);
        patchState(unprotected(store), { stationId: null });
        fixture.detectChanges();
        // 戻し終える前（getItem は未解決のまま）
        expect(fixture.nativeElement).not.toHaveTextContent(
            /駅を選択してください/,
        );

        await fixture.whenStable();
        fixture.detectChanges();

        expect(fixture.nativeElement).toHaveTextContent(/駅を選択してください/);
    });

    describe('一覧のスクロール', () => {
        const rowTops = (): jest.SpyInstance =>
            jest
                .spyOn(HTMLElement.prototype, 'offsetTop', 'get')
                .mockImplementation(function (this: HTMLElement) {
                    return this.hasAttribute('data-train-row') ? 120 : 0;
                });

        afterEach(() => jest.restoreAllMocks());

        const list = (): HTMLElement =>
            fixture.nativeElement.querySelector('.tw-overflow-y-auto');

        const render = async (): Promise<void> => {
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
            await fixture.whenStable();
        };

        it('最初に出したとき、最初の過ぎていない行へ一覧の枠の中だけで動かす', async () => {
            rowTops();
            const store = setup();
            patchState(unprotected(store), { stationId: 'st-1' });

            await render();

            expect(list().scrollTop).toBe(120);
        });

        it('もっと前で窓を広げても動かさない', async () => {
            rowTops();
            const store = setup();
            patchState(unprotected(store), { stationId: 'st-1' });
            await render();
            list().scrollTop = 7;

            store.widenBefore();
            (buildPickableTrains as jest.Mock).mockReturnValue([TRAIN, TRAIN]);
            await render();

            expect(list().scrollTop).toBe(7);
        });

        it('同じ駅・方向で引き直しても、一覧のスクロール位置を 0 に戻さない', async () => {
            rowTops();
            const store = setup();
            patchState(unprotected(store), { stationId: 'st-1' });
            await render();
            list().scrollTop = 7;

            const pending = new Subject<unknown[]>();
            findMany.mockReturnValueOnce(pending);
            const reloading = fixture.componentInstance.reload();
            fixture.detectChanges();
            // 読み込み中は一覧の枠が無い
            expect(list()).toBeNull();
            pending.next([...blocks, ...blocks]);
            pending.complete();
            await reloading;
            await render();

            expect(list().scrollTop).toBe(7);
        });

        it('駅を変えたら動かす', async () => {
            rowTops();
            const store = setup();
            patchState(unprotected(store), { stationId: 'st-1' });
            await render();
            list().scrollTop = 7;

            store.setStationId('st-2');
            await render();

            expect(list().scrollTop).toBe(120);
        });
    });
});
