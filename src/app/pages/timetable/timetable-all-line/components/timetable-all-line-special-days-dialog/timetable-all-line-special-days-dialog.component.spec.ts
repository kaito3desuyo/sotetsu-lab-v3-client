import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
    TimetableAllLineSpecialDaysDialogComponent,
    TimetableAllLineSpecialDaysDialogData,
} from './timetable-all-line-special-days-dialog.component';

describe('TimetableAllLineSpecialDaysDialogComponent', () => {
    const close = jest.fn();
    let fixture: ComponentFixture<TimetableAllLineSpecialDaysDialogComponent>;

    const create = (data: TimetableAllLineSpecialDaysDialogData): string => {
        TestBed.configureTestingModule({
            imports: [
                TimetableAllLineSpecialDaysDialogComponent,
                NoopAnimationsModule,
            ],
            providers: [
                { provide: MAT_DIALOG_DATA, useValue: data },
                { provide: MatDialogRef, useValue: { close } },
            ],
        });
        fixture = TestBed.createComponent(
            TimetableAllLineSpecialDaysDialogComponent,
        );
        fixture.detectChanges();
        return (fixture.nativeElement as HTMLElement)
            .textContent!.replace(/\s+/g, ' ')
            .trim();
    };

    beforeEach(() => close.mockClear());

    it('◆ は「〈列車番号〉の運転日」の見出しで、臨時の名前と運転日を出す', () => {
        const text = create({
            tripNumber: '3824',
            detail: {
                mark: 'special',
                entries: [{ calendarName: '花博臨', dates: '3/18' }],
            },
        });
        expect(text).toContain('3824の運転日');
        expect(text).toContain('花博臨');
        expect(text).toContain('3/18');
    });

    it('◇ は「〈列車番号〉の運休日」の見出しで、臨時ごとに名前と日付を並べる', () => {
        const text = create({
            tripNumber: '3824',
            detail: {
                mark: 'cancellable',
                entries: [
                    { calendarName: '臨時A', dates: '3/18' },
                    { calendarName: '臨時B', dates: '3/19' },
                ],
            },
        });
        expect(text).toContain('3824の運休日');
        expect(
            (fixture.nativeElement as HTMLElement).querySelectorAll('li'),
        ).toHaveLength(2);
        expect(text).toContain('臨時A');
        expect(text).toContain('臨時B');
    });

    it('日付が空なら「運転日なし」と出す', () => {
        const text = create({
            tripNumber: '1',
            detail: {
                mark: 'special',
                entries: [{ calendarName: '臨時A', dates: '' }],
            },
        });
        expect(text).toContain('運転日なし');
    });

    it('「閉じる」で閉じる', () => {
        create({
            tripNumber: '1',
            detail: { mark: 'special', entries: [] },
        });
        const button = (fixture.nativeElement as HTMLElement).querySelector(
            'button',
        ) as HTMLButtonElement;
        expect(button).toHaveTextContent('閉じる');
        button.click();
        expect(close).toHaveBeenCalled();
    });
});
