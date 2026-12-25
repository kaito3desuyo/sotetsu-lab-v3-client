import { BreakpointObserver } from '@angular/cdk/layout';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { provideRouter } from '@angular/router';
import { FormationDayRow } from '../../utils/formation-day.util';
import { TimetableFormationTripListComponent } from './timetable-formation-trip-list.component';

const trip = (over: Partial<Extract<FormationDayRow, { kind: 'trip' }>> = {}) =>
    ({
        kind: 'trip',
        trip: {
            tripOperationListId: 't1',
            startStationId: 'a',
            endStationId: 'b',
            startTime: {
                timeId: 's',
                departureDays: 1,
                departureTime: '07:07:00',
            },
            endTime: { timeId: 'e', arrivalDays: 1, arrivalTime: '07:14:00' },
            trip: {
                tripId: 'x',
                tripNumber: '2515',
                tripClass: { tripClassId: 'c', tripClassName: '快速' },
                times: [
                    {
                        timeId: '1',
                        stationId: 'a',
                        stopSequence: 1,
                        pickupType: 0,
                        dropoffType: 0,
                        departureDays: 1,
                        departureTime: '07:07:00',
                    },
                    {
                        timeId: '2',
                        stationId: 'c',
                        stopSequence: 2,
                        pickupType: 1,
                        dropoffType: 1,
                    },
                ],
            },
        },
        operationId: 'op',
        operationNumber: '55',
        estimated: false,
        inferred: false,
        carriedOver: false,
        sightingTimes: [],
        ...over,
    }) as FormationDayRow;

function create(
    rows: FormationDayRow[],
    states: ('past' | 'running' | 'future')[] = [],
    wide = false,
): ComponentFixture<TimetableFormationTripListComponent> {
    TestBed.configureTestingModule({
        imports: [TimetableFormationTripListComponent],
        providers: [
            provideRouter([]),
            {
                provide: BreakpointObserver,
                useValue: {
                    observe: () => of({ matches: wide, breakpoints: {} }),
                },
            },
        ],
    });
    const fixture = TestBed.createComponent(
        TimetableFormationTripListComponent,
    );
    fixture.componentRef.setInput('rows', rows);
    fixture.componentRef.setInput('states', states);
    fixture.componentRef.setInput('stationNames', {
        a: 'いずみ野',
        b: '湘南台',
        c: '二俣川',
    });
    fixture.detectChanges();
    return fixture;
}
const text = (f: ComponentFixture<unknown>): string =>
    (f.nativeElement as HTMLElement).textContent ?? '';

