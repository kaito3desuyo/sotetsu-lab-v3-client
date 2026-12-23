import { TestBed } from '@angular/core/testing';
import { patchState } from '@ngrx/signals';
import { unprotected } from '@ngrx/signals/testing';
import { Observable, of, Subject } from 'rxjs';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { UserState } from 'src/app/global-states/user.state';
import { provideRouter } from '@angular/router';
import { TripLabelComponent } from './trip-label.component';

describe('TripLabelComponent', () => {
    beforeEach(() => {
        TestBed.configureTestingModule({
            providers: [provideRouter([{ path: '**', children: [] }])],
        });
    });

    const render = (link?: unknown[]) => {
        const fixture = TestBed.createComponent(TripLabelComponent);
        fixture.componentRef.setInput('tripClassName', '各停');
        fixture.componentRef.setInput('tripClassColor', '#000000');
        fixture.componentRef.setInput('tripNumber', '6000');
        fixture.componentRef.setInput('link', link);
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    };

    it('列車番号のリンクは押せる範囲を 24px の高さに広げるクラスが付く（WCAG 2.5.8）', () => {
        const el = render(['/timetable/all-line', { calendar_id: 'c-1' }]);

        expect(el.querySelector('a[data-trip-number]')?.classList).toContain(
            'app-hit-area',
        );
    });

    it('列車番号だけを下線付きのリンクにする（種別チップはリンクの外）', () => {
        const el = render([
            '/timetable/all-line',
            { calendar_id: 'c1', trip_direction: 0, trip_block_id: 'b1' },
        ]);
        const anchor = el.querySelector('a');
        expect(anchor?.textContent?.trim()).toBe('6000');
        expect(anchor?.classList).toContain('tw-underline');
        expect(anchor?.getAttribute('href')).toContain('/timetable/all-line');
        expect(anchor?.getAttribute('href')).toContain('trip_block_id=b1');
        expect(anchor?.querySelector('app-trip-class-chip')).toBeNull();
        expect(el.querySelector('app-trip-class-chip')?.textContent).toContain(
            '各停',
        );
    });

    it('link の値が undefined なら href にそのキーを出さない', () => {
        const el = render([
            '/timetable/all-line',
            { calendar_id: undefined, trip_direction: 0 },
        ]);
        const href = el.querySelector('a')?.getAttribute('href') ?? '';
        expect(href).not.toContain('calendar_id');
        expect(href).not.toContain('undefined');
    });

    it('link が無ければリンクにせず下線も引かない', () => {
        const el = render(undefined);
        expect(el.querySelector('a')).toBeNull();
        const number = el.querySelector('[data-trip-number]');
        expect(number?.textContent?.trim()).toBe('6000');
        expect(number?.classList).not.toContain('tw-underline');
    });

    it('リンクは「列車 {番号}」の名前を持ち、span には付けない', () => {
        const linked = render(['/timetable/all-line', { trip_direction: 0 }]);
        expect(linked.querySelector('a')).toHaveAttribute(
            'aria-label',
            '列車 6000',
        );

        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            providers: [provideRouter([{ path: '**', children: [] }])],
        });
        const plain = render();
        expect(plain.querySelector('a')).toBeNull();
        expect(plain.querySelector('[data-trip-number]')).not.toHaveAttribute(
            'aria-label',
        );
    });

    describe('編集メニュー', () => {
        const link = [
            '/timetable/all-line',
            { calendar_id: 'c1', trip_direction: 0, trip_block_id: 'b1' },
        ];
        const edit = {
            trip: { calendarId: 'c1', tripBlockId: 'b1' },
            selected: { calendarId: 'c1', isSpecial: false },
        };

        let specials$: Observable<SpecialCalendarDetailsDto[]>;
        const findManySpecial = jest.fn(() => specials$);

        beforeEach(() => {
            specials$ = of([]);
            findManySpecial.mockClear();
            TestBed.configureTestingModule({
                providers: [
                    { provide: CalendarService, useValue: { findManySpecial } },
                ],
            });
        });

        const renderWith = (role: string | null, withEdit: boolean) => {
            patchState(unprotected(TestBed.inject(UserState)), { role });
            const fixture = TestBed.createComponent(TripLabelComponent);
            fixture.componentRef.setInput('tripClassName', '各停');
            fixture.componentRef.setInput('tripClassColor', '#000000');
            fixture.componentRef.setInput('tripNumber', '6000');
            fixture.componentRef.setInput('link', link);
            if (withEdit) fixture.componentRef.setInput('edit', edit);
            fixture.detectChanges();
            fixture.detectChanges();
            return fixture;
        };

        const items = () =>
            Array.from(
                document.querySelectorAll<HTMLElement>('[role="menuitem"]'),
            );

        it('権限があり edit があれば、押すとメニューが開く（リンクにしない）', async () => {
            const fixture = renderWith('editor', true);
            const el = fixture.nativeElement as HTMLElement;
            expect(el.querySelector('a')).toBeNull();
            const trigger = el.querySelector<HTMLElement>(
                'button[data-trip-number]',
            );
            expect(trigger?.textContent?.trim()).toBe('6000');
            trigger?.click();
            fixture.detectChanges();
            await fixture.whenStable();
            expect(items().map((i) => i.textContent?.trim())).toEqual([
                '全線時刻表で見る',
                '編集する',
            ]);
            expect(items()[0]).toHaveAttribute(
                'href',
                expect.stringContaining('/timetable/all-line'),
            );
            expect(items()[1]).toHaveAttribute(
                'href',
                expect.stringContaining('/admin/timetable/update'),
            );
            expect(items()[1]).toHaveAttribute(
                'href',
                expect.stringContaining('trip_block_id=b1'),
            );
        });

        it('どちらの項目を選んでも linkClicked を出す', async () => {
            const fixture = renderWith('manager', true);
            const emitted = jest.fn();
            fixture.componentInstance.linkClicked.subscribe(emitted);
            const trigger = (
                fixture.nativeElement as HTMLElement
            ).querySelector<HTMLElement>('button[data-trip-number]');
            trigger?.click();
            fixture.detectChanges();
            await fixture.whenStable();
            items()[0].addEventListener('click', (e) => e.preventDefault());
            items()[1].addEventListener('click', (e) => e.preventDefault());
            items()[0].click();
            expect(emitted).toHaveBeenCalledTimes(1);
            trigger?.click();
            fixture.detectChanges();
            await fixture.whenStable();
            items()[1].addEventListener('click', (e) => e.preventDefault());
            items()[1].click();
            expect(emitted).toHaveBeenCalledTimes(2);
        });

        it('権限が無ければ edit があっても今のリンクのまま', () => {
            const el = renderWith('viewer', true).nativeElement as HTMLElement;
            expect(el.querySelector('button')).toBeNull();
            expect(el.querySelector('a')?.getAttribute('href')).toContain(
                '/timetable/all-line',
            );
        });

        it('権限があっても edit が無ければ今のリンクのまま', () => {
            const el = renderWith('editor', false).nativeElement as HTMLElement;
            expect(el.querySelector('button')).toBeNull();
            expect(el.querySelector('a')).not.toBeNull();
        });

        it('列車のダイヤが null なら、権限があっても calendar_id=null の編集メニューにせず今のリンクのまま', () => {
            const fixture = renderWith('editor', false);
            fixture.componentRef.setInput('edit', {
                ...edit,
                trip: { calendarId: null, tripBlockId: 'b1' },
            });
            fixture.detectChanges();
            fixture.detectChanges();
            const el = fixture.nativeElement as HTMLElement;
            expect(el.querySelector('button')).toBeNull();
            const href = el.querySelector('a')?.getAttribute('href') ?? '';
            expect(href).toContain('/timetable/all-line');
            expect(href).not.toContain('calendar_id=null');
        });

        it('列車のダイヤが臨時ダイヤの一覧にあれば、編集の URL に operation_calendar_id を付けない', async () => {
            specials$ = of([{ calendarId: 'sp' } as SpecialCalendarDetailsDto]);
            const fixture = renderWith('editor', false);
            fixture.componentRef.setInput('edit', {
                trip: { calendarId: 'sp', tripBlockId: 'b1' },
                selected: { calendarId: 'r', isSpecial: false },
            });
            fixture.detectChanges();
            fixture.detectChanges();
            (fixture.nativeElement as HTMLElement)
                .querySelector<HTMLElement>('button[data-trip-number]')
                ?.click();
            fixture.detectChanges();
            await fixture.whenStable();
            const href = items()[1].getAttribute('href') ?? '';
            expect(href).toContain('calendar_id=sp');
            expect(href).not.toContain('operation_calendar_id');
        });

        it('最初の描画は必ず <a>（サーバーの HTML と合わせる）で、描画のあとにメニューへ切り替える', () => {
            patchState(unprotected(TestBed.inject(UserState)), {
                role: 'editor',
            });
            const fixture = TestBed.createComponent(TripLabelComponent);
            fixture.componentRef.setInput('tripNumber', '6000');
            fixture.componentRef.setInput('link', link);
            fixture.componentRef.setInput('edit', edit);
            const el = fixture.nativeElement as HTMLElement;
            // 臨時の一覧は resolver がサーバーでも取るので、最初の描画の時点で届いている
            TestBed.inject(SpecialCalendarListState).ensureLoaded();
            expect(TestBed.inject(SpecialCalendarListState).loaded()).toBe(
                true,
            );
            // 描画の途中の状態は DOM の変更の記録で見る（detectChanges は afterNextRender のあとまで繰り返す）
            const observer = new MutationObserver(() => undefined);
            observer.observe(el, { childList: true, subtree: true });
            fixture.detectChanges();
            const added = observer
                .takeRecords()
                .flatMap((r) => Array.from(r.addedNodes))
                .filter((n): n is HTMLElement => n instanceof HTMLElement)
                .map((n) => n.tagName)
                .filter((t) => t === 'A' || t === 'BUTTON');
            observer.disconnect();
            expect(added[0]).toBe('A');
            expect(el.querySelector('a[data-trip-number]')).toBeNull();
            expect(el.querySelector('button[data-trip-number]')).not.toBeNull();
        });

        it('edit に毎回新しいオブジェクトを渡しても、中身が同じなら editLink を組み直さない', () => {
            const fixture = renderWith('editor', true);
            const el = fixture.nativeElement as HTMLElement;
            const before = (
                fixture.componentInstance as unknown as {
                    editLink: () => unknown;
                }
            ).editLink();
            fixture.componentRef.setInput('edit', {
                trip: { ...edit.trip },
                selected: { ...edit.selected },
            });
            fixture.detectChanges();
            const after = (
                fixture.componentInstance as unknown as {
                    editLink: () => unknown;
                }
            ).editLink();
            expect(after).toBe(before);
            expect(el.querySelector('button[data-trip-number]')).not.toBeNull();
            fixture.componentRef.setInput('edit', {
                trip: { ...edit.trip, tripBlockId: 'b2' },
                selected: { ...edit.selected },
            });
            fixture.detectChanges();
            expect(
                (
                    fixture.componentInstance as unknown as {
                        editLink: () => unknown;
                    }
                ).editLink(),
            ).not.toBe(before);
        });

        it('ゲスト（権限なし）では臨時ダイヤの一覧を取らない', () => {
            renderWith(null, true);
            expect(findManySpecial).not.toHaveBeenCalled();
        });

        it('edit が無ければ一覧を取らない', () => {
            renderWith('editor', false);
            expect(findManySpecial).not.toHaveBeenCalled();
        });

        it('一覧は部品が何個あっても 1 回だけ取る', () => {
            renderWith('editor', true);
            renderWith('editor', true);
            renderWith('editor', true);
            expect(findManySpecial).toHaveBeenCalledTimes(1);
        });

        it('一覧が届くまでは今のリンクのまま、届いたらメニューにする', () => {
            const pending = new Subject<SpecialCalendarDetailsDto[]>();
            specials$ = pending;
            const fixture = renderWith('editor', true);
            const el = fixture.nativeElement as HTMLElement;
            expect(el.querySelector('button')).toBeNull();
            expect(el.querySelector('a')).not.toBeNull();
            pending.next([]);
            pending.complete();
            fixture.detectChanges();
            expect(el.querySelector('a')).toBeNull();
            expect(el.querySelector('button[data-trip-number]')).not.toBeNull();
        });

        it('一覧が取れなかったときは今のリンクのまま', () => {
            specials$ = new Observable((subscriber) =>
                subscriber.error(new Error('fail')),
            );
            const fixture = renderWith('editor', true);
            const el = fixture.nativeElement as HTMLElement;
            expect(el.querySelector('button')).toBeNull();
            expect(el.querySelector('a')).not.toBeNull();
        });
    });
});
