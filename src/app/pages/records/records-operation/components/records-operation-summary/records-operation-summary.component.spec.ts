import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecordsOperationSummaryComponent } from './records-operation-summary.component';

function create(inputs: Record<string, unknown>) {
    TestBed.configureTestingModule({
        imports: [RecordsOperationSummaryComponent],
        providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(RecordsOperationSummaryComponent);
    const base = {
        operationNumber: '70',
        today: '2026-12-08',
        todayEntry: null,
        lastEntry: null,
    };
    for (const [k, v] of Object.entries({ ...base, ...inputs })) {
        fixture.componentRef.setInput(k, v);
    }
    fixture.detectChanges();
    return fixture;
}
const text = (f: ReturnType<typeof create>): string =>
    f.nativeElement.textContent as string;

describe('RecordsOperationSummaryComponent', () => {
    it('運用番号を出し、ダイヤの名前は出さない', () => {
        const fixture = create({});
        expect(text(fixture)).toContain('70');
        expect(
            fixture.nativeElement.querySelector('[data-testid="annotation"]'),
        ).toBeNull();
    });

    it('今日の編成を「今日」の行に出し、運用別時刻表（日付なし）へリンクする', () => {
        const fixture = create({
            todayEntry: {
                formationNumber: '12101',
                inferred: false,
                date: '2026-12-08',
            },
        });
        expect(text(fixture)).toContain('今日');
        expect(text(fixture)).toContain('12/08');
        expect(text(fixture)).toContain('12101');
        expect(text(fixture)).not.toContain('?');
        expect(
            fixture.nativeElement.querySelector('[data-testid="summary-link"]'),
        ).toHaveAttribute('href', '/timetable/operation;operation_number=70');
    });

    it('推定の編成には番号のあとに「?」を付ける', () => {
        const fixture = create({
            todayEntry: {
                formationNumber: '12101',
                inferred: true,
                date: '2026-12-08',
            },
        });
        expect(text(fixture)).toContain('12101');
        expect(text(fixture)).toContain('?');
    });

    it('今日の目撃が無ければ「今日の目撃はまだありません」と出す', () => {
        const fixture = create({
            todayEntry: {
                formationNumber: null,
                inferred: false,
                date: '2026-12-08',
            },
        });
        expect(text(fixture)).toContain('今日の目撃はまだありません');
    });

    it('最後の目撃は「最後の目撃」と M/d で出し、その日の運用別時刻表へリンクする', () => {
        const fixture = create({
            lastEntry: {
                formationNumber: '12103',
                inferred: false,
                date: '2026-11-20',
            },
        });
        expect(text(fixture)).toContain('最後の目撃');
        expect(text(fixture)).toContain('11/20');
        expect(
            fixture.nativeElement.querySelector('[data-testid="summary-link"]'),
        ).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=70;date=2026-11-20',
        );
    });

    it('今年でない日には年を付ける', () => {
        const fixture = create({
            lastEntry: {
                formationNumber: '12103',
                inferred: false,
                date: '2025-11-20',
            },
        });
        expect(text(fixture)).toContain('2025/11/20');
    });

    it('取得に失敗したときは失敗の文を出し、「今日の目撃はまだありません」とは出さない', () => {
        const fixture = create({
            summaryError: true,
            todayEntry: null,
        });
        expect(text(fixture)).toContain('最新の目撃を読み込めませんでした');
        expect(text(fixture)).not.toContain('今日の目撃はまだありません');
    });

    it('今日も最後の目撃も無いときは「この月の目撃はありません」だけを出し、リンクは出さない', () => {
        const fixture = create({});
        expect(text(fixture)).toContain('この月の目撃はありません');
        expect(
            fixture.nativeElement.querySelector('[data-testid="summary-link"]'),
        ).toBeNull();
    });

    it('showEmptyNote が false なら「この月の目撃はありません」を出さない', () => {
        const fixture = create({ showEmptyNote: false });
        expect(text(fixture)).not.toContain('この月の目撃はありません');
    });
});
