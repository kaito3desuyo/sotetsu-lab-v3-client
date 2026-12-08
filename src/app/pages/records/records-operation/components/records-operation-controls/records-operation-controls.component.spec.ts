import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatSelect } from '@angular/material/select';
import { RecordsOperationControlsComponent } from './records-operation-controls.component';

const calendars = [
    {
        calendarId: 'c1',
        calendarName: '平日',
        startDate: '2026-03-14',
        endDate: null,
        monday: true,
        sunday: false,
        saturday: false,
    },
    {
        calendarId: 'c2',
        calendarName: '土休日',
        startDate: '2026-03-14',
        endDate: null,
        monday: false,
        sunday: true,
        saturday: true,
    },
];
const op = (operationNumber: string) => ({
    operationId: `op-${operationNumber}`,
    calendarId: 'c1',
    operationNumber,
});

function create() {
    TestBed.configureTestingModule({
        imports: [RecordsOperationControlsComponent],
    });
    const fixture = TestBed.createComponent(RecordsOperationControlsComponent);
    fixture.componentRef.setInput('calendars', calendars);
    fixture.componentRef.setInput('calendarId', 'c1');
    fixture.componentRef.setInput('operations', [
        op('71'),
        op('100'),
        op('70'),
    ]);
    fixture.componentRef.setInput('operationNumber', '70');
    fixture.detectChanges();
    return fixture;
}

const selects = (fixture: ReturnType<typeof create>): MatSelect[] =>
    fixture.debugElement
        .queryAll(By.directive(MatSelect))
        .map((d) => d.componentInstance as MatSelect);

describe('RecordsOperationControlsComponent', () => {
    it('ダイヤの欄は formatCalendarLabel の表示で、選ぶと calendarChange を出す', async () => {
        const fixture = create();
        await fixture.whenStable();
        fixture.detectChanges();
        const spy = jest.fn();
        fixture.componentInstance.calendarChange.subscribe(spy);
        const [calendarSelect] = selects(fixture);
        expect(fixture.nativeElement).toHaveTextContent(
            '2026年3月14日改正 平日',
        );
        calendarSelect.selectionChange.emit({
            source: calendarSelect,
            value: 'c2',
        });
        expect(spy).toHaveBeenCalledWith('c2');
    });

    it('運用番号の欄は番号順で、100 を含まない。選ぶと operationNumberChange を出す', () => {
        const fixture = create();
        const spy = jest.fn();
        fixture.componentInstance.operationNumberChange.subscribe(spy);
        const operationSelect = selects(fixture)[1];
        operationSelect.open();
        fixture.detectChanges();
        const options = Array.from(document.querySelectorAll('mat-option')).map(
            (o) => o.textContent?.trim(),
        );
        expect(options).toEqual(['70', '71']);
        operationSelect.selectionChange.emit({
            source: operationSelect,
            value: '71',
        });
        expect(spy).toHaveBeenCalledWith('71');
    });
});
