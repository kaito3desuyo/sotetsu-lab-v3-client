import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialogRef } from '@angular/material/dialog';
import { of, throwError } from 'rxjs';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';

import { CalendarSelectDialogComponent } from './calendar-select-dialog.component';

describe('CalendarSelectDialogComponent', () => {
    let component: CalendarSelectDialogComponent;
    let fixture: ComponentFixture<CalendarSelectDialogComponent>;
    const dialogRef = { close: jest.fn() };
    const calendarService = { findManySpecial: jest.fn() };

    beforeEach(async () => {
        dialogRef.close.mockClear();
        calendarService.findManySpecial.mockReturnValue(of([]));
        await TestBed.configureTestingModule({
            imports: [CalendarSelectDialogComponent],
            providers: [
                { provide: MatDialogRef, useValue: dialogRef },
                { provide: CalendarService, useValue: calendarService },
                {
                    provide: CalendarListState,
                    useValue: {
                        calendars: signal([
                            {
                                calendarId: 'R1',
                                calendarName: '平日',
                                startDate: '2026-01-01',
                            },
                        ]),
                    },
                },
            ],
        }).compileComponents();
    });

    beforeEach(() => {
        fixture = TestBed.createComponent(CalendarSelectDialogComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('選んだダイヤの ID でダイアログを閉じる', () => {
        component.close('calendar-1');

        expect(dialogRef.close).toHaveBeenCalledWith('calendar-1');
    });

    it('閉じるボタンは何も返さずに閉じる', () => {
        const closeButton: HTMLButtonElement =
            fixture.nativeElement.querySelector('header button');
        closeButton.click();

        expect(dialogRef.close).toHaveBeenCalledWith(undefined);
    });

    const optionTexts = (): string[] => {
        (
            fixture.nativeElement.querySelector(
                'mat-select .mat-mdc-select-trigger',
            ) as HTMLElement
        ).click();
        fixture.detectChanges();
        return Array.from(document.body.querySelectorAll('mat-option')).map(
            (o) => o.textContent?.replace(/\s+/g, ' ').trim() ?? '',
        );
    };
    const recreate = (): void => {
        fixture = TestBed.createComponent(CalendarSelectDialogComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    };

    it('臨時ダイヤを、通常のダイヤのあとに「臨時ダイヤ」のグループで出す', () => {
        calendarService.findManySpecial.mockReturnValue(
            of([{ calendarId: 'S1', calendarName: '花博臨' }]),
        );
        recreate();
        const texts = optionTexts();
        expect(texts).toHaveLength(2);
        expect(texts[0]).toContain('平日');
        expect(texts[1]).toBe('花博臨');
        const group = document.body.querySelector('mat-optgroup');
        expect(group?.getAttribute('label') ?? group?.textContent).toContain(
            '臨時ダイヤ',
        );
        expect(group?.textContent).toContain('花博臨');
    });

    it('臨時ダイヤの取得に失敗しても、通常のダイヤは出す', () => {
        const error = jest
            .spyOn(console, 'error')
            .mockImplementation(() => undefined);
        calendarService.findManySpecial.mockReturnValue(
            throwError(() => new Error('failed')),
        );
        recreate();
        const texts = optionTexts();
        expect(texts).toHaveLength(1);
        expect(texts[0]).toContain('平日');
        expect(error).toHaveBeenCalled();
    });
});
