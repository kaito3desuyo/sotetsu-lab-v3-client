import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import {
    HolidayDto,
    HolidayStatus,
} from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { AdminHolidaysComponent } from './admin-holidays.component';
import { AdminHolidaysService } from './services/admin-holidays.service';
import { AdminHolidaysStore } from './stores/admin-holidays.store';

function holiday(
    date: string,
    memo: string | null,
    status: HolidayStatus = 'aligned',
): HolidayDto {
    return {
        date,
        memo,
        status,
        weekdayCalendarId: 'W',
        holidayCalendarId: 'H',
        weekdayRow: null,
        holidayRow: null,
    };
}

describe('AdminHolidaysComponent', () => {
    let fixture: ComponentFixture<AdminHolidaysComponent>;
    const calendarService = {
        findHolidays: jest.fn(),
        findManyRegular: jest.fn(),
    };
    const notification = { open: jest.fn() };

    async function setup(holidays: HolidayDto[] = []): Promise<HTMLElement> {
        jest.resetAllMocks();
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
        jest.setSystemTime(new Date('2026-12-18T03:00:00Z'));
        calendarService.findHolidays.mockReturnValue(of(holidays));
        calendarService.findManyRegular.mockReturnValue(of([]));
        await TestBed.configureTestingModule({
            imports: [AdminHolidaysComponent, NoopAnimationsModule],
            providers: [
                provideRouter([]),
                AdminHolidaysService,
                { provide: CalendarService, useValue: calendarService },
                { provide: NotificationService, useValue: notification },
            ],
        }).compileComponents();
        fixture = TestBed.createComponent(AdminHolidaysComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    afterEach(() => {
        jest.useRealTimers();
        TestBed.inject(AdminHolidaysStore).setYear(2026);
    });

    it('今年の 1/1〜12/31 を取る', async () => {
        const el = await setup([holiday('2026-01-01', '元日')]);

        expect(calendarService.findHolidays).toHaveBeenCalledWith({
            from: '2026-01-01',
            to: '2026-12-31',
        });
        expect(
            el.querySelector('[data-testid="holiday-year"]'),
        ).toHaveTextContent('2026 年');
        const rows = el.querySelectorAll('[data-testid="holiday-row"]');
        expect(rows.length).toBe(1);
        expect(rows[0]).toHaveTextContent('1/1（木） 元日');
    });

    it('年を切り替えると、その年を取り直す', async () => {
        const el = await setup();

        (
            el.querySelector('[data-testid="holiday-year-next"]') as HTMLElement
        ).click();
        fixture.detectChanges();

        expect(calendarService.findHolidays).toHaveBeenLastCalledWith({
            from: '2027-01-01',
            to: '2027-12-31',
        });
        expect(
            el.querySelector('[data-testid="holiday-year"]'),
        ).toHaveTextContent('2027 年');

        (
            el.querySelector('[data-testid="holiday-year-prev"]') as HTMLElement
        ).click();
        expect(calendarService.findHolidays).toHaveBeenLastCalledWith({
            from: '2026-01-01',
            to: '2026-12-31',
        });
    });

    it('そろっていない日に警告と理由を出す', async () => {
        const el = await setup([
            holiday('2026-01-01', '元日'),
            holiday('2026-01-12', '成人の日', 'weekday-only'),
        ]);

        const rows = el.querySelectorAll('[data-testid="holiday-row"]');
        expect(
            rows[0].querySelector('[data-testid="holiday-warning"]'),
        ).toBeNull();
        expect(
            rows[1].querySelector('[data-testid="holiday-warning"]'),
        ).toHaveTextContent('平日ダイヤのみに登録されています');
    });

    it('0 件なら案内を出す', async () => {
        const el = await setup([]);

        expect(el).toHaveTextContent('この年の祝日はありません');
    });
});
