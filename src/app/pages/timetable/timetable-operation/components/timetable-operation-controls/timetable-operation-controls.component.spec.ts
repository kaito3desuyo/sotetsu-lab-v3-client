import { TestBed } from '@angular/core/testing';
import { TimetableOperationControlsComponent } from './timetable-operation-controls.component';

const P = '11111111-1111-4111-8111-111111111111';
const S = '33333333-3333-4333-8333-333333333333';

describe('TimetableOperationControlsComponent', () => {
    function setup() {
        TestBed.configureTestingModule({
            imports: [TimetableOperationControlsComponent],
        });
        const fixture = TestBed.createComponent(
            TimetableOperationControlsComponent,
        );
        const set = (k: string, v: unknown) =>
            fixture.componentRef.setInput(k, v);
        set('viewKind', 'calendar');
        set('calendars', [
            { calendarId: P, calendarName: '平日', startDate: '2026-03-14' },
        ]);
        set('specials', [
            {
                calendarId: S,
                calendarName: '花博臨',
                startDate: '2027-03-19',
                parentCalendarIds: [P],
            },
        ]);
        set('calendarId', P);
        set('specialId', S);
        fixture.detectChanges();
        return fixture;
    }

    it('ダイヤの欄の臨時の行を字下げして並べ、値は P:S の形', async () => {
        const fixture = setup();
        const root = fixture.nativeElement as HTMLElement;
        root.querySelector<HTMLElement>(
            '[data-testid="calendar-select"] .mat-mdc-select-trigger',
        )?.click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        const options = Array.from(
            document.querySelectorAll('mat-option'),
        ) as HTMLElement[];
        expect(options).toHaveLength(2);
        const special = options[1];
        expect(special).toHaveTextContent('花博臨');
        expect(special.querySelector('.tw-pl-4')).not.toBeNull();
        expect(options[0].querySelector('.tw-pl-4')).toBeNull();
    });

    it('欄の選択を値の形で出す', () => {
        const fixture = setup();
        const emitted: string[] = [];
        fixture.componentInstance.calendarChange.subscribe((v) =>
            emitted.push(v),
        );
        (
            fixture.componentInstance as unknown as {
                onCalendar(v: string): void;
            }
        ).onCalendar(`${P}:${S}`);
        expect(emitted).toEqual([`${P}:${S}`]);
    });
});
