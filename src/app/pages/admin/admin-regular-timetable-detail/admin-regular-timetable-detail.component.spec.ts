import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
    ActivatedRoute,
    convertToParamMap,
    provideRouter,
} from '@angular/router';
import { of } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import {
    DayPattern,
    RegularTimetableDto,
} from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { AdminRegularTimetableDetailComponent } from './admin-regular-timetable-detail.component';
import { AdminRegularTimetableDetailService } from './services/admin-regular-timetable-detail.service';

const ID_NEW = '11111111-1111-4111-8111-111111111111';
const ID_OLD = '22222222-2222-4222-8222-222222222222';

function row(
    id: string,
    dayPattern: DayPattern,
    startDate: string,
    endDate: string | null,
): RegularTimetableDto {
    return {
        calendarId: id,
        serviceId: 'sv',
        calendarName: '平日ダイヤ',
        sunday: false,
        monday: false,
        tuesday: false,
        wednesday: false,
        thursday: false,
        friday: false,
        saturday: false,
        startDate,
        endDate,
        createdAt: '',
        updatedAt: '',
        dayPattern,
        operationCount: 0,
        tripCount: 0,
        childCalendarIds: [],
    };
}

function ops(calendarId: string, numbers: string[]) {
    return numbers.map((operationNumber) => ({
        operationId: `${calendarId}-${operationNumber}`,
        calendarId,
        operationNumber,
        createdAt: '',
        updatedAt: '',
    }));
}

describe('AdminRegularTimetableDetailComponent', () => {
    const calendarService = { findManyRegular: jest.fn() };
    const operationService = { findManyByCalendarId: jest.fn() };

    async function setup(
        calendarId: string,
        rows: RegularTimetableDto[],
        current: string[] = ['01K', '91K'],
        previous: string[] = ['01K', '37G'],
    ): Promise<HTMLElement> {
        jest.resetAllMocks();
        calendarService.findManyRegular.mockReturnValue(of(rows));
        operationService.findManyByCalendarId.mockImplementation(
            ({ calendarId: id }: { calendarId: string }) =>
                of(id === ID_NEW ? ops(id, current) : ops(id, previous)),
        );
        await TestBed.configureTestingModule({
            imports: [
                AdminRegularTimetableDetailComponent,
                NoopAnimationsModule,
            ],
            providers: [
                provideRouter([]),
                AdminRegularTimetableDetailService,
                { provide: CalendarService, useValue: calendarService },
                { provide: OperationService, useValue: operationService },
                { provide: NotificationService, useValue: { open: jest.fn() } },
                {
                    provide: ActivatedRoute,
                    useValue: {
                        paramMap: of(convertToParamMap({ calendarId })),
                    },
                },
            ],
        }).compileComponents();
        const fixture: ComponentFixture<AdminRegularTimetableDetailComponent> =
            TestBed.createComponent(AdminRegularTimetableDetailComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    const ROWS = [
        row(ID_NEW, 'weekday', '2027-03-13', null),
        row(ID_OLD, 'weekday', '2026-03-14', '2027-03-12'),
    ];

    it('見出しに改正の日とダイヤの名前を出す', async () => {
        const el = await setup(ID_NEW, ROWS);
        expect(el.querySelector('h2')).toHaveTextContent(
            '2027/3/13 改正 平日ダイヤ（2027/3/13〜）',
        );
        expect(
            el.querySelectorAll('[data-testid="operation-cell"]').length,
        ).toBe(2);
    });

    it('前のダイヤとの違いを出し、違いが無ければ「違いはありません」', async () => {
        let el = await setup(ID_NEW, ROWS);
        const diff = el.querySelector('[data-testid="operation-diff"]');
        expect(diff).toHaveTextContent('前のダイヤ（2026/3/14 改正）との違い');
        expect(diff).toHaveTextContent('追加 91K');
        expect(diff).toHaveTextContent('削除 37G');
        TestBed.resetTestingModule();
        el = await setup(ID_NEW, ROWS, ['01K'], ['01K']);
        expect(
            el.querySelector('[data-testid="operation-diff"]'),
        ).toHaveTextContent('違いはありません');
    });

    it('前のダイヤが無ければ違いの欄を出さない', async () => {
        const el = await setup(ID_OLD, ROWS);
        expect(el.querySelector('[data-testid="operation-diff"]')).toBeNull();
    });

    it('一覧に無い id と UUID でない id は見つからない表示', async () => {
        let el = await setup('33333333-3333-4333-8333-333333333333', ROWS);
        expect(el.querySelector('app-not-found-content')).not.toBeNull();
        TestBed.resetTestingModule();
        el = await setup('abc', ROWS);
        expect(el.querySelector('app-not-found-content')).not.toBeNull();
    });
});
