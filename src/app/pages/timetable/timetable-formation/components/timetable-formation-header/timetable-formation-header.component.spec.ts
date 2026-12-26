import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { TimetableFormationHeaderComponent } from './timetable-formation-header.component';

describe('TimetableFormationHeaderComponent', () => {
    function create(inputs: Record<string, unknown>) {
        TestBed.configureTestingModule({
            imports: [TimetableFormationHeaderComponent],
            providers: [provideRouter([])],
        });
        const fixture = TestBed.createComponent(
            TimetableFormationHeaderComponent,
        );
        for (const [k, v] of Object.entries(inputs)) {
            fixture.componentRef.setInput(k, v);
        }
        fixture.detectChanges();
        return fixture;
    }
    const text = (f: { nativeElement: HTMLElement }): string =>
        f.nativeElement.textContent?.replace(/\s+/g, ' ') ?? '';

    it('編成・形式・会社と、その日の目撃の並びを出す', () => {
        const fixture = create({
            formationNumber: '8713',
            formation: { formationId: 'f', formationNumber: '8713' },
            annotation: '8000系・相鉄',
            sightings: [
                { time: '9:06', operationNumber: '55' },
                { time: '15:40', operationNumber: '59' },
            ],
        });
        const t = text(fixture);
        expect(t).toContain('8000系・相鉄');
        expect(t).toContain('9:06 55 で目撃');
        expect(t).toContain('15:40 59 で目撃');
    });

    it('運用番号のチップは見ている日の運用別時刻表へのリンク。明日の見込みは明日の運用 ID の行路図で開く', () => {
        const fixture = create({
            formationNumber: '8713',
            formation: { formationId: 'f', formationNumber: '8713' },
            sightings: [{ time: '09:06', operationNumber: '55' }],
            currentOperationNumber: '59',
            operationIdByNumber: { '55': 'op-55', '59': 'op-59' },
            tomorrowOperationNumber: '60',
            tomorrowOperationId: 'op-60-tomorrow',
            operationLinkAt: { date: '2026-11-11' },
        });
        const hrefs = Array.from(
            (fixture.nativeElement as HTMLElement).querySelectorAll(
                'app-operation-number-tag a',
            ),
        ).map((a) => a.getAttribute('href'));

        expect(hrefs).toEqual([
            '/timetable/operation;operation_number=55;date=2026-11-11',
            '/timetable/operation;operation_number=59;date=2026-11-11',
            '/operation/route-diagram;operation_id=op-60-tomorrow',
        ]);
    });

    it('運用 ID が分からなくても、チップは番号で運用別時刻表へのリンクにする', () => {
        const fixture = create({
            formationNumber: '8713',
            formation: { formationId: 'f', formationNumber: '8713' },
            currentOperationNumber: '59',
        });

        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-operation-number-tag a',
            ),
        ).toHaveAttribute('href', '/timetable/operation;operation_number=59');
    });

    it('いまの運用に根拠を添え、「?」を付ける', () => {
        const fixture = create({
            formation: { formationId: 'f' },
            currentOperationNumber: '55',
            currentBasisLabel: '順送り?',
            currentInferred: true,
        });
        const t = text(fixture);
        expect(t).toContain('55?');
        expect(t).toContain('（順送り?）');
    });

    it('運番変更のある日は、運用を「16K → 15K」とチップで並べる', () => {
        const fixture = create({
            formation: { formationId: 'f' },
            currentOperationNumber: '15K',
            currentBasisLabel: 'ダイヤの運番変更',
            operationChain: [
                { operationNumber: '16K', inferred: false },
                { operationNumber: '15K', inferred: false },
            ],
        });
        const chain = (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="operation-chain"]',
        );
        expect(chain).not.toBeNull();
        expect(chain?.querySelectorAll('app-operation-number-tag').length).toBe(
            2,
        );
        expect(chain?.textContent?.replace(/\s+/g, ' ')).toContain('16K → 15K');
    });
    it('その編成の記録へのリンクに、編成番号と見ている日の月を付ける', () => {
        const fixture = create({
            formationNumber: '8713',
            formation: { formationId: 'f', formationNumber: '8713' },
            operationLinkAt: { date: '2026-11-11' },
        });
        const link = (fixture.nativeElement as HTMLElement).querySelector(
            '[data-testid="records-link"]',
        );
        expect(link?.textContent).toContain('この編成の記録');
        expect(link).toHaveAttribute(
            'href',
            '/records/formation;formation_number=8713;month=2026-11',
        );
    });

    it('日付が無いときは month を付けない', () => {
        const fixture = create({
            formationNumber: '8713',
            formation: { formationId: 'f', formationNumber: '8713' },
        });
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                '[data-testid="records-link"]',
            ),
        ).toHaveAttribute('href', '/records/formation;formation_number=8713');
    });
    it('現在位置の列車が臨時のダイヤなら、種別の左隣に ◆ を出す', () => {
        const inputs = {
            formationNumber: '9705',
            formation: { formationId: 'f', formationNumber: '9705' },
            position: {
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
            },
            positionTripClasses: [
                {
                    tripClassId: 'tc-1',
                    tripClassName: '各停',
                    tripClassColor: '#00f',
                },
            ],
        };
        const mark = (f: { nativeElement: HTMLElement }) =>
            f.nativeElement.querySelector(
                '[data-testid="current-position"] app-special-trip-mark',
            );

        const special = create({
            ...inputs,
            specialCalendarIds: new Set(['sp-1']),
        });
        expect(mark(special)?.textContent?.trim()).toBe('◆');
    });

    it('現在位置の列車が定期のダイヤなら ◆ を出さない', () => {
        const f = create({
            formationNumber: '9705',
            formation: { formationId: 'f', formationNumber: '9705' },
            position: {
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
            },
            specialCalendarIds: new Set(['other']),
        });
        expect(
            f.nativeElement.querySelector(
                '[data-testid="current-position"] app-special-trip-mark',
            ),
        ).toBeNull();
    });

    it('編成番号の右に、その編成のお気に入りの星を置く', () => {
        const fixture = create({ formationNumber: '8713' });
        const star = (fixture.nativeElement as HTMLElement).querySelector(
            'app-favorite-toggle button',
        );
        expect(star).toHaveAttribute('aria-label', 'お気に入り');
        expect(star).toHaveAttribute('aria-pressed', 'false');
    });
});