describe('TimetableFormationTripListComponent', () => {
    describe('広い画面', () => {
        const el = (f: ComponentFixture<unknown>) =>
            f.nativeElement as HTMLElement;
        const click = (f: ComponentFixture<unknown>) => {
            el(f)
                .querySelector<HTMLButtonElement>('[data-testid="trip-toggle"]')
                ?.click();
            f.detectChanges();
        };

        it('押した列車の各駅の時刻を、行の中でなく右のカードに出す', () => {
            const fixture = create([trip()], ['future'], true);
            const detail = () =>
                el(fixture).querySelector('[data-testid="trip-detail"]');
            expect(detail()?.textContent).toContain('列車を選択すると');
            click(fixture);
            expect(
                detail()?.querySelector('[data-testid="trip-times"]'),
            ).not.toBeNull();
            expect(
                el(fixture).querySelector(
                    '[data-testid="trip-list"] [data-testid="trip-times"]',
                ),
            ).toBeNull();
        });

        it('同じ列車をもう一度押すと右のカードを空ける', () => {
            const fixture = create([trip()], ['future'], true);
            click(fixture);
            click(fixture);
            expect(
                el(fixture).querySelector(
                    '[data-testid="trip-detail"] [data-testid="trip-times"]',
                ),
            ).toBeNull();
        });
    });

    it('始発と終着の駅名と時刻を出し、走っている列車に印を付ける', () => {
        const fixture = create([trip()], ['running']);
        expect(text(fixture)).toMatch(/いずみ野\s*07:07/);
        expect(text(fixture)).toMatch(/湘南台\s*07:14/);
        expect(text(fixture)).toContain('走行中');
    });

    it('取り直しで行がずれても、開いた列車は開いたまま', () => {
        const fixture = create([trip()], ['future']);
        const el = fixture.nativeElement as HTMLElement;
        el.querySelector<HTMLButtonElement>(
            '[data-testid="trip-toggle"]',
        )?.click();
        fixture.detectChanges();
        // 前に別の列車が増える
        const other = trip();
        const earlier = {
            ...other,
            trip: {
                ...(other as { trip: object }).trip,
                tripOperationListId: 't0',
            },
        } as FormationDayRow;
        fixture.componentRef.setInput('rows', [earlier, trip()]);
        fixture.componentRef.setInput('states', ['future', 'future']);
        fixture.detectChanges();
        const buttons = el.querySelectorAll<HTMLButtonElement>(
            '[data-testid="trip-toggle"]',
        );
        expect(buttons[0]).toHaveAttribute('aria-expanded', 'false');
        expect(buttons[1]).toHaveAttribute('aria-expanded', 'true');
    });

    // 半透明にすると muted より薄い字になり、種別の色も薄れる（Fable のレビュー A6）。字だけを muted にする
    it('過ぎた列車は字を muted にし、行を半透明にしない', () => {
        const fixture = create([trip(), trip()], ['past', 'future']);
        const rows = (fixture.nativeElement as HTMLElement).querySelectorAll(
            'li[data-state]',
        );
        expect(rows[0].classList).toContain('tw-text-muted');
        expect(rows[0].classList).not.toContain('tw-opacity-50');
        expect(rows[1].classList).not.toContain('tw-text-muted');
        expect(
            rows[0].querySelector('[data-testid="trip-stations"]')?.classList,
        ).not.toContain('tw-text-ink');
    });

    it('推定の列車にも「推定」の字は出さない（切り替わりは区切りの行が示す）', () => {
        const fixture = create([trip({ estimated: true })], ['past']);
        expect(text(fixture)).not.toContain('推定');
    });

    it('目撃した列車に「目撃 HH:mm」を出す', () => {
        const fixture = create(
            [trip({ sightingTimes: ['2026-11-11T07:10:00+09:00'] })],
            ['past'],
        );
        expect(text(fixture)).toContain('目撃 07:10');
    });

    it('駅名と時刻を押しても開かない（開くのは右の矢羽根だけ）', () => {
        const fixture = create([trip()], ['future']);
        const el = fixture.nativeElement as HTMLElement;
        el.querySelector<HTMLElement>('[data-testid="trip-stations"]')?.click();
        fixture.detectChanges();
        expect(el.querySelector('[data-testid="trip-times"]')).toBeNull();
        expect(
            el.querySelector('[data-testid="trip-stations"]')?.tagName,
        ).not.toBe('BUTTON');
    });

    it('矢羽根のボタンは Material の mat-icon-button', () => {
        const fixture = create([trip()], ['future']);
        const el = fixture.nativeElement as HTMLElement;
        expect(
            el.querySelector('[data-testid="trip-toggle"]')?.classList,
        ).toContain('mat-mdc-icon-button');
    });

    it('矢羽根のボタンに「列車 番号 の各駅の時刻」の名前を付け、開くと aria-expanded が true になる', () => {
        const fixture = create([trip()], ['future']);
        const el = fixture.nativeElement as HTMLElement;
        const toggle = () =>
            el.querySelector<HTMLButtonElement>('[data-testid="trip-toggle"]')!;
        expect(toggle()).toHaveAttribute(
            'aria-label',
            '列車 2515 の各駅の時刻',
        );
        expect(toggle()).toHaveAttribute('aria-expanded', 'false');
        toggle().click();
        fixture.detectChanges();
        expect(toggle()).toHaveAttribute('aria-expanded', 'true');
    });

    it('行を押すと各駅の時刻が開き、通過は「通過」と出る', () => {
        const fixture = create([trip()], ['future']);
        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('[data-testid="trip-times"]')).toBeNull();
        el.querySelector<HTMLButtonElement>(
            '[data-testid="trip-toggle"]',
        )?.click();
        fixture.detectChanges();
        const times = el.querySelector('[data-testid="trip-times"]');
        expect(times?.textContent).toContain('07:07');
        expect(times?.textContent).toContain('通過');
    });

    it('同日引き継ぎの列車は運用番号に「?」を付けて出す', () => {
        const fixture = create(
            [trip({ carriedOver: true, inferred: true })],
            ['future'],
        );
        expect(text(fixture)).toContain('55?');
    });

    it('目撃に裏付けられない列車（inferred）も運用番号に「?」を付けて出す', () => {
        const fixture = create([trip({ inferred: true })], ['future']);
        expect(text(fixture)).toContain('55?');
    });

    it('過ぎた扱い（estimated）だけで inferred でなければ「?」を付けない', () => {
        const fixture = create([trip({ estimated: true })], ['future']);
        expect(text(fixture)).not.toContain('55?');
    });

    it('推定でない列車は運用番号を「?」なしで出す', () => {
        const fixture = create([trip()], ['future']);
        const tag = (fixture.nativeElement as HTMLElement).querySelector(
            'app-operation-number-tag',
        );
        expect(tag?.textContent?.trim()).toBe('55');
    });

    it('unknown の行の文言と投稿への導線', () => {
        const fixture = create([
            {
                kind: 'unknown',
                lastOperationNumber: '55',
                evictedBy: {
                    formationNumber: '8711',
                    sightingTime: '2026-11-11T15:20:00+09:00',
                },
            },
        ]);
        expect(text(fixture).replace(/\s+/g, ' ')).toContain(
            '15:20 に 8711 が 55 で目撃されるまでは 55 でした。その後の運用は分かりません。',
        );
        const emitted: string[] = [];
        fixture.componentInstance.postRequested.subscribe((v) =>
            emitted.push(v),
        );
        (fixture.nativeElement as HTMLElement)
            .querySelector<HTMLButtonElement>('[data-testid="post-link"]')
            ?.click();
        expect(emitted).toEqual(['55']);
    });

    it('途中の unknown（あとに swap がある）からの投稿は運用番号を渡さない', () => {
        const fixture = create([
            {
                kind: 'unknown',
                lastOperationNumber: '63',
                evictedBy: {
                    formationNumber: '10701',
                    sightingTime: '2026-11-17T14:21:00+09:00',
                },
            },
            {
                kind: 'swap',
                sightingTime: '2026-11-17T18:00:00+09:00',
                toOperationNumber: '69',
                fromFormationNumber: null,
            },
        ]);
        const emitted: string[] = [];
        fixture.componentInstance.postRequested.subscribe((v) =>
            emitted.push(v),
        );
        (fixture.nativeElement as HTMLElement)
            .querySelector<HTMLButtonElement>('[data-testid="post-link"]')
            ?.click();
        expect(emitted).toEqual(['']);
    });

    it('運用番号のチップは見ている日の運用別時刻表へのリンク（列車の行・運番変更・交換）', () => {
        const fixture = create([
            trip({ carriedOver: true, operationId: 'op-55' }),
            { kind: 'transfer', from: '16K', to: '15K', stationId: 'b' },
            {
                kind: 'swap',
                sightingTime: '2026-11-11T15:40:00+09:00',
                toOperationNumber: '59',
                fromFormationNumber: null,
            },
        ]);
        fixture.componentRef.setInput('operationLinkAt', {
            date: '2026-11-11',
        });
        fixture.detectChanges();
        const hrefs = Array.from(
            (fixture.nativeElement as HTMLElement).querySelectorAll(
                'app-operation-number-tag a',
            ),
        ).map((a) => a.getAttribute('href'));

        expect(hrefs).toEqual(
            ['55', '16K', '15K', '59'].map(
                (n) =>
                    `/timetable/operation;operation_number=${n};date=2026-11-11`,
            ),
        );
    });

    it('明日の見込みでは、明日のダイヤの形で開く', () => {
        const fixture = create([trip({ carriedOver: true })]);
        fixture.componentRef.setInput('operationLinkAt', { calendarId: 'c2' });
        fixture.detectChanges();
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-operation-number-tag a',
            ),
        ).toHaveAttribute(
            'href',
            '/timetable/operation;operation_number=55;calendar_id=c2',
        );
    });

    it('unknown の行の、ほかの編成の番号はその日の編成別時刻表へのリンク', () => {
        const fixture = create([
            {
                kind: 'unknown',
                lastOperationNumber: '55',
                evictedBy: {
                    formationNumber: '8711',
                    sightingTime: '2026-11-11T15:20:00+09:00',
                },
            },
        ]);
        fixture.componentRef.setInput('date', '2026-11-11');
        fixture.detectChanges();

        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'a[href*="/timetable/formation"]',
            ),
        ).toHaveAttribute(
            'href',
            '/timetable/formation;formation_number=8711;date=2026-11-11',
        );
    });

    it('運用が決まっていない差し替えは「HH:mm の目撃により X から差し替え」と出し、X は編成別時刻表へのリンク', () => {
        const fixture = create([
            {
                kind: 'swap',
                sightingTime: '2026-11-11T07:45:00+09:00',
                toOperationNumber: null,
                fromFormationNumber: '4114',
            },
        ]);
        fixture.componentRef.setInput('date', '2026-11-11');
        fixture.detectChanges();
        expect(text(fixture).replace(/\s+/g, '')).toContain(
            '07:45の目撃により4114から差し替え',
        );
        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'a[href*="/timetable/formation"]',
            ),
        ).toHaveAttribute(
            'href',
            '/timetable/formation;formation_number=4114;date=2026-11-11',
        );
    });

    it('同じ運用の差し替えで前の編成が分からなければ「HH:mm の目撃により差し替え」と出す', () => {
        const fixture = create([
            {
                kind: 'swap',
                sightingTime: '2026-11-11T07:45:00+09:00',
                toOperationNumber: null,
                fromFormationNumber: null,
            },
        ]);
        const t = text(fixture).replace(/\s+/g, '');
        expect(t).toContain('07:45の目撃により差し替え');
        expect(t).not.toContain('から差し替え');
    });

    it('別の運用へ移る差し替えに前の編成があれば「51K に変更（4114 と差し替え）」と出す', () => {
        const fixture = create([
            {
                kind: 'swap',
                sightingTime: '2026-11-11T07:45:00+09:00',
                toOperationNumber: '51K',
                fromFormationNumber: '4114',
            },
        ]);
        const t = text(fixture).replace(/\s+/g, '');
        expect(t).toContain('07:45の目撃により51Kに変更（4114と差し替え）');
        expect(t).not.toContain('4114から');
        // 「（」と編成番号の間に flex の隙間を作らないよう、1 つの inline の要素にまとめる
        const link = (fixture.nativeElement as HTMLElement).querySelector(
            'a[href*="/timetable/formation"]',
        ) as HTMLElement;
        const wrap = link.closest('span') as HTMLElement;
        expect(wrap.textContent?.replace(/\s+/g, '')).toBe(
            'に変更（4114と差し替え）',
        );
        expect(wrap.querySelector('a')).toBe(link);
    });

    it('別の運用へ移る差し替えに前の編成が無ければ「51K に変更」だけ出す', () => {
        const fixture = create([
            {
                kind: 'swap',
                sightingTime: '2026-11-11T07:45:00+09:00',
                toOperationNumber: '51K',
                fromFormationNumber: null,
            },
        ]);
        const t = text(fixture).replace(/\s+/g, '');
        expect(t).toContain('07:45の目撃により51Kに変更');
        expect(t).not.toContain('差し替え');
        expect(t).not.toContain('（');
    });

    it('入出庫・運番変更・車両交換の帯を出す', () => {
        const fixture = create([
            { kind: 'depot', label: 'out', stationId: 'a', time: '07:07' },
            { kind: 'transfer', from: '16K', to: '15K', stationId: 'b' },
            {
                kind: 'swap',
                sightingTime: '2026-11-11T15:40:00+09:00',
                toOperationNumber: '59',
                fromFormationNumber: null,
            },
            { kind: 'depot', label: 'in', stationId: 'b', time: '21:17' },
        ]);
        const t = text(fixture).replace(/\s+/g, ' ');
        expect(t).toContain('○ いずみ野 07:07 出庫');
        expect(t).toContain('湘南台 で運番変更');
        expect(t.replace(/\s+/g, '')).toContain('15:40の目撃により59に変更');
        expect(t).toContain('△ 湘南台 21:17 入庫');
    });
});

