import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { RegularTimetableDto } from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { AdminHolidaysService } from '../../services/admin-holidays.service';
import { parseHolidayLines } from '../../utils/parse-holiday-lines.util';
import { planHolidayAdditions } from '../../utils/plan-holiday-writes.util';
import { AdminHolidaysAddComponent } from './admin-holidays-add.component';

function regular(
    id: string,
    dayPattern: 'weekday' | 'holiday',
): RegularTimetableDto {
    return {
        calendarId: id,
        dayPattern,
        startDate: '2026-03-14',
        endDate: null,
    } as RegularTimetableDto;
}

const regulars = [regular('W1', 'weekday'), regular('H1', 'holiday')];

describe('AdminHolidaysAddComponent', () => {
    let fixture: ComponentFixture<AdminHolidaysAddComponent>;
    const service = { previewAdditions: jest.fn(), addHolidays: jest.fn() };
    const notification = { open: jest.fn() };
    const confirm = { open: jest.fn() };
    const dialogRef = { close: jest.fn() };

    async function setup(): Promise<HTMLElement> {
        jest.resetAllMocks();
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
        jest.setSystemTime(new Date('2026-12-18T03:00:00Z'));
        service.previewAdditions.mockImplementation(
            (entries: { date: string; memo: string | null }[]) =>
                of({
                    ...planHolidayAdditions(entries, regulars, []),
                    overLimit: false,
                }),
        );
        await TestBed.configureTestingModule({
            imports: [AdminHolidaysAddComponent, NoopAnimationsModule],
            providers: [
                { provide: AdminHolidaysService, useValue: service },
                { provide: NotificationService, useValue: notification },
                { provide: ConfirmDialogService, useValue: confirm },
                { provide: MatDialogRef, useValue: dialogRef },
            ],
        }).compileComponents();
        fixture = TestBed.createComponent(AdminHolidaysAddComponent);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    function type(el: HTMLElement, text: string): void {
        const input = el.querySelector(
            '[data-testid="holiday-lines-input"]',
        ) as HTMLTextAreaElement;
        input.value = text;
        input.dispatchEvent(new Event('input'));
        jest.advanceTimersByTime(300);
        fixture.detectChanges();
    }

    function submitButton(el: HTMLElement): HTMLButtonElement {
        return el.querySelector(
            '[data-testid="holidays-add-submit"]',
        ) as HTMLButtonElement;
    }

    afterEach(() => {
        jest.useRealTimers();
    });

    it('読めない行があれば追加を押せない', async () => {
        const el = await setup();

        type(el, '2027/11/23,勤労感謝の日');
        expect(submitButton(el).disabled).toBe(false);
        expect(
            el.querySelector('[data-testid="holiday-preview"]'),
        ).toHaveTextContent('追加する日 1 件');
        expect(
            el.querySelector('[data-testid="holiday-preview"]'),
        ).toHaveTextContent(
            '2027/11/23（火） 勤労感謝の日 → 2026/3/14 改正の組',
        );

        type(el, '2027/11/23,勤労感謝の日\n国民の休日');
        expect(submitButton(el).disabled).toBe(true);
        expect(
            el.querySelector('[data-testid="holiday-preview"]'),
        ).toHaveTextContent('読み取れない行 1 件');
    });

    it('追加する日が 0 件、または幅が広すぎるときも追加を押せない', async () => {
        const el = await setup();

        type(el, '');
        expect(submitButton(el).disabled).toBe(true);

        service.previewAdditions.mockReturnValue(of('range-too-wide'));
        type(el, '2027/11/23');
        expect(submitButton(el).disabled).toBe(true);
    });

    it('過ぎた日を含むと先に確認を出す', async () => {
        const el = await setup();
        confirm.open.mockReturnValue({ afterClosed: () => of(true) });
        service.addHolidays.mockReturnValue(of({ ok: true, count: 1 }));

        type(el, '2026/11/23,勤労感謝の日');
        submitButton(el).click();

        expect(confirm.open).toHaveBeenCalledTimes(1);
        expect(JSON.stringify(confirm.open.mock.calls[0][0])).toContain(
            '過去の日付が含まれています。過去の運用情報の表示が変わります。',
        );
        expect(service.addHolidays).toHaveBeenCalledTimes(1);
        expect(notification.open).toHaveBeenCalledWith(
            '祝日を 1 日追加しました',
            'OK',
        );
    });

    it('確認で取りやめたら書かない。今日以降だけなら確認しない', async () => {
        const el = await setup();
        confirm.open.mockReturnValue({ afterClosed: () => of(false) });

        type(el, '2026/11/23');
        submitButton(el).click();
        expect(service.addHolidays).not.toHaveBeenCalled();

        confirm.open.mockClear();
        service.addHolidays.mockReturnValue(of({ ok: true, count: 1 }));
        type(el, '2027/11/23');
        submitButton(el).click();
        expect(confirm.open).not.toHaveBeenCalled();
        expect(service.addHolidays).toHaveBeenCalledTimes(1);
    });

    it('途中で失敗したら、API の文と片側のみの案内を通知する', async () => {
        const el = await setup();
        service.addHolidays.mockReturnValue(
            of({
                ok: false,
                partial: true,
                error: new HttpErrorResponse({
                    status: 422,
                    error: { message: '祝日を足せません' },
                }),
            }),
        );

        type(el, '2027/11/23');
        submitButton(el).click();

        expect(notification.open).toHaveBeenCalledWith(
            '祝日を足せません 一部の日が片側のみに登録されている場合があります。一覧の警告を確認してください。',
            'OK',
        );
        expect(dialogRef.close).toHaveBeenCalledWith(false);
    });

    it('parse の結果を確かめに渡す', async () => {
        const el = await setup();

        type(el, '2027/11/23,勤労感謝の日');

        expect(service.previewAdditions).toHaveBeenLastCalledWith(
            parseHolidayLines('2027/11/23,勤労感謝の日').entries,
        );
    });
});
