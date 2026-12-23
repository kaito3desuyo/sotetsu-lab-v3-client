import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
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
        firstDays: 0,
        firstTime: '21:40:00',
        lastStationId: 's2',
        lastDays: 0,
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
        findTripSummariesByTripBlockId: jest.fn(),
        addTripToTripBlock: jest.fn(),
        deleteTripFromTripBlock: jest.fn(),
    };
    const confirm = { open: jest.fn() };
    const notification = { open: jest.fn() };
    const errorHandler = { handleError: jest.fn() };
    const loading = { open: jest.fn(), close: jest.fn() };

    async function setup(): Promise<void> {
        jest.resetAllMocks();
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
        expect(rows()[0]).toHaveTextContent(/目黒 21:40/);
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
});
