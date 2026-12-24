import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { BehaviorSubject, of, throwError } from 'rxjs';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import {
    TimetableAllLineSpecialDaysDialogComponent,
    TimetableAllLineSpecialDaysDialogData,
} from './timetable-all-line-special-days-dialog.component';

describe('TimetableAllLineSpecialDaysDialogComponent', () => {
    const close = jest.fn();
    let fixture: ComponentFixture<TimetableAllLineSpecialDaysDialogComponent>;
    let root: HTMLElement;
    let findMany: jest.Mock;

    const baseData: TimetableAllLineSpecialDaysDialogData = {
        tripNumber: '6000',
        tripClass: { tripClassName: '各駅停車', tripClassColor: '#000000' },
        origin: { stationName: 'かしわ台', time: '04:39' },
        destination: { stationName: '横浜', time: '05:15' },
        today: '2026-12-24',
        detail: {
            mark: 'special',
            entries: [
                {
                    calendarName: '臨時A',
                    dates: '2027/1/1、2027/1/8',
                    dateKeys: ['2027-01-01', '2027-01-08'],
                },
            ],
        },
    };

    const create = (
        data: TimetableAllLineSpecialDaysDialogData,
        options: { wide?: boolean; calendarDates?: unknown } = {},
    ) => {
        findMany = jest.fn(() =>
            options.calendarDates === 'error'
                ? throwError(() => new Error('x'))
                : of(options.calendarDates ?? []),
        );
        const matches = new BehaviorSubject({ matches: !!options.wide });
        TestBed.configureTestingModule({
            imports: [
                TimetableAllLineSpecialDaysDialogComponent,
                NoopAnimationsModule,
            ],
            providers: [
                { provide: MAT_DIALOG_DATA, useValue: data },
                { provide: MatDialogRef, useValue: { close } },
                { provide: CalendarDateService, useValue: { findMany } },
                {
                    provide: BreakpointObserver,
                    useValue: {
                        observe: () => matches,
                        isMatched: () => !!options.wide,
                    },
                },
            ],
        });
        fixture = TestBed.createComponent(
            TimetableAllLineSpecialDaysDialogComponent,
        );
        fixture.detectChanges();
        root = fixture.nativeElement as HTMLElement;
    };
    const text = (selector: string) =>
        root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
    /** 始発側と終着側の文字（矢印の mat-icon を除く） */
    const endpoints = () =>
        [
            ...root.querySelectorAll(
                '[data-testid="endpoints"] > span.tw-whitespace-nowrap',
            ),
        ].map((e) => e.textContent?.replace(/\s+/g, ' ').trim());
    const entryRows = () =>
        [...root.querySelectorAll('[data-testid="entry"]')].map((e) =>
            [...e.children].map((c) => c.textContent?.trim()).join(' '),
        );
    const months = () =>
        [...root.querySelectorAll('[data-testid="calendar-month"] h3')].map(
            (h) => h.textContent?.trim(),
        );

    beforeEach(() => close.mockClear());

    it('1 行目に記号と「運転日注意」、2 行目に列車番号・種別・始発と終着を出す', () => {
        create(baseData);
        expect(text('[data-testid="dialog-kicker"]')).toBe('◆ 運転日注意');
        expect(root.querySelector('h2')).toHaveTextContent('6000');
        expect(root.querySelector('app-trip-class-chip')).toHaveTextContent(
            '各停',
        );
        expect(endpoints()).toEqual(['かしわ台 04:39', '横浜 05:15']);
        // 矢印は管理の列車の一覧と同じ mat-icon（読み上げからは外す）
        const arrow = root.querySelector('[data-testid="endpoints"] mat-icon');
        expect(arrow).toHaveTextContent('east');
        expect(arrow?.parentElement).toHaveAttribute('aria-hidden', 'true');
        expect(text('[data-testid="endpoints"]')).not.toContain('-');
    });

    it('日をまたぐ終着時刻は 24 時以降のまま出す', () => {
        create({
            ...baseData,
            destination: { stationName: '横浜', time: '24:10' },
        });
        expect(endpoints()).toEqual(['かしわ台 04:39', '横浜 24:10']);
    });

    it('◇ は 1 行目が「◇ 運転日注意」', () => {
        create({
            ...baseData,
            detail: { ...baseData.detail, mark: 'cancellable' },
        });
        expect(text('[data-testid="dialog-kicker"]')).toBe('◇ 運転日注意');
    });

    it('運転日の枠に運転日の印、日付の無い日には印を付けず、凡例は 1 つ', () => {
        create(baseData);
        const marked = [...root.querySelectorAll('[data-day-kind]')];
        expect(marked.map((e) => e.getAttribute('data-date'))).toEqual([
            '2027-01-01',
            '2027-01-08',
        ]);
        expect(
            marked.every((e) => e.getAttribute('data-day-kind') === 'run'),
        ).toBe(true);
        expect(root.querySelectorAll('[data-testid="legend"]')).toHaveLength(1);
        expect(text('[data-testid="legend"]')).toBe('運転日');
    });

    it('◇ は運休日の印と凡例「運休日」で、運休の行を出す', () => {
        create({
            ...baseData,
            detail: {
                mark: 'cancellable',
                entries: [
                    {
                        calendarName: '臨時A',
                        dates: '1/1',
                        dateKeys: ['2027-01-01'],
                    },
                    {
                        calendarName: '臨時B',
                        dates: '1/8',
                        dateKeys: ['2027-01-08'],
                    },
                ],
            },
        });
        expect(
            root
                .querySelector('[data-date="2027-01-01"]')
                ?.getAttribute('data-day-kind'),
        ).toBe('cancel');
        expect(text('[data-testid="legend"]')).toBe('運休日');
        expect(entryRows()).toEqual(['1/1 運休 臨時A', '1/8 運休 臨時B']);
    });

    it('運転日の無い臨時は「運転日なし」と出し、暦は空', () => {
        create({
            ...baseData,
            detail: {
                mark: 'special',
                entries: [{ calendarName: '臨時A', dates: '', dateKeys: [] }],
            },
        });
        expect(entryRows()).toEqual(['運転日なし 運転 臨時A']);
        expect(root.querySelectorAll('[data-day-kind]')).toHaveLength(0);
    });

    describe('月の数と送り', () => {
        const spread = (
            keys: string[],
        ): TimetableAllLineSpecialDaysDialogData => ({
            ...baseData,
            detail: {
                mark: 'special',
                entries: [{ calendarName: 'A', dates: 'x', dateKeys: keys }],
            },
        });
        const keys = [
            '2026-11-03',
            '2027-01-08',
            '2027-03-05',
            '2027-05-07',
            '2027-07-02',
        ];

        it('狭いと 1 か月。今日の月以後で最初の月から出し、‹ › で送る', () => {
            create(spread(keys));
            expect(months()).toEqual(['2027年1月']);
            (
                root.querySelector(
                    '[data-testid="calendar-next"]',
                ) as HTMLElement
            ).click();
            fixture.detectChanges();
            expect(months()).toEqual(['2027年3月']);
            expect(text('[data-testid="calendar-range"]')).toBe('2027年3月');
        });

        it('幅 600px 以上は 3 か月。範囲の帯に「年月〜月」を出す', () => {
            create(spread(keys), { wide: true });
            expect(months()).toEqual(['2027年1月', '2027年3月', '2027年5月']);
            expect(text('[data-testid="calendar-range"]')).toBe(
                '2027年1月〜5月',
            );
        });

        it('端では押せない。最後まで送ると、最後の月を含む組になる', () => {
            create(spread(keys), { wide: true });
            const prev = root.querySelector(
                '[data-testid="calendar-prev"]',
            ) as HTMLButtonElement;
            const next = root.querySelector(
                '[data-testid="calendar-next"]',
            ) as HTMLButtonElement;
            expect(prev.disabled).toBe(false);
            next.click();
            fixture.detectChanges();
            expect(months()).toEqual(['2027年3月', '2027年5月', '2027年7月']);
            expect(next.disabled).toBe(true);
            prev.click();
            prev.click();
            fixture.detectChanges();
            expect(prev.disabled).toBe(true);
        });

        it('月が 1 組に収まるときは送りの帯を出さない', () => {
            create(baseData);
            expect(
                root.querySelector('[data-testid="calendar-nav"]'),
            ).toBeNull();
        });

        it('今日以後に日付が無ければ、最後の月を含む組から出す', () => {
            create(spread(['2026-04-04', '2026-05-02']), { wide: true });
            expect(months()).toEqual(['2026年4月', '2026年5月']);
        });
    });

    describe('祝日と曜日の色', () => {
        const tone = (date: string) =>
            root
                .querySelector(`[data-date="${date}"]`)
                ?.getAttribute('data-tone');

        it('日曜と祝日は赤、土曜は青、平日は本文の色。祝日は findMany の期間で引く', () => {
            create(baseData, {
                calendarDates: [{ date: '2027-01-11', memo: '成人の日' }],
            });
            // 2027-01-01 は金曜、1/2 は土曜、1/3 は日曜、1/11 は月曜の祝日
            expect(tone('2027-01-01')).toBe('weekday');
            expect(tone('2027-01-02')).toBe('saturday');
            expect(tone('2027-01-03')).toBe('sunday');
            expect(tone('2027-01-11')).toBe('sunday');
            expect(tone('2027-01-12')).toBe('weekday');
            expect(root.querySelector('[data-date="2027-01-02"]')).toHaveClass(
                'tw-text-saturday',
            );
            expect(root.querySelector('[data-date="2027-01-03"]')).toHaveClass(
                'tw-text-sunday',
            );
            expect(root.querySelector('[data-date="2027-01-12"]')).toHaveClass(
                'tw-text-ink',
            );
            expect(findMany).toHaveBeenCalledWith({
                from: '2027-01-01',
                to: '2027-01-31',
            });
        });

        it('曜日の見出しは日曜始まりで、日曜は赤・土曜は青・平日は muted', () => {
            create(baseData);
            const heads = [...root.querySelectorAll('[role="columnheader"]')];
            expect(heads.map((h) => h.textContent?.trim())).toEqual([
                '日',
                '月',
                '火',
                '水',
                '木',
                '金',
                '土',
            ]);
            expect(heads[0]).toHaveClass('tw-text-sunday');
            expect(heads[6]).toHaveClass('tw-text-saturday');
            expect(heads[1]).toHaveClass('tw-text-muted');
        });

        it('1 日は金曜の列（6 列目）に置く', () => {
            create(baseData);
            const cells = [...root.querySelectorAll('[role="cell"]')];
            const index = cells.findIndex((c) =>
                c.querySelector('[data-date="2027-01-01"]'),
            );
            expect(index).toBe(5);
        });

        it('祝日が取れなくても暦は出る（赤は日曜のみ）', () => {
            create(baseData, { calendarDates: 'error' });
            expect(months()).toEqual(['2027年1月']);
            expect(tone('2027-01-11')).toBe('weekday');
        });
    });

    it('「閉じる」で閉じる', () => {
        create(baseData);
        const button = [...root.querySelectorAll('button')].find((b) =>
            b.textContent?.includes('閉じる'),
        ) as HTMLButtonElement;
        button.click();
        expect(close).toHaveBeenCalled();
    });
});
