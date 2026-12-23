import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { patchState } from '@ngrx/signals';
import { unprotected } from '@ngrx/signals/testing';
import { GoogleAnalyticsService } from 'src/app/core/services/google-analytics.service';
import { SUPPORT_URL } from 'src/app/core/support/support-link';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { UserState } from 'src/app/global-states/user.state';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { of } from 'rxjs';

import { SidenavComponent } from './sidenav.component';

describe('SidenavComponent', () => {
    let component: SidenavComponent;
    let fixture: ComponentFixture<SidenavComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [SidenavComponent],
            providers: [
                provideRouter([{ path: '**', children: [] }]),
                {
                    provide: GoogleAnalyticsService,
                    useValue: { sendEvent: jest.fn() },
                },
            ],
        }).compileComponents();

        fixture = TestBed.createComponent(SidenavComponent);
        component = fixture.componentInstance;
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('駅を選ばなければ上り/下りの行き先は「全線時刻表」と書く', () => {
        expect(component.timetableLinkPrefix()).toBe('全線時刻表');
    });

    it('一覧に無い駅が選ばれたら「駅別時刻表」と書く', () => {
        component.stationId.setValue('unknown-station');
        expect(component.timetableLinkPrefix()).toBe('駅別時刻表');
    });

    describe('見出しと navigation', () => {
        function render(): HTMLElement {
            fixture.detectChanges();
            return fixture.nativeElement as HTMLElement;
        }

        it('小見出しは h2 で、h3 は残っていない', () => {
            const element = render();
            const headings = Array.from(
                element.querySelectorAll(
                    'h2[matSubheader], h2.mat-mdc-subheader',
                ),
                (h) => h.textContent?.trim(),
            );
            expect(headings).toEqual(
                expect.arrayContaining([
                    '時刻表',
                    '列車',
                    '運用情報',
                    '記録',
                    'ライブラリ',
                    'このサイトについて',
                ]),
            );
            expect(element.querySelector('h3')).toBeNull();
        });

        it('navigation は 1 つだけで、名前は「メインナビゲーション」', () => {
            const element = render();
            const navs = element.querySelectorAll('nav, [role="navigation"]');
            expect(navs).toHaveLength(1);
            expect(navs[0]).toHaveAttribute(
                'aria-label',
                'メインナビゲーション',
            );
        });
    });

    it('ナビに「編成の記録」があり /records/formation へ飛ぶ', () => {
        fixture.detectChanges();
        const link = (fixture.nativeElement as HTMLElement).querySelector(
            'a[href="/records/formation"]',
        );
        expect(link?.textContent).toContain('編成の記録');
    });

    it('ナビに「運用の記録」があり /records/operation へ飛ぶ', () => {
        fixture.detectChanges();
        const link = (fixture.nativeElement as HTMLElement).querySelector(
            'a[href="/records/operation"]',
        );
        expect(link?.textContent).toContain('運用の記録');
    });

    describe('管理のリンク', () => {
        function render(role: string | null): HTMLElement {
            patchState(unprotected(TestBed.inject(UserState)), {
                userId: role ? 'u1' : null,
                role,
            });
            fixture.detectChanges();
            return fixture.nativeElement as HTMLElement;
        }

        /** 「管理」の見出しより後ろにある、管理の行（見出し「このサイトについて」の前まで） */
        function adminRows(element: HTMLElement): [string, string][] {
            const links = Array.from(
                element.querySelectorAll<HTMLAnchorElement>(
                    'a[href^="/admin"]',
                ),
            );
            return links.map((a) => [
                a.textContent?.trim() ?? '',
                a.getAttribute('href') ?? '',
            ]);
        }

        function headings(element: HTMLElement): (string | undefined)[] {
            return Array.from(element.querySelectorAll('h2'), (h) =>
                h.textContent?.trim(),
            );
        }

        it.each([null, 'reporter', 'viewer'])(
            '%s には「管理」の見出しも行も出さない',
            (role) => {
                const element = render(role);
                expect(headings(element)).not.toContain('管理');
                expect(adminRows(element)).toEqual([]);
            },
        );

        it('editor には「管理」の下に投稿管理・列車の追加・列車・定期ダイヤ・臨時ダイヤの 5 行を出す', () => {
            const element = render('editor');
            expect(headings(element)).toContain('管理');
            expect(adminRows(element)).toEqual([
                ['投稿管理', '/admin/moderation'],
                ['列車の追加', '/admin/timetable/add'],
                ['列車', '/admin/trips'],
                ['定期ダイヤ', '/admin/regular-timetable'],
                ['臨時ダイヤ', '/admin/special-timetable'],
            ]);
            const text = element.textContent ?? '';
            expect(text.indexOf('管理')).toBeLessThan(
                text.indexOf('列車の追加'),
            );
        });

        it.each([
            '/admin/timetable/add;calendar_id=c1;trip_direction=0',
            '/admin/timetable/copy;calendar_id=c1;trip_block_id=b1',
            '/admin/timetable/update;calendar_id=c1;trip_block_id=b1',
        ])(
            '%s を開くと「列車の追加」が現在地（is-active）になる',
            async (url) => {
                const element = render('editor');
                await TestBed.inject(Router).navigateByUrl(url);
                fixture.detectChanges();
                await fixture.whenStable();
                fixture.detectChanges();

                const link = element.querySelector(
                    'a[href="/admin/timetable/add"]',
                );
                expect(link).toHaveClass('is-active');
                expect(link).toHaveAttribute('href', '/admin/timetable/add');
                expect(
                    element.querySelector('a[href="/admin/moderation"]'),
                ).not.toHaveClass('is-active');
            },
        );

        it('/admin/timetable-xxx では「列車の追加」を現在地にしない', async () => {
            const element = render('editor');
            await TestBed.inject(Router).navigateByUrl(
                '/admin/special-timetable',
            );
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(
                element.querySelector('a[href="/admin/timetable/add"]'),
            ).not.toHaveClass('is-active');
        });

        it('manager には定期ダイヤ・祝日・改造の記録を足した 7 行をこの順に出す', () => {
            const element = render('manager');
            expect(adminRows(element)).toEqual([
                ['投稿管理', '/admin/moderation'],
                ['列車の追加', '/admin/timetable/add'],
                ['列車', '/admin/trips'],
                ['定期ダイヤ', '/admin/regular-timetable'],
                ['臨時ダイヤ', '/admin/special-timetable'],
                ['祝日', '/admin/holidays'],
                ['改造の記録', '/admin/formation-modifications'],
            ]);
        });

        it('/admin/regular-timetable/<id> でも「定期ダイヤ」を現在地にする', async () => {
            const element = render('editor');
            await TestBed.inject(Router).navigateByUrl(
                '/admin/regular-timetable/c1',
            );
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();

            expect(
                element.querySelector('a[href="/admin/regular-timetable"]'),
            ).toHaveClass('is-active');
        });
    });

    describe('マイページのリンク', () => {
        function render(): HTMLElement {
            fixture.detectChanges();
            return fixture.nativeElement as HTMLElement;
        }

        function setRole(role: string | null): void {
            patchState(unprotected(TestBed.inject(UserState)), {
                userId: role ? 'u1' : null,
                role,
            });
        }

        it('ゲスト・viewer には「マイページ」を出さない', () => {
            setRole(null);
            expect(render()).not.toHaveTextContent('マイページ');
            expect(render()).not.toHaveTextContent('アカウント');
            setRole('viewer');
            expect(render()).not.toHaveTextContent('マイページ');
            expect(render().querySelector('a[href="/my-page"]')).toBeNull();
        });

        it('editor には「アカウント」の下に「マイページ」を出し、「管理」より上にある', () => {
            setRole('editor');
            const element = render();
            const headings = Array.from(element.querySelectorAll('h2'), (h) =>
                h.textContent?.trim(),
            );
            expect(headings).toContain('アカウント');
            expect(headings.indexOf('アカウント')).toBeLessThan(
                headings.indexOf('管理'),
            );
            const link = element.querySelector('a[href="/my-page"]');
            expect(link?.textContent?.trim()).toBe('マイページ');
            const text = element.textContent ?? '';
            expect(text.indexOf('マイページ')).toBeLessThan(
                text.indexOf('投稿管理'),
            );
        });

        it('reporter でも出す（管理は出さない）', () => {
            setRole('reporter');
            const element = render();
            expect(
                element
                    .querySelector('a[href="/my-page"]')
                    ?.textContent?.trim(),
            ).toBe('マイページ');
            expect(element).not.toHaveTextContent('投稿管理');
        });
    });

    describe('今日のダイヤに依存するリンク', () => {
        const CALENDAR_ID = '11111111-2222-3333-4444-555555555555';

        function hrefs(): string[] {
            fixture.detectChanges();
            return Array.from(
                (fixture.nativeElement as HTMLElement).querySelectorAll('a'),
                (a) => a.getAttribute('href') ?? '',
            );
        }

        it('ダイヤが無いときは calendar_id を href に出さない', () => {
            const all = hrefs();
            expect(all.some((h) => h.startsWith('/operation/table'))).toBe(
                true,
            );
            expect(all.some((h) => h.startsWith('/timetable/all-line'))).toBe(
                true,
            );
            expect(all.filter((h) => h.includes('calendar_id'))).toEqual([]);
            expect(all.filter((h) => h.includes('undefined'))).toEqual([]);
        });

        it('ダイヤがあるときは運用表・全線時刻表の href に calendar_id を出す', () => {
            TestBed.inject(CalendarService).findManyActive = jest
                .fn()
                .mockReturnValue(
                    of([
                        { calendarId: CALENDAR_ID, kind: 'regular' },
                    ] as ActiveCalendarDto[]),
                );
            TestBed.inject(TodaysCalendarListState).fetch().subscribe();
            const all = hrefs();
            expect(
                all.filter((h) => h.includes(`calendar_id=${CALENDAR_ID}`))
                    .length,
            ).toBeGreaterThanOrEqual(3);
        });
    });

    it('「このサイトについて」から使い方と用語集へつなぐ', () => {
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        expect(
            element.querySelector('a[href="/guide"]')?.textContent?.trim(),
        ).toBe('使い方');
        expect(
            element.querySelector('a[href="/glossary"]')?.textContent?.trim(),
        ).toBe('用語集');
    });

    describe('支援のリンク', () => {
        let sendEvent: jest.Mock;

        function supportLink(): HTMLAnchorElement {
            fixture.detectChanges();
            const links = Array.from(
                (fixture.nativeElement as HTMLElement).querySelectorAll('a'),
            );
            return links.find((a) =>
                a.textContent?.includes('pixivFANBOX で支援する'),
            ) as HTMLAnchorElement;
        }

        beforeEach(() => {
            sendEvent = TestBed.inject(GoogleAnalyticsService)
                .sendEvent as jest.Mock;
            sendEvent.mockClear();
        });

        it('「免責事項」の次にあり、新しいタブで SUPPORT_URL を開く', () => {
            const link = supportLink();
            expect(link).toHaveAttribute('href', SUPPORT_URL);
            expect(link).toHaveAttribute('target', '_blank');
            expect(link).toHaveAttribute(
                'rel',
                expect.stringContaining('noopener'),
            );
            expect(link).toHaveAttribute(
                'aria-label',
                'pixivFANBOX で支援する（新しいタブで開きます）',
            );
            expect(link.previousElementSibling?.textContent?.trim()).toBe(
                '免責事項',
            );
        });

        it('外へ出る印のアイコンは読み上げず、題の中に置く', () => {
            const icon = supportLink().querySelector('mat-icon');
            expect(icon).toHaveAttribute('aria-hidden', 'true');
            expect(icon?.closest('[matListItemTitle]')).not.toBeNull();
        });

        it('どのページにいても現在地（is-active）にならない', async () => {
            const link = supportLink();
            await TestBed.inject(Router).navigateByUrl('/disclaimer');
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();
            // 比較の土台: 同じ画面で「免責事項」は現在地になっている
            expect(
                (fixture.nativeElement as HTMLElement).querySelector(
                    'a[href="/disclaimer"]',
                ),
            ).toHaveClass('is-active');
            expect(link).not.toHaveClass('is-active');
        });

        it('押すと support_link を placement: nav で送る', () => {
            const link = supportLink();
            link.addEventListener('click', (e) => e.preventDefault());
            link.click();
            expect(sendEvent).toHaveBeenCalledWith('support_link', {
                placement: 'nav',
            });
        });
    });

    it('「このサイトについて」からプライバシーポリシーと免責事項へつなぐ', () => {
        fixture.detectChanges();
        const element = fixture.nativeElement as HTMLElement;
        expect(
            element
                .querySelector('a[href="/privacy-policy"]')
                ?.textContent?.trim(),
        ).toBe('プライバシーポリシー');
        expect(
            element.querySelector('a[href="/disclaimer"]')?.textContent?.trim(),
        ).toBe('免責事項');
    });
});
