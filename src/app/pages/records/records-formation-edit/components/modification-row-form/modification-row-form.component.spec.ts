import { ComponentFixture, TestBed } from '@angular/core/testing';
import { EditRow } from '../../utils/modification-edit.util';
import {
    ModificationDraft,
    ModificationRowFormComponent,
} from './modification-row-form.component';

const CARS = [
    { vehicleId: 'v1', vehicleNumber: '10701' },
    { vehicleId: 'v2', vehicleNumber: '10702' },
];

function setup(row: EditRow | null = null) {
    const fixture: ComponentFixture<ModificationRowFormComponent> =
        TestBed.createComponent(ModificationRowFormComponent);
    fixture.componentRef.setInput('row', row);
    fixture.componentRef.setInput('cars', CARS);
    fixture.componentRef.setInput('vehicleType', '10000');
    const confirmed: ModificationDraft[] = [];
    fixture.componentInstance.confirmed.subscribe((d) => confirmed.push(d));
    fixture.detectChanges();
    return { fixture, confirmed };
}

const buttons = (f: ComponentFixture<unknown>) =>
    Array.from(
        (f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>(
            'app-button button',
        ),
    );

describe('ModificationRowFormComponent', () => {
    it('塗り替えは塗装を選ぶまで反映できない', () => {
        const { fixture } = setup();

        expect(buttons(fixture)[1].disabled).toBe(true);
    });

    it('直す行の値を読み込み、そのまま反映すると同じ内容を返す', () => {
        const row: EditRow = {
            key: 'r0',
            modifiedOn: '2024-06-10',
            kind: 'platform-door',
            value: null,
            description: '対応',
            vehicles: ['10701'],
        };
        const { fixture, confirmed } = setup(row);

        buttons(fixture)[1].click();

        expect(confirmed).toEqual([
            {
                modifiedOn: '2024-06-10',
                kind: 'platform-door',
                value: null,
                description: '対応',
                vehicles: ['10701'],
            },
        ]);
    });

    it('対象を全部外すと案内を出して反映できない', () => {
        const row: EditRow = {
            key: 'r0',
            modifiedOn: null,
            kind: 'renewal',
            value: null,
            description: null,
            vehicles: 'all',
        };
        const { fixture } = setup(row);
        const all = (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="form-all"] input',
        ) as HTMLInputElement;

        all.click();
        fixture.detectChanges();

        expect(fixture.nativeElement as HTMLElement).toHaveTextContent(
            /対象の車両を選択してください/,
        );
        expect(buttons(fixture)[1].disabled).toBe(true);
    });

    it('日付が年月日そろわない入力途中は反映できず、そろえると反映できる', () => {
        const row: EditRow = {
            key: 'r0',
            modifiedOn: null,
            kind: 'renewal',
            value: null,
            description: null,
            vehicles: 'all',
        };
        const { fixture } = setup(row);
        const date = (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="form-date"]',
        ) as HTMLInputElement;
        let badInput = true;
        Object.defineProperty(date, 'validity', {
            configurable: true,
            get: () => ({ badInput }),
        });

        date.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(buttons(fixture)[1].disabled).toBe(true);

        badInput = false;
        date.value = '2024-05-01';
        date.dispatchEvent(new Event('input'));
        fixture.detectChanges();
        expect(buttons(fixture)[1].disabled).toBe(false);
    });

    it('説明は 500 字までしか入れられない（api の上限）', () => {
        const { fixture } = setup();
        const input = (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="form-description"]',
        ) as HTMLInputElement;

        expect(input).toHaveAttribute('maxlength', '500');
    });

    it('開いた時点から入力が変わると isModified が true になる', () => {
        const row: EditRow = {
            key: 'r0',
            modifiedOn: null,
            kind: 'renewal',
            value: null,
            description: null,
            vehicles: 'all',
        };
        const { fixture } = setup(row);
        expect(fixture.componentInstance.isModified()).toBe(false);

        const input = (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="form-description"]',
        ) as HTMLInputElement;
        input.value = 'x';
        input.dispatchEvent(new Event('input'));
        expect(fixture.componentInstance.isModified()).toBe(true);
    });
});
