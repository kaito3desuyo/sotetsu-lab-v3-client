import { TestBed } from '@angular/core/testing';
import { RecordsOperationTypeDaysComponent } from './records-operation-type-days.component';

const sighting = (id: string, vehicleType: string | null) => ({
    operationSightingId: id,
    formation: { vehicleType },
});

function create(sightingsByDate: Record<string, unknown[]>) {
    TestBed.configureTestingModule({
        imports: [RecordsOperationTypeDaysComponent],
    });
    const fixture = TestBed.createComponent(RecordsOperationTypeDaysComponent);
    fixture.componentRef.setInput('month', '2026-11');
    fixture.componentRef.setInput('sightingsByDate', sightingsByDate);
    fixture.detectChanges();
    return fixture;
}

describe('RecordsOperationTypeDaysComponent', () => {
    it('形式と日数を「12000 2 日」「不明 1 日」の形で並べ、割合は出さない', () => {
        const fixture = create({
            '2026-11-02': [sighting('a', '12000')],
            '2026-11-03': [sighting('b', '12000'), sighting('c', null)],
        });
        const el: HTMLElement = fixture.nativeElement;
        expect(el).toHaveTextContent('充当された形式');
        const rows = [...el.querySelectorAll('[data-testid="type-row"]')].map(
            (e) => [...e.children].map((c) => c.textContent?.trim()).join(' '),
        );
        expect(rows).toEqual(['12000 2 日', '不明 1 日']);
        expect(el.textContent).not.toContain('%');
    });

    it('目撃が無い月はカードを出さない', () => {
        const fixture = create({});
        expect(
            fixture.nativeElement.querySelector('[data-testid="type-days"]'),
        ).toBeNull();
    });
});
