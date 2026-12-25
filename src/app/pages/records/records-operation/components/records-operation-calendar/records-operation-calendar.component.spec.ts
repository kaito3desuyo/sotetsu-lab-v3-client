import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecordsOperationCalendarComponent } from './records-operation-calendar.component';

// api が返す形（編成を持つ）
const sighting = (
    id: string,
    formationNumber: string | null,
    extra: Record<string, unknown> = {},
) => ({
    operationSightingId: id,
    formation: formationNumber ? { formationNumber } : undefined,
    ...extra,
});

function create(
    sightingsByDate: Record<string, unknown[]>,
    extra: Record<string, unknown> = {},
) {
    TestBed.configureTestingModule({
        imports: [RecordsOperationCalendarComponent],
        providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(RecordsOperationCalendarComponent);
    fixture.componentRef.setInput('operationNumber', '70');
    fixture.componentRef.setInput('month', '2026-11');
    fixture.componentRef.setInput('today', '2026-11-19');
    fixture.componentRef.setInput('sightingsByDate', sightingsByDate);
    for (const [k, v] of Object.entries(extra)) {
        fixture.componentRef.setInput(k, v);
    }
    fixture.detectChanges();
    return fixture;
}
const cell = (fixture: { nativeElement: HTMLElement }, date: string) =>
    fixture.nativeElement.querySelector<HTMLElement>(`[data-date="${date}"]`)!;
const squash = (s: string | null | undefined) => s?.replace(/\s+/g, '');

describe('RecordsOperationCalendarComponent', () => {
    it('曜日を日から土の順に出す', () => {
        const fixture = create({});
        const headers = [
            ...fixture.nativeElement.querySelectorAll('[role="columnheader"]'),
        ].map((e) => (e as HTMLElement).textContent?.trim());
        expect(headers).toEqual(['日', '月', '火', '水', '木', '金', '土']);
    });

    it('目撃のある日のマスはその日の運用別時刻表へのリンクになり、無い日はリンクにならない', () => {
        const fixture = create({ '2026-11-02': [sighting('a', '12101')] });
        const withSighting = cell(fixture, '2026-11-02');
        expect(withSighting.tagName).toBe('A');
        expect(withSighting).toHaveAttribute('data-testid', 'day-link');
        expect(withSighting).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=70;date=2026-11-02',
        );
        const without = cell(fixture, '2026-11-03');
        expect(without.tagName).not.toBe('A');
        expect(without).toHaveAttribute('data-testid', 'day-plain');
    });

    it('編成番号を受け持った順に並べ、2 個目から「›」を前に置く', () => {
        const fixture = create({
            '2026-11-02': [sighting('a', '12101'), sighting('b', '12102')],
        });
        expect(squash(cell(fixture, '2026-11-02').textContent)).toBe(
            '2' + '12101' + '›' + '12102',
        );
    });

    it('狭い画面では編成を 1 行に 1 つ並べ、「›」を隠す（5 桁の番号に「›」を足すとマスからはみ出す）', () => {
        const fixture = create({
            '2026-11-02': [sighting('a', '12101'), sighting('b', '12102')],
        });
        const items = Array.from(
            cell(fixture, '2026-11-02').querySelectorAll(
                '[data-testid="formation-item"]',
            ),
        );
        expect(items).toHaveLength(2);
        items.forEach((item) =>
            expect(item).toHaveClass('tw-w-full', 'sm:tw-w-auto'),
        );
        const separator = items[1].querySelector('[aria-hidden="true"]');
        expect(separator).toHaveClass('tw-hidden', 'sm:tw-inline');
    });

    it('マスの中に別のリンクを入れない', () => {
        const fixture = create({ '2026-11-02': [sighting('a', '12101')] });
        expect(cell(fixture, '2026-11-02').querySelector('a')).toBeNull();
    });

    it('途中入出庫の写しで同じ編成が続くときは 1 つにまとめ、目撃があれば「?」を付けない', () => {
        const copy = { sightedAsOperation: { operationId: 'o' } };
        const fixture = create({
            '2026-11-02': [
                sighting('a', '5188'),
                sighting('b', '5188', copy),
                sighting('c', '5188', copy),
            ],
        });
        const items = [
            ...cell(fixture, '2026-11-02').querySelectorAll(
                '[data-testid="formation-entry"]',
            ),
        ].map((e) => squash(e.textContent));
        expect(items).toEqual(['5188']);
    });

    it('推定の目撃（sightedAsOperation 付き）の編成番号には「?」が付き、直接の目撃には付かない', () => {
        const fixture = create({
            '2026-11-02': [
                sighting('a', '12101'),
                sighting('b', '12102', {
                    sightedAsOperation: { operationId: 'o' },
                }),
            ],
        });
        const items = [
            ...cell(fixture, '2026-11-02').querySelectorAll(
                '[data-testid="formation-entry"]',
            ),
        ].map((e) => squash(e.textContent?.replace('（推測）', '')));
        expect(items).toEqual(['12101', '12102?']);
    });

    it('推定の編成番号と「?」の間に空白を入れず、「?」の後ろに読み上げ用の（推測）を添える', () => {
        const fixture = create({
            '2026-11-02': [
                sighting('b', '12102', {
                    sightedAsOperation: { operationId: 'o' },
                }),
            ],
        });
        const entry = cell(fixture, '2026-11-02').querySelector<HTMLElement>(
            '[data-testid="formation-entry"]',
        )!;
        const sr = entry.querySelector('.tw-sr-only')!;
        expect(sr).toHaveTextContent('（推測）');
        expect(entry.textContent?.replace(sr.textContent!, '')).toContain(
            '12102?',
        );
    });

    it('編成が付いていない目撃は「不明」と出し、マスはリンクのままにする', () => {
        const fixture = create({ '2026-11-02': [sighting('a', null)] });
        const day = cell(fixture, '2026-11-02');
        expect(day.tagName).toBe('A');
        expect(
            day.querySelector('[data-testid="unknown-formation"]'),
        ).toHaveTextContent('不明');
    });

    it('運行しない日（serviceDays が false）は薄くし、リンクにせず、編成も出さない', () => {
        const fixture = create(
            { '2026-11-04': [sighting('a', '12101')] },
            { serviceDays: { '2026-11-04': false, '2026-11-05': true } },
        );
        const off = cell(fixture, '2026-11-04');
        expect(off.tagName).not.toBe('A');
        expect(off).toHaveAttribute('data-testid', 'day-off');
        expect(off.className).toContain('tw-opacity-40');
        expect(squash(off.textContent)).toBe('4運行しない日');
        expect(off.querySelector('.tw-sr-only')).toHaveTextContent(
            '運行しない日',
        );
        // true の日と、serviceDays に無い日は運行する日
        expect(cell(fixture, '2026-11-05')).toHaveAttribute(
            'data-testid',
            'day-plain',
        );
        expect(cell(fixture, '2026-11-06')).toHaveAttribute(
            'data-testid',
            'day-plain',
        );
    });

    it('月の外の枠は空で、月の日数ぶんのマスだけがある', () => {
        const fixture = create({});
        expect(
            fixture.nativeElement.querySelectorAll('[data-date]').length,
        ).toBe(30);
    });

    it('日曜と祝日は赤、土曜は青の印を付け、祝日名を添える', () => {
        const fixture = create({}, { holidays: { '2026-11-03': '文化の日' } });
        const number = (date: string) =>
            cell(fixture, date).querySelector(
                '[data-testid="day-number"]',
            ) as HTMLElement;
        expect(number('2026-11-03')).toHaveAttribute('data-tone', 'sunday');
        expect(number('2026-11-07')).toHaveAttribute('data-tone', 'saturday');
        expect(number('2026-11-08')).toHaveAttribute('data-tone', 'sunday');
        expect(number('2026-11-04')).toHaveAttribute('data-tone', 'weekday');
        expect(number('2026-11-07').className).toContain('tw-text-saturday');
        expect(number('2026-11-08').className).toContain('tw-text-sunday');
        expect(cell(fixture, '2026-11-03')).toHaveTextContent('文化の日');
        expect(
            cell(fixture, '2026-11-03').querySelector(
                '[data-testid="holiday-name"]',
            )!.className,
        ).toContain('tw-text-sunday');
    });

    it('見出しは日曜が赤、土曜が青、平日は灰', () => {
        const fixture = create({});
        const headers = [
            ...fixture.nativeElement.querySelectorAll('[role="columnheader"]'),
        ] as HTMLElement[];
        expect(headers[0].className).toContain('tw-text-sunday');
        expect(headers[6].className).toContain('tw-text-saturday');
        expect(headers[1].className).toContain('tw-text-muted');
    });

    it('1 日（日曜）は 1 列目に置く', () => {
        const fixture = create({});
        const firstRow = fixture.nativeElement.querySelectorAll(
            '[role="row"]',
        )[1] as HTMLElement;
        const cells = firstRow.querySelectorAll('[role="cell"]');
        expect(
            cells[0].querySelector('[data-date="2026-11-01"]'),
        ).not.toBeNull();
    });

    it('今日のマスに今日の印を付ける', () => {
        const fixture = create({});
        expect(
            cell(fixture, '2026-11-19').querySelector(
                '[data-testid="day-number"]',
            )!,
        ).toHaveAttribute('data-today', 'true');
    });

    it('前の月・次の月のボタンで shift を出す', () => {
        const fixture = create({}, { canGoPrev: true, canGoNext: true });
        const emitted: number[] = [];
        fixture.componentInstance.shift.subscribe((d: number) =>
            emitted.push(d),
        );
        fixture.nativeElement
            .querySelector('[data-testid="calendar-prev"]')
            .click();
        fixture.nativeElement
            .querySelector('[data-testid="calendar-next"]')
            .click();
        expect(emitted).toEqual([-1, 1]);
    });

    it('canGoPrev・canGoNext が false なら、それぞれのボタンが無効', () => {
        const fixture = create({}, { canGoPrev: false, canGoNext: false });
        const q = (id: string) =>
            fixture.nativeElement.querySelector(`[data-testid="${id}"]`);
        expect(q('calendar-prev').disabled).toBe(true);
        expect(q('calendar-next').disabled).toBe(true);
    });

    it('showGrid が false なら月の移動だけを出し、マスは出さない', () => {
        const fixture = create({}, { showGrid: false });
        expect(
            fixture.nativeElement.querySelector('[data-testid="calendar-nav"]'),
        ).not.toBeNull();
        expect(
            fixture.nativeElement.querySelector(
                '[data-testid="records-calendar"]',
            ),
        ).toBeNull();
        // 表との区切りの線は引かない
        expect(
            fixture.nativeElement.querySelector('[data-testid="calendar-nav"]')
                .classList,
        ).toContain('tw-border-b-0');
    });
});
