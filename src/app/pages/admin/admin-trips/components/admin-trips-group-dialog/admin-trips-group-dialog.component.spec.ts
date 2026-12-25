import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { ErrorHandlerService } from 'src/app/core/services/error-handler.service';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { TripSummaryDto } from 'src/app/libs/trip-block/usecase/dtos/trip-summary.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { LoadingService } from 'src/app/shared/loading/loading.service';
import { AdminTripsGroupDialogComponent } from './admin-trips-group-dialog.component';

function trip(
    tripNumber: string,
    overrides: Partial<TripSummaryDto> = {},
): TripSummaryDto {
    return {
        tripId: `id-${tripNumber}`,
        tripNumber,
        tripBlockId: `block-${tripNumber}`,
        calendarId: 'c1',
        tripDirection: 0,
        tripClassId: 'class-1',
        tripClassName: '各停',
        tripClassColor: '#123456',
        firstStationId: 's1',
        firstDays: 1,
        firstTime: '21:40:00',
        lastStationId: 's2',
        lastDays: 1,
        lastTime: '22:35:00',
        operationIds: [],
        stationDays: null,
        stationTime: null,
        groupSize: 3,
        ...overrides,
    };
}

describe('AdminTripsGroupDialogComponent', () => {
    let fixture: ComponentFixture<AdminTripsGroupDialogComponent>;
    let el: HTMLElement;
    const base = trip('B2216K', { tripBlockId: 'bb' });
    const member = trip('A2016K', { tripBlockId: 'bb' });
    const other = trip('6609', { tripBlockId: 'bb' });
    const outsider1 = trip('7001');
    const outsider2 = trip('7002');
    const dialogRef = { close: jest.fn() };
    const service = {
        findTripSummaries: jest.fn(),
        findTripSummariesByTripBlockId: jest.fn(),
        addTripToTripBlock: jest.fn(),
        deleteTripFromTripBlock: jest.fn(),
    };
    const confirm = { open: jest.fn() };
    const notification = { open: jest.fn() };
    const errorHandler = { handleError: jest.fn() };
    const loading = { open: jest.fn(), close: jest.fn() };

    const prev = trip('3001', {
        firstStationId: 's3',
        firstTime: '21:00:00',
        lastStationId: 's1',
        lastTime: '21:38:00',
    });
    const next = trip('3002', {
        firstStationId: 's2',
        firstTime: '22:36:00',
        lastStationId: 's3',
        lastTime: '23:10:00',
    });
    const nextSame = trip('3003', {
        firstStationId: 's2',
        firstTime: '22:35:00',
        lastStationId: 's3',
        lastTime: '23:20:00',
    });

    async function setup(): Promise<void> {
        jest.resetAllMocks();
        service.findTripSummaries.mockReturnValue(
            of([base, member, prev, next, nextSame]),
        );
        service.findTripSummariesByTripBlockId.mockReturnValue(
            of([member, base, other]),
        );
        confirm.open.mockReturnValue({ afterClosed: () => of(true) });
        await TestBed.configureTestingModule({
            imports: [AdminTripsGroupDialogComponent, NoopAnimationsModule],
            providers: [
                {
                    provide: MAT_DIALOG_DATA,
                    useValue: {
                        trip: base,
                        candidates: [base, member, other, outsider1, outsider2],
                    },
                },
                { provide: MatDialogRef, useValue: dialogRef },
                { provide: TripBlockService, useValue: service },
                { provide: ConfirmDialogService, useValue: confirm },
                { provide: NotificationService, useValue: notification },
                { provide: ErrorHandlerService, useValue: errorHandler },
                { provide: LoadingService, useValue: loading },
                {
                    provide: RouteStationListState,
                    useValue: {
                        stations: () => [
                            { stationId: 's1', stationName: '目黒' },
                            { stationId: 's2', stationName: '海老名' },
                            { stationId: 's3', stationName: '大和' },
                        ],
                    },
                },
            ],
        }).compileComponents();
        fixture = TestBed.createComponent(AdminTripsGroupDialogComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        el = fixture.nativeElement;
    }

    const rows = () =>
        Array.from(el.querySelectorAll('[data-testid="group-row"]'));

    beforeEach(setup);

    it('題は「番号 のグループ」で、一覧の上に「グループの列車」の見出しを出す', () => {
        expect(
            el
                .querySelector('[data-testid="group-title"]')
                ?.textContent?.trim(),
        ).toBe('B2216K のグループ');
        const headings = Array.from(el.querySelectorAll('h3')).map((h) =>
            h.textContent?.trim(),
        );
        expect(headings[0]).toBe('グループの列車');
    });

    it('行に運用番号の札を運用ごとに出す', async () => {
        const withOps = trip('B2216K', {
            tripBlockId: 'bb',
            operationIds: ['op1', 'op2', 'unknown'],
        });
        TestBed.resetTestingModule();
        service.findTripSummariesByTripBlockId.mockReturnValue(of([withOps]));
        service.findTripSummaries.mockReturnValue(of([withOps]));
        await TestBed.configureTestingModule({
            imports: [AdminTripsGroupDialogComponent, NoopAnimationsModule],
            providers: [
                {
                    provide: MAT_DIALOG_DATA,
                    useValue: {
                        trip: withOps,
                        candidates: [withOps],
                        operationNumbers: { op1: '51K', op2: '52K' },
                    },
                },
                { provide: MatDialogRef, useValue: dialogRef },
                { provide: TripBlockService, useValue: service },
                { provide: ConfirmDialogService, useValue: confirm },
                { provide: NotificationService, useValue: notification },
                { provide: ErrorHandlerService, useValue: errorHandler },
                { provide: LoadingService, useValue: loading },
                {
                    provide: RouteStationListState,
                    useValue: { stations: () => [] },
                },
            ],
        }).compileComponents();
        fixture = TestBed.createComponent(AdminTripsGroupDialogComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        const tags = Array.from(
            fixture.nativeElement.querySelectorAll(
                '[data-testid="group-row"] app-operation-number-tag',
            ),
        ).map((t) => (t as HTMLElement).textContent?.trim());
        expect(tags).toEqual(['51K', '52K']);
    });

    it('開いた列車を先頭に「この列車」と出し、その行には除外のボタンを出さない', () => {
        expect(service.findTripSummariesByTripBlockId).toHaveBeenCalledWith(
            'bb',
            { forceReload: false },
        );
        expect(rows().map((r) => r.getAttribute('data-trip-id'))).toEqual([
            base.tripId,
            member.tripId,
            other.tripId,
        ]);
        expect(rows()[0]).toHaveTextContent(/この列車/);
        expect(rows()[0]).toHaveTextContent(/目黒\s*21:40/);
        expect(
            rows()[0].querySelector('[data-testid="group-remove"]'),
        ).toBeNull();
        expect(
            rows()[1].querySelector('[data-testid="group-remove"]'),
        ).not.toBeNull();
    });

    it('除外は確認の文言を出し、holdAsAnotherTripBlock 付きで消して取り直す', async () => {
        service.deleteTripFromTripBlock.mockReturnValue(of(null));
        service.findTripSummariesByTripBlockId.mockReturnValue(
            of([base, other]),
        );
        (
            rows()[1].querySelector(
                '[data-testid="group-remove"]',
            ) as HTMLButtonElement
        ).click();
        await fixture.whenStable();
        fixture.detectChanges();

        const config = confirm.open.mock.calls[0][0];
        expect(config.data.title).toBe('グループから除外する');
        expect(config.data.html).toBe(
            '<p>A2016K列車をB2216K列車が所属するグループから除外しますか？</p>',
        );
        expect(service.deleteTripFromTripBlock).toHaveBeenCalledWith('bb', {
            tripId: member.tripId,
            holdAsAnotherTripBlock: true,
        });
        expect(service.findTripSummariesByTripBlockId).toHaveBeenLastCalledWith(
            'bb',
            { forceReload: true },
        );
        expect(rows()).toHaveLength(2);
        expect(notification.open).toHaveBeenCalledWith(
            'グループから除外しました',
            'OK',
        );
    });

    it('除外に失敗したら通知し、一覧はそのまま', async () => {
        service.deleteTripFromTripBlock.mockReturnValue(
            throwError(() => new Error('x')),
        );
        (
            rows()[1].querySelector(
                '[data-testid="group-remove"]',
            ) as HTMLButtonElement
        ).click();
        await fixture.whenStable();
        fixture.detectChanges();

        expect(notification.open).toHaveBeenCalledWith(
            'グループを変更できませんでした',
            'OK',
        );
        expect(rows()).toHaveLength(3);
        expect(service.findTripSummariesByTripBlockId).toHaveBeenCalledTimes(1);
    });

    function typeQuery(text: string): void {
        const input = el.querySelector(
            '[data-testid="group-query"]',
        ) as HTMLInputElement;
        input.value = text;
        input.dispatchEvent(new Event('input'));
        fixture.detectChanges();
    }

    it('足す欄の候補は、同じグループの列車を除き、列車番号で絞る', () => {
        const opts = fixture.componentInstance as unknown as {
            options: () => TripSummaryDto[];
        };
        expect(opts.options().map((t) => t.tripNumber)).toEqual([
            '7001',
            '7002',
        ]);
        typeQuery('7002');
        expect(opts.options().map((t) => t.tripNumber)).toEqual(['7002']);
        typeQuery('zzz');
        expect(el.querySelector('[data-testid="group-empty"]')).not.toBeNull();
    });

    it('候補を選んで足すと、確認のあと addTripToTripBlock を呼び、取り直す', async () => {
        service.addTripToTripBlock.mockReturnValue(of(null));
        const c = fixture.componentInstance as unknown as {
            onSelected: (id: string) => void;
        };
        const addButton = () =>
            el.querySelector('[data-testid="group-add"]') as HTMLButtonElement;
        expect(addButton().disabled).toBe(true);
        c.onSelected(outsider1.tripId);
        fixture.detectChanges();
        expect(addButton().disabled).toBe(false);
        addButton().click();
        await fixture.whenStable();

        const config = confirm.open.mock.calls[0][0];
        expect(config.data.title).toBe('グループに追加する');
        expect(config.data.html).toBe(
            '<p>7001列車をB2216K列車が所属するグループに追加しますか？</p>',
        );
        expect(service.addTripToTripBlock).toHaveBeenCalledWith('bb', {
            tripId: outsider1.tripId,
        });
        expect(service.findTripSummariesByTripBlockId).toHaveBeenLastCalledWith(
            'bb',
            { forceReload: true },
        );
        expect(notification.open).toHaveBeenCalledWith(
            'グループに追加しました',
            'OK',
        );
    });

    it('足したあとの取り直しに失敗したら、通知は 1 本にまとめ、足した列車を候補に残さない', async () => {
        service.addTripToTripBlock.mockReturnValue(of(null));
        service.findTripSummariesByTripBlockId.mockReturnValue(
            throwError(() => new Error('offline')),
        );
        const c = fixture.componentInstance as unknown as {
            onSelected: (id: string) => void;
            options: () => TripSummaryDto[];
        };
        c.onSelected(outsider1.tripId);
        fixture.detectChanges();
        (
            el.querySelector('[data-testid="group-add"]') as HTMLButtonElement
        ).click();
        await fixture.whenStable();

        expect(notification.open).toHaveBeenCalledTimes(1);
        expect(notification.open).toHaveBeenCalledWith(
            'グループに追加しました。一覧を取得できませんでした',
            'OK',
        );
        expect(c.options().map((t) => t.tripNumber)).toEqual(['7002']);
    });

    it('閉じるとき、変えていなければ changed は false、変えていれば true', async () => {
        (
            el.querySelector('[data-testid="group-close"]') as HTMLButtonElement
        ).click();
        expect(dialogRef.close).toHaveBeenLastCalledWith({ changed: false });

        service.deleteTripFromTripBlock.mockReturnValue(of(null));
        (
            rows()[1].querySelector(
                '[data-testid="group-remove"]',
            ) as HTMLButtonElement
        ).click();
        await fixture.whenStable();
        (
            el.querySelector('[data-testid="group-close"]') as HTMLButtonElement
        ).click();
        expect(dialogRef.close).toHaveBeenLastCalledWith({ changed: true });
    });

    describe('追加の候補', () => {
        const connectRows = (side: 'before' | 'after') =>
            Array.from(
                el.querySelectorAll(`[data-testid="connect-${side}-row"]`),
            );

        it('停車駅で絞らない一覧を、同じダイヤ・向きで取る', () => {
            expect(service.findTripSummaries).toHaveBeenCalledWith({
                calendarId: 'c1',
                tripDirection: 0,
                forceReload: false,
            });
        });

        it('見出しと、前・後ろの候補を番号・種別・間・始発から終着で出す（間の短い順）', () => {
            expect(
                el.querySelector('[data-testid="connect-before-title"]'),
            ).toHaveTextContent('目黒に着く列車（15 分以内）');
            expect(
                el.querySelector('[data-testid="connect-after-title"]'),
            ).toHaveTextContent('海老名を出る列車（15 分以内）');
            expect(connectRows('before')).toHaveLength(1);
            expect(connectRows('before')[0]).toHaveTextContent('3001');
            expect(connectRows('before')[0]).toHaveTextContent('各停');
            expect(connectRows('before')[0]).toHaveTextContent('2 分前');
            expect(connectRows('before')[0]).toHaveTextContent(
                /大和\s*21:00\s*east\s*目黒\s*21:38/,
            );
            expect(connectRows('before')[0]).toHaveTextContent(
                'グループに追加',
            );
            expect(connectRows('after').map((r) => r.textContent)).toEqual([
                expect.stringContaining('3003'),
                expect.stringContaining('3002'),
            ]);
            expect(connectRows('after')[0]).toHaveTextContent('0 分後');
            expect(connectRows('after')[1]).toHaveTextContent('1 分後');
            expect(connectRows('after')[1]).toHaveTextContent('グループに追加');
        });

        it('すでに同じグループの列車は候補にしない', () => {
            const all = fixture.componentInstance as unknown as {
                connect: () => { before: unknown[]; after: unknown[] };
            };
            expect(all.connect().before).toHaveLength(1);
            expect(
                connectRows('after').every(
                    (r) => !r.textContent?.includes('A2016K'),
                ),
            ).toBe(true);
        });

        it('候補のボタンは今の「グループに追加」と同じ確認と書き込みで、候補と一覧を取り直す', async () => {
            service.addTripToTripBlock.mockReturnValue(of(null));
            service.findTripSummariesByTripBlockId.mockReturnValue(
                of([member, base, other, prev]),
            );
            (
                connectRows('before')[0].querySelector(
                    '[data-testid="connect-button"]',
                ) as HTMLButtonElement
            ).click();
            await fixture.whenStable();
            fixture.detectChanges();

            const config = confirm.open.mock.calls[0][0];
            expect(config.data.title).toBe('グループに追加する');
            expect(config.data.html).toBe(
                '<p>3001列車をB2216K列車が所属するグループに追加しますか？</p>',
            );
            expect(config.data.goButtonText).toBe('追加する');
            expect(service.addTripToTripBlock).toHaveBeenCalledWith('bb', {
                tripId: prev.tripId,
            });
            expect(
                service.findTripSummariesByTripBlockId,
            ).toHaveBeenLastCalledWith('bb', { forceReload: true });
            expect(service.findTripSummaries).toHaveBeenLastCalledWith({
                calendarId: 'c1',
                tripDirection: 0,
                forceReload: true,
            });
            expect(rows()).toHaveLength(4);
            expect(connectRows('before')).toHaveLength(0);
            expect(notification.open).toHaveBeenCalledWith(
                'グループに追加しました',
                'OK',
            );
        });

        it('確認でキャンセルしたら書き込まない', async () => {
            confirm.open.mockReturnValue({ afterClosed: () => of(false) });
            (
                connectRows('after')[0].querySelector(
                    '[data-testid="connect-button"]',
                ) as HTMLButtonElement
            ).click();
            await fixture.whenStable();
            expect(service.addTripToTripBlock).not.toHaveBeenCalled();
        });

        it('候補が無いときは、駅名を添えた文を出す', async () => {
            service.findTripSummaries.mockReturnValue(of([base]));
            fixture = TestBed.createComponent(AdminTripsGroupDialogComponent);
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
            el = fixture.nativeElement;

            expect(
                el.querySelector('[data-testid="connect-before-empty"]'),
            ).toHaveTextContent('ありません');
            expect(
                el.querySelector('[data-testid="connect-after-empty"]'),
            ).toHaveTextContent('ありません');
        });

        it('候補の一覧を取れないときは、候補の欄を出さない', async () => {
            service.findTripSummaries.mockReturnValue(
                throwError(() => new Error('offline')),
            );
            fixture = TestBed.createComponent(AdminTripsGroupDialogComponent);
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
            el = fixture.nativeElement;

            expect(
                el.querySelector('[data-testid="connect-before-title"]'),
            ).toBeNull();
            expect(rows()).toHaveLength(3);
        });

        it('メンバーの読み込み前は、候補の一覧が届いていても候補の欄を出さない', async () => {
            service.findTripSummariesByTripBlockId.mockReturnValue(
                new Subject<TripSummaryDto[]>(),
            );
            fixture = TestBed.createComponent(AdminTripsGroupDialogComponent);
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
            el = fixture.nativeElement;

            expect(
                el.querySelector('[data-testid="connect-before-title"]'),
            ).toBeNull();
            expect(
                el.querySelector('[data-testid="connect-button"]'),
            ).toBeNull();
        });

        it('番号を打って足す欄と、除外のボタンは残る', () => {
            expect(
                el.querySelector('[data-testid="group-query"]'),
            ).not.toBeNull();
            expect(
                el.querySelector('[data-testid="group-remove"]'),
            ).not.toBeNull();
        });
    });
});
