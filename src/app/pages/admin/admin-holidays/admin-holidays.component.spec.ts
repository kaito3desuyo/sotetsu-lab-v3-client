import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { Subject, of, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import {
    HolidayDto,
    HolidayStatus,
} from 'src/app/libs/calendar/usecase/dtos/holiday.dto';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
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
        putDates: jest.fn(),
    };
    const calendarDateService = { findAllByCalendarId: jest.fn() };
    const confirm = { open: jest.fn() };
    const notification = { open: jest.fn() };

    async function setup(holidays: HolidayDto[] = []): Promise<HTMLElement> {
        jest.resetAllMocks();
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
        jest.setSystemTime(new Date('2026-12-18T03:00:00Z'));
        calendarService.findHolidays.mockReturnValue(of(holidays));
        calendarService.findManyRegular.mockReturnValue(of([]));
        calendarService.putDates.mockReturnValue(of(undefined));
        calendarDateService.findAllByCalendarId.mockReturnValue(of([]));
        await TestBed.configureTestingModule({
            imports: [AdminHolidaysComponent, NoopAnimationsModule],
            providers: [
                provideRouter([]),
                AdminHolidaysService,
                { provide: CalendarService, useValue: calendarService },
                { provide: CalendarDateService, useValue: calendarDateService },
                { provide: ConfirmDialogService, useValue: confirm },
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
        expect(
            rows[0].querySelector('[data-testid="holiday-date"]'),
        ).toHaveTextContent('1/1');
        expect(
            rows[0].querySelector('[data-testid="holiday-name"]'),
        ).toHaveTextContent('元日');
        expect(rows[0]).not.toHaveAttribute('aria-label');
    });

    it('曜日を日付と別の列に出し、土は青・日は赤・ほかは muted', async () => {
        const el = await setup([
            holiday('2026-01-01', '元日'),
            holiday('2026-01-03', '年末年始'),
            holiday('2026-02-11', '建国記念の日'),
            holiday('2026-11-01', 'テスト日'),
        ]);

        const week = (i: number): HTMLElement =>
            el.querySelectorAll('[data-testid="holiday-weekday"]')[
                i
            ] as HTMLElement;
        expect(week(0).textContent?.trim()).toBe('木曜');
        expect(week(0).className).toContain('tw-text-muted');
        expect(week(1).textContent?.trim()).toBe('土曜');
        expect(week(1).className).toContain('tw-text-blue-700');
        expect(week(3).textContent?.trim()).toBe('日曜');
        expect(week(3).className).toContain('tw-text-red-700');
        expect(week(0).querySelector('.tw-sr-only')).not.toBeNull();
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

    it('年の切り替えで取得に失敗したら、見出しも一覧も前の年のまま', async () => {
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const el = await setup([holiday('2026-01-01', '元日')]);
        calendarService.findHolidays.mockReturnValue(
            throwError(() => new HttpErrorResponse({ status: 500 })),
        );

        (
            el.querySelector('[data-testid="holiday-year-next"]') as HTMLElement
        ).click();
        fixture.detectChanges();

        expect(
            el.querySelector('[data-testid="holiday-year"]'),
        ).toHaveTextContent('2026 年');
        expect(
            el.querySelector('[data-testid="holiday-row"]'),
        ).toHaveTextContent('元日');
        expect(notification.open).toHaveBeenCalledWith(
            'データの取得に失敗しました',
            'OK',
        );
    });

    it('取得中は年を切り替えられない', async () => {
        const el = await setup();
        calendarService.findHolidays.mockReturnValue(new Subject());
        const next = el.querySelector(
            '[data-testid="holiday-year-next"]',
        ) as HTMLButtonElement;
        next.click();
        fixture.detectChanges();

        expect(next.disabled).toBe(true);
    });

    it('ページを開き直したとき、前の一覧を出さない', async () => {
        await setup([holiday('2026-01-01', '元日')]);
        calendarService.findHolidays.mockReturnValue(new Subject());

        const again = TestBed.createComponent(AdminHolidaysComponent);
        again.detectChanges();

        expect(
            (again.nativeElement as HTMLElement).querySelector(
                '[data-testid="holiday-row"]',
            ),
        ).toBeNull();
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

    function menuItems(el: HTMLElement, row: number): string[] {
        (
            el.querySelectorAll('[data-testid="holiday-menu"]')[
                row
            ] as HTMLElement
        ).click();
        fixture.detectChanges();
        return Array.from(
            document.body.querySelectorAll('[role="menuitem"]'),
        ).map((e) => (e.textContent ?? '').trim());
    }

    it('片側だけの日にだけ「そろえる」を出す', async () => {
        const el = await setup([
            holiday('2026-01-01', '元日'),
            holiday('2026-01-12', '成人の日', 'weekday-only'),
        ]);

        expect(menuItems(el, 1)).toEqual(['削除', 'そろえる']);
    });

    it('相手のダイヤが無い片側だけの日には「そろえる」を出さない', async () => {
        const el = await setup([
            {
                ...holiday('2026-01-12', '成人の日', 'weekday-only'),
                holidayCalendarId: null,
            },
        ]);

        expect(menuItems(el, 0)).toEqual(['削除']);
    });

    it('そろっている日のメニューは「削除」だけ', async () => {
        const el = await setup([holiday('2026-01-01', '元日')]);

        expect(menuItems(el, 0)).toEqual(['削除']);
    });

    it('登録が逆の日には、直し方の案内を行の中に出す', async () => {
        const el = await setup([
            holiday('2026-01-01', '元日', 'type-mismatch'),
        ]);

        expect(
            el.querySelector('[data-testid="holiday-row"]'),
        ).toHaveTextContent('この日を削除してから、追加し直してください');
    });

    it('そろえるを選ぶと、欠けている側へ足し、一覧を取り直す', async () => {
        const el = await setup([
            holiday('2027-01-12', '成人の日', 'weekday-only'),
        ]);
        confirm.open.mockReturnValue({ afterClosed: () => of(true) });
        menuItems(el, 0);
        calendarService.findHolidays.mockClear();

        (
            document.body.querySelectorAll(
                '[role="menuitem"]',
            )[1] as HTMLElement
        ).click();

        expect(calendarService.putDates).toHaveBeenCalledWith(
            'H',
            [{ date: '2027-01-12', memo: '成人の日' }],
            expect.any(Array),
        );
        expect(calendarService.findHolidays).toHaveBeenCalledTimes(1);
        expect(notification.open).toHaveBeenCalledWith(
            '祝日をそろえました',
            'OK',
        );
    });

    it('過ぎた日を削除するときは、確認に過去の日付の注意を入れる', async () => {
        const el = await setup([holiday('2026-01-01', '元日')]);
        confirm.open.mockReturnValue({ afterClosed: () => of(false) });
        menuItems(el, 0);

        (
            document.body.querySelectorAll(
                '[role="menuitem"]',
            )[0] as HTMLElement
        ).click();

        expect(JSON.stringify(confirm.open.mock.calls[0][0])).toContain(
            '過去の日付が含まれています。過去の運用情報の表示が変わります。',
        );
        expect(calendarService.putDates).not.toHaveBeenCalled();
    });
});
