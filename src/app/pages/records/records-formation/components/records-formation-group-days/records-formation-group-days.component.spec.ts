import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OperationSightingDetailsDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-details.dto';
import { RecordsFormationGroupDaysComponent } from './records-formation-group-days.component';

let seq = 0;
const sighting = (
    operationNumber: string | null,
    inferred = false,
): OperationSightingDetailsDto =>
    ({
        operationSightingId: `s${++seq}`,
        operation: operationNumber ? { operationNumber } : undefined,
        sightedAsOperation: inferred
            ? { operationId: 'x', operationNumber: 'x' }
            : null,
    }) as OperationSightingDetailsDto;

function setup(
    month: string,
    sightingsByDate: Record<string, OperationSightingDetailsDto[]>,
): ComponentFixture<RecordsFormationGroupDaysComponent> {
    const fixture = TestBed.createComponent(RecordsFormationGroupDaysComponent);
    fixture.componentRef.setInput('month', month);
    fixture.componentRef.setInput('sightingsByDate', sightingsByDate);
    fixture.detectChanges();
    return fixture;
}

const q = (f: ComponentFixture<unknown>, selector: string) =>
    (f.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
const qa = (f: ComponentFixture<unknown>, selector: string) =>
    Array.from(
        (f.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(
            selector,
        ),
    );
const text = (e: HTMLElement | null) =>
    (e?.textContent ?? '').replace(/\s+/g, ' ').trim();

describe('RecordsFormationGroupDaysComponent', () => {
    it('目撃が 0 件の月は何も描かない', () => {
        const fixture = setup('2026-12', {});
        expect(q(fixture, '[data-testid="group-days"]')).toBeNull();
    });

    it('見出しと月を出す', () => {
        const fixture = setup('2026-12', { '2026-12-01': [sighting('71')] });
        expect(text(q(fixture, 'h2'))).toBe('充当された運用');
        expect(text(q(fixture, '[data-testid="group-days-month"]'))).toBe(
            '2026年12月',
        );
    });

    it('群ごとに群名と日数を並べ、推定があれば書き添える', () => {
        const fixture = setup('2026-12', {
            '2026-12-01': [sighting('71')],
            '2026-12-02': [sighting('72')],
            '2026-12-03': [sighting('81', true)],
        });
        const rows = qa(fixture, '[data-testid="group-row"]');
        expect(
            rows.map((r) =>
                text(
                    q(
                        { nativeElement: r } as never,
                        '[data-testid="group-name"]',
                    ),
                ),
            ),
        ).toEqual(['7群', '8群']);
        expect(text(rows[0])).toContain('2日');
        expect(text(rows[0])).not.toContain('うち推定');
        expect(text(rows[1])).toContain('1日（うち推定 1日）');
    });

    it('群の下に運番と日数を出し、「不明」の群は運番を出さない', () => {
        const fixture = setup('2026-12', {
            '2026-12-01': [sighting('71')],
            '2026-12-02': [sighting('70')],
            '2026-12-03': [sighting(null)],
        });
        const rows = qa(fixture, '[data-testid="group-row"]');
        const ops = (row: HTMLElement) =>
            Array.from(
                row.querySelectorAll<HTMLElement>(
                    '[data-testid="operation-days"]',
                ),
            ).map(text);
        expect(ops(rows[0])).toEqual(['70 1日', '71 1日']);
        expect(text(rows[1])).toContain('不明');
        expect(ops(rows[1])).toEqual([]);
    });

    it('運番の推定の日も書き添える', () => {
        const fixture = setup('2026-12', {
            '2026-12-01': [sighting('71', true), sighting('72')],
            '2026-12-02': [sighting('71')],
        });
        const ops = qa(fixture, '[data-testid="operation-days"]').map(text);
        expect(ops).toEqual(['71 2日（うち推定 1日）', '72 1日']);
    });

    it('横棒の長さは目撃のあった日数に対する割合で、推定の分は別の要素', () => {
        const fixture = setup('2026-12', {
            '2026-12-01': [sighting('71')],
            '2026-12-02': [sighting('71', true)],
            '2026-12-03': [sighting('81')],
            '2026-12-04': [sighting('81')],
        });
        const [seven, eight] = qa(fixture, '[data-testid="group-row"]');
        const bar = (row: HTMLElement, id: string) =>
            row.querySelector<HTMLElement>(`[data-testid="${id}"]`);
        expect(bar(seven, 'group-bar')).toHaveStyle({ width: '50%' });
        expect(bar(seven, 'group-bar-inferred')).toHaveStyle({ width: '25%' });
        // 推定の分は群の帯の右端に重ねる
        expect(bar(seven, 'group-bar-inferred')).toHaveStyle({ left: '25%' });
        expect(bar(eight, 'group-bar')).toHaveStyle({ width: '50%' });
        expect(bar(eight, 'group-bar-inferred')).toBeNull();
    });

    it('カードの下に目撃情報のある日数を出す', () => {
        const fixture = setup('2026-12', {
            '2026-12-01': [sighting('71'), sighting('81')],
            '2026-12-02': [sighting('71')],
        });
        expect(text(q(fixture, '[data-testid="sighted-days"]'))).toBe(
            '目撃情報のある日：2日',
        );
    });

    it('月と目撃を変えると中身が変わる', () => {
        const fixture = setup('2026-12', { '2026-12-01': [sighting('71')] });
        fixture.componentRef.setInput('month', '2026-11');
        fixture.componentRef.setInput('sightingsByDate', {
            '2026-11-01': [sighting('81')],
        });
        fixture.detectChanges();
        expect(text(q(fixture, '[data-testid="group-days-month"]'))).toBe(
            '2026年11月',
        );
        expect(qa(fixture, '[data-testid="group-name"]').map(text)).toEqual([
            '8群',
        ]);

        fixture.componentRef.setInput('sightingsByDate', {});
        fixture.detectChanges();
        expect(q(fixture, '[data-testid="group-days"]')).toBeNull();
    });
});
