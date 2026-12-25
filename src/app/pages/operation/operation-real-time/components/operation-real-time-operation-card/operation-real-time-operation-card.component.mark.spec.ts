import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationCurrentPositionDto } from 'src/app/libs/operation/usecase/dtos/operation-current-position.dto';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { OperationPostDialogService } from 'src/app/shared/operation-post-dialog/operation-post-dialog.service';
import { OperationRealTimeOperationCardComponent } from './operation-real-time-operation-card.component';

/** 現在位置の列車が臨時ダイヤなら、種別の左隣に ◆ を出す（本物の現在位置の部品で確かめる） */
describe('OperationRealTimeOperationCardComponent（現在位置の ◆）', () => {
    let fixture: ComponentFixture<OperationRealTimeOperationCardComponent>;

    const position = (calendarId: string | null) =>
        ({
            current: {
                tripOperationListId: 'tol-1',
                trip: {
                    tripNumber: '6004',
                    tripClassId: 'tc-1',
                    tripDirection: 0,
                    tripBlockId: 'tb-1',
                    calendarId,
                },
                startTime: { stationId: 's-1', departureTime: '05:55:00' },
                endTime: { stationId: 's-2', arrivalTime: '06:30:00' },
            },
        }) as unknown as OperationCurrentPositionDto;

    const mark = (): HTMLElement | null =>
        (fixture.nativeElement as HTMLElement).querySelector(
            'app-trip-position app-special-trip-mark',
        );

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [OperationRealTimeOperationCardComponent],
            providers: [
                provideRouter([]),
                {
                    provide: OperationPostDialogService,
                    useValue: { open: jest.fn() },
                },
            ],
        }).compileComponents();

        fixture = TestBed.createComponent(
            OperationRealTimeOperationCardComponent,
        );
        fixture.componentRef.setInput('operation', {
            operationNumber: '12',
        } as OperationDetailsDto);
        fixture.componentRef.setInput('isVisibleCurrentPosition', true);
        fixture.componentRef.setInput('tripClasses', [
            {
                tripClassId: 'tc-1',
                tripClassName: '快速',
                tripClassColor: '#00f',
            },
        ] as TripClassDetailsDto[]);
        fixture.componentRef.setInput('specialCalendarIds', new Set(['sp-1']));
    });

    it('臨時の列車なら現在位置の種別の左隣に ◆ を出す', () => {
        fixture.componentRef.setInput('currentPosition', position('sp-1'));
        fixture.detectChanges();

        expect(mark()?.textContent?.trim()).toBe('◆');
        expect(mark()?.nextElementSibling?.tagName).toBe('APP-TRIP-LABEL');
    });

    it('定期の列車なら ◆ を出さない', () => {
        fixture.componentRef.setInput('currentPosition', position('reg'));
        fixture.detectChanges();

        expect(mark()).toBeNull();
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-trip-position',
            ),
        ).not.toBeNull();
    });
});
