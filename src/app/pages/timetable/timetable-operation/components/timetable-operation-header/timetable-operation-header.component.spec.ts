import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TimetableOperationHeaderComponent } from './timetable-operation-header.component';

describe('TimetableOperationHeaderComponent', () => {
    function link(inputs: Record<string, unknown>): Element | null {
        TestBed.configureTestingModule({
            imports: [TimetableOperationHeaderComponent],
            providers: [provideRouter([])],
        });
        const fixture = TestBed.createComponent(
            TimetableOperationHeaderComponent,
        );
        for (const [k, v] of Object.entries(inputs)) {
            fixture.componentRef.setInput(k, v);
        }
        fixture.detectChanges();
        return (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="records-link"]',
        );
    }

    it('その運用の記録へのリンクに、ダイヤと運用番号と日付の月を付ける', () => {
        const el = link({
            operationNumber: '70',
            calendarId: 'cal-1',
            date: '2026-11-11',
        });
        expect(el?.textContent).toContain('この運用の記録');
        expect(el).toHaveAttribute(
            'href',
            '/records/operation;calendar_id=cal-1;operation_number=70;month=2026-11',
        );
    });

    it('日付が無いときは month を付けない', () => {
        expect(
            link({ operationNumber: '70', calendarId: 'cal-1' }),
        ).toHaveAttribute(
            'href',
            '/records/operation;calendar_id=cal-1;operation_number=70',
        );
    });

    it('calendarId が無ければ出さない', () => {
        expect(link({ operationNumber: '70' })).toBeNull();
    });

    it('リンクがどちらも無いときは右寄せの束を出さない', () => {
        TestBed.configureTestingModule({
            imports: [TimetableOperationHeaderComponent],
            providers: [provideRouter([])],
        });
        const fixture = TestBed.createComponent(
            TimetableOperationHeaderComponent,
        );
        fixture.componentRef.setInput('operationNumber', '70');
        fixture.detectChanges();
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                '[data-testid="header-links"]',
            ),
        ).toBeNull();
    });
});
