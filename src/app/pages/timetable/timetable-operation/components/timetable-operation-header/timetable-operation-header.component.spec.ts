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

    it('その運用の記録へのリンクに、運用番号と日付の月を付ける', () => {
        const el = link({
            operationNumber: '70',
            calendarId: 'cal-1',
            date: '2026-11-11',
        });
        expect(el?.textContent).toContain('この運用の記録');
        expect(el).toHaveAttribute(
            'href',
            '/records/operation;operation_number=70;month=2026-11',
        );
    });

    it('日付が無いときは month を付けない', () => {
        expect(
            link({ operationNumber: '70', calendarId: 'cal-1' }),
        ).toHaveAttribute('href', '/records/operation;operation_number=70');
    });

    it('calendarId が無くても運用番号があれば出す', () => {
        expect(link({ operationNumber: '70' })).toHaveAttribute(
            'href',
            '/records/operation;operation_number=70',
        );
    });

    it('リンクがどちらも無いときは右寄せの束を出さない', () => {
        TestBed.configureTestingModule({
            imports: [TimetableOperationHeaderComponent],
            providers: [provideRouter([])],
        });
        const fixture = TestBed.createComponent(
            TimetableOperationHeaderComponent,
        );
        fixture.componentRef.setInput('operationNumber', '');
        fixture.detectChanges();
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                '[data-testid="header-links"]',
            ),
        ).toBeNull();
    });
    it('現在位置の列車が臨時のダイヤなら、種別の左隣に ◆ を出す', () => {
        TestBed.configureTestingModule({
            imports: [TimetableOperationHeaderComponent],
            providers: [provideRouter([])],
        });
        const fixture = TestBed.createComponent(
            TimetableOperationHeaderComponent,
        );
        const set = (k: string, v: unknown) =>
            fixture.componentRef.setInput(k, v);
        set('operationNumber', '54');
        set('position', {
            current: {
                tripOperationListId: 'tol-1',
                trip: {
                    tripNumber: '6004',
                    tripClassId: 'tc-1',
                    tripDirection: 0,
                    tripBlockId: 'tb-1',
                    calendarId: 'sp-1',
                },
                startTime: { stationId: 's-1', departureTime: '05:55:00' },
                endTime: { stationId: 's-2', arrivalTime: '06:30:00' },
            },
        });
        set('positionTripClasses', [
            {
                tripClassId: 'tc-1',
                tripClassName: '各停',
                tripClassColor: '#00f',
            },
        ]);
        set('specialCalendarIds', new Set(['sp-1']));
        fixture.detectChanges();
        const mark = (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="current-position"] app-special-trip-mark',
        );
        expect(mark?.textContent?.trim()).toBe('◆');

        set('specialCalendarIds', new Set(['other']));
        fixture.detectChanges();
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                '[data-testid="current-position"] app-special-trip-mark',
            ),
        ).toBeNull();
    });

    it('運用番号の右に、その運番のお気に入りの星を置く', () => {
        TestBed.configureTestingModule({
            imports: [TimetableOperationHeaderComponent],
            providers: [provideRouter([])],
        });
        const fixture = TestBed.createComponent(
            TimetableOperationHeaderComponent,
        );
        fixture.componentRef.setInput('operationNumber', '16K');
        fixture.detectChanges();
        const star = (fixture.nativeElement as HTMLElement).querySelector(
            'app-favorite-toggle button',
        );
        expect(star).toHaveAttribute('aria-label', 'お気に入り');
        expect(star).toHaveAttribute('aria-pressed', 'false');
    });
});
