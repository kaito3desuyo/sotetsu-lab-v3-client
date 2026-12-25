import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { MatSelect } from '@angular/material/select';
import { RecordsOperationControlsComponent } from './records-operation-controls.component';

const op = (operationNumber: string) => ({ operationNumber });

function create() {
    TestBed.configureTestingModule({
        imports: [RecordsOperationControlsComponent],
    });
    const fixture = TestBed.createComponent(RecordsOperationControlsComponent);
    fixture.componentRef.setInput('operations', [op('70'), op('71')]);
    fixture.componentRef.setInput('operationNumber', '70');
    fixture.detectChanges();
    return fixture;
}

const selects = (fixture: ReturnType<typeof create>): MatSelect[] =>
    fixture.debugElement
        .queryAll(By.directive(MatSelect))
        .map((d) => d.componentInstance as MatSelect);

describe('RecordsOperationControlsComponent', () => {
    it('欄は運用番号だけで、ダイヤの欄は無い', () => {
        const fixture = create();
        expect(selects(fixture)).toHaveLength(1);
        expect(
            fixture.nativeElement.querySelector(
                '[data-testid="calendar-select"]',
            ),
        ).toBeNull();
    });

    it('運用番号の欄は渡された順に出す。選ぶと operationNumberChange を出す', () => {
        const fixture = create();
        const spy = jest.fn();
        fixture.componentInstance.operationNumberChange.subscribe(spy);
        const operationSelect = selects(fixture)[0];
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