describe('TimetableFormationTripListComponent（臨時の列車の ◆）', () => {
    const withCalendar = (calendarId: string | null) => {
        const base = trip() as Extract<FormationDayRow, { kind: 'trip' }>;
        return {
            ...base,
            trip: {
                ...base.trip,
                trip: { ...base.trip.trip, calendarId },
            },
        } as FormationDayRow;
    };
    const marks = (f: ComponentFixture<unknown>) =>
        (f.nativeElement as HTMLElement).querySelectorAll(
            '[data-testid="trip-list"] app-special-trip-mark',
        );

    it('臨時のダイヤの列車の行にだけ、種別の左隣に ◆ を出す', () => {
        const f = create(
            [withCalendar('sp-1'), withCalendar('reg')],
            ['future', 'future'],
        );
        f.componentRef.setInput('specialCalendarIds', new Set(['sp-1']));
        f.detectChanges();

        expect(marks(f)).toHaveLength(1);
        expect(marks(f)[0].textContent?.trim()).toBe('◆');
        expect(marks(f)[0].nextElementSibling?.tagName).toBe('APP-TRIP-LABEL');
        const rows = (f.nativeElement as HTMLElement).querySelectorAll(
            '[data-testid="trip-list"] > li',
        );
        expect(rows[0].querySelector('app-special-trip-mark')).not.toBeNull();
        expect(rows[1].querySelector('app-special-trip-mark')).toBeNull();
    });

    it('広い画面の右カードの見出しにも、臨時の列車なら種別の左隣に ◆ を出す', () => {
        const f = create([withCalendar('sp-1')], ['future'], true);
        f.componentRef.setInput('specialCalendarIds', new Set(['sp-1']));
        f.detectChanges();
        const detail = () =>
            (f.nativeElement as HTMLElement).querySelector(
                '[data-testid="trip-detail"]',
            );
        (f.nativeElement as HTMLElement)
            .querySelector<HTMLButtonElement>('[data-testid="trip-toggle"]')
            ?.click();
        f.detectChanges();

        const mark = detail()?.querySelector('app-special-trip-mark');
        expect(mark?.textContent?.trim()).toBe('◆');
        expect(mark?.nextElementSibling?.tagName).toBe('APP-TRIP-LABEL');
    });

    it('広い画面の右カードの見出しは、定期の列車なら ◆ を出さない', () => {
        const f = create([withCalendar('reg')], ['future'], true);
        f.componentRef.setInput('specialCalendarIds', new Set(['sp-1']));
        f.detectChanges();
        (f.nativeElement as HTMLElement)
            .querySelector<HTMLButtonElement>('[data-testid="trip-toggle"]')
            ?.click();
        f.detectChanges();

        expect(
            (f.nativeElement as HTMLElement).querySelector(
                '[data-testid="trip-detail"] app-special-trip-mark',
            ),
        ).toBeNull();
    });

    it('臨時の id が渡されなければ ◆ を出さない', () => {
        const f = create([withCalendar('sp-1')], ['future']);

        expect(marks(f)).toHaveLength(0);
    });
});
