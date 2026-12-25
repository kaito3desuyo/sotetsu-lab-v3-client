import { summaryPartsText } from 'src/app/shared/control-band/control-band-summary.util';
import { signal } from '@angular/core';
import '@testing-library/jest-dom';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatSelect } from '@angular/material/select';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { AdminTimetableEditFormCalendarBandComponent } from './admin-timetable-edit-form-calendar-band.component';

const REGULAR = {
    calendarId: 'cal-regular',
    calendarName: '平日ダイヤ',
    startDate: '2024-03-16',
} as CalendarDetailsDto;

const SPECIAL = {
    calendarId: 'cal-special',
    calendarName: '花博臨ダイヤ',
    startDate: '2027-03-19',
    endDate: null,
    parentCalendarIds: ['cal-regular'],
    operationMode: 'append',
    operatingDates: ['2027-03-27'],
    replacedTripIds: [],
} as unknown as SpecialCalendarDetailsDto;

function setup(
    findManySpecial: () => unknown = () => of([SPECIAL]),
    open = jest.fn(),
) {
    TestBed.configureTestingModule({
        imports: [AdminTimetableEditFormCalendarBandComponent],
        providers: [
            provideNoopAnimations(),
            {
                provide: CalendarListState,
                // 定期の一覧に臨時が混ざっても二重に出さない
                useValue: { calendars: signal([REGULAR, SPECIAL]) },
            },
            { provide: CalendarService, useValue: { findManySpecial } },
            { provide: NotificationService, useValue: { open } },
        ],
    });
    const fixture: ComponentFixture<AdminTimetableEditFormCalendarBandComponent> =
        TestBed.createComponent(AdminTimetableEditFormCalendarBandComponent);
    return { fixture, open };
}

describe('AdminTimetableEditFormCalendarBandComponent', () => {
    it('選択肢は定期ダイヤと臨時ダイヤの 2 グループに分かれる', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.detectChanges();

        fixture.nativeElement.querySelector('.mat-mdc-select-trigger').click();
        fixture.detectChanges();

        const groups = Array.from(
            document.querySelectorAll('mat-optgroup'),
        ).map((g) => ({
            label: g
                .querySelector('.mat-mdc-optgroup-label')
                ?.textContent?.trim(),
            options: Array.from(g.querySelectorAll('mat-option')).map((o) =>
                o.textContent?.trim(),
            ),
        }));
        expect(groups.map((g) => g.label)).toEqual([
            '定期ダイヤ',
            '臨時ダイヤ',
        ]);
        expect(groups[0].options).toEqual(['2024/3/16改正 平日ダイヤ']);
        expect(groups[1].options).toEqual(['花博臨ダイヤ']);
    });

    it('臨時ダイヤを読み込めなかったら知らせ、臨時の選択肢は空にする', () => {
        const { fixture, open } = setup(() => throwError(() => new Error('x')));
        fixture.detectChanges();

        expect(open).toHaveBeenCalledWith(
            '臨時ダイヤを読み込めませんでした',
            'OK',
        );
        expect(fixture.componentInstance.specialCalendars()).toEqual([]);
    });

    it('ダイヤが決まっていないと、帯を開いておき、要約で選択を促す', () => {
        const { fixture } = setup();
        fixture.detectChanges();

        const el: HTMLElement = fixture.nativeElement;
        expect(
            el.querySelector('[data-testid="control-band-toggle"]'),
        ).toHaveTextContent('畳む');
        expect(
            el.querySelector('[data-testid="control-band-summary"]'),
        ).toHaveTextContent('ダイヤを選択してください');
    });

    it('ダイヤが決まっていないと、帯の中に案内を出す（開いた帯の下のカードに隠れないように）', () => {
        const { fixture } = setup();
        fixture.detectChanges();

        const guidance = fixture.nativeElement.querySelector(
            '[data-testid="calendar-band-guidance"]',
        );
        expect(guidance).toHaveTextContent(
            'ダイヤを選択すると、列車を入力できます。',
        );
    });

    it('ダイヤが決まったら帯を畳み、入力のカードを覆わない。案内も消える', () => {
        const { fixture } = setup();
        fixture.detectChanges();
        const el: HTMLElement = fixture.nativeElement;
        expect(
            el.querySelector('[data-testid="control-band-toggle"]'),
        ).toHaveTextContent('畳む');

        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.detectChanges();

        expect(
            el.querySelector('[data-testid="control-band-toggle"]'),
        ).toHaveTextContent('開く');
        expect(
            el.querySelector('[data-testid="calendar-band-guidance"]'),
        ).toBeNull();
    });

    it('ダイヤが決まっていれば帯は畳んだまま、要約に向きとダイヤを出す', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.componentRef.setInput('tripDirection', 1);
        fixture.detectChanges();

        const el: HTMLElement = fixture.nativeElement;
        expect(
            el.querySelector('[data-testid="control-band-toggle"]'),
        ).toHaveTextContent('開く');
        expect(fixture.componentInstance.summary()).toEqual([
            { text: '2024/3/16改正 平日ダイヤ', short: '3/16改正 平日' },
            { text: '下り' },
        ]);
    });

    it('臨時ダイヤの要約は名前だけにし、狭い幅では「ダイヤ」を落とす', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-special');
        fixture.detectChanges();

        expect(fixture.componentInstance.summary()).toEqual([
            { text: '花博臨ダイヤ', short: '花博臨' },
            { text: '上り' },
        ]);
        expect(
            fixture.nativeElement.querySelector(
                '[data-testid="control-band-summary"]',
            ),
        ).toHaveTextContent('花博臨ダイヤ');
    });

    it('向きが無いときの切り替えの表示は上り', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.detectChanges();

        expect(fixture.componentInstance.toggleValue()).toBe(0);
    });

    it('向きを選び替えると tripDirectionChange を出し、同じ向きでは出さない', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.componentRef.setInput('tripDirection', 0);
        fixture.detectChanges();
        const emitted: number[] = [];
        fixture.componentInstance.tripDirectionChange.subscribe((v) =>
            emitted.push(v),
        );

        fixture.componentInstance.onTripDirectionChange(0);
        fixture.componentInstance.onTripDirectionChange(1);

        expect(emitted).toEqual([1]);
    });

    it('向きが URL に無いとき、表示中の上りをもう一度押しても出さない', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.detectChanges();
        const emitted: number[] = [];
        fixture.componentInstance.tripDirectionChange.subscribe((v) =>
            emitted.push(v),
        );

        fixture.componentInstance.onTripDirectionChange(0);

        expect(emitted).toEqual([]);
    });

    it('ダイヤを選び替えると calendarChange を出し、同じダイヤでは出さない', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.detectChanges();
        const emitted: string[] = [];
        fixture.componentInstance.calendarChange.subscribe((v) =>
            emitted.push(v),
        );

        fixture.componentInstance.onCalendarChange('cal-regular');
        fixture.componentInstance.onCalendarChange('cal-special');

        expect(emitted).toEqual(['cal-special']);
    });

    describe('モードごとの押せる範囲', () => {
        function states(
            fixture: ComponentFixture<AdminTimetableEditFormCalendarBandComponent>,
        ) {
            return {
                select: fixture.nativeElement.querySelector(
                    'mat-select',
                ) as HTMLElement,
                toggle: fixture.nativeElement.querySelector(
                    'mat-button-toggle-group',
                ) as HTMLElement,
            };
        }

        it.each([
            ['add', false, false],
            ['copy', false, true],
            ['update', true, true],
        ] as const)(
            '%s: ダイヤの選択 disabled=%s・向きの切り替え disabled=%s',
            (mode, selectDisabled, toggleDisabled) => {
                const { fixture } = setup();
                fixture.componentRef.setInput('mode', mode);
                fixture.componentRef.setInput('calendarId', 'cal-regular');
                fixture.componentRef.setInput('tripDirection', 1);
                fixture.detectChanges();

                const { select, toggle } = states(fixture);
                expect(select.getAttribute('aria-disabled') === 'true').toBe(
                    selectDisabled,
                );
                expect(
                    Array.from(toggle.querySelectorAll('button')).every(
                        (b) => b.disabled,
                    ),
                ).toBe(toggleDisabled);
            },
        );

        it('copy・update は calendar が分かっていれば帯を畳んだまま始める', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('mode', 'copy');
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.detectChanges();

            expect(
                fixture.nativeElement.querySelector(
                    '[data-testid="control-band-toggle"]',
                ),
            ).toHaveTextContent('開く');
        });
    });

    describe('色の印', () => {
        const bandOf = (f: ComponentFixture<unknown>) =>
            f.nativeElement.querySelector('app-control-band') as HTMLElement;

        it('平日のダイヤは marker-weekday', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('calendar', {
                calendarId: 'cal-regular',
                saturday: false,
                sunday: false,
            });
            fixture.detectChanges();

            expect(bandOf(fixture)).toHaveClass('marker-weekday');
            expect(bandOf(fixture)).not.toHaveClass('marker-holiday');
        });

        it.each([
            { saturday: true, sunday: false },
            { saturday: false, sunday: true },
        ])('土休日のダイヤ %o は marker-holiday', (days) => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('calendar', {
                calendarId: 'cal-regular',
                ...days,
            });
            fixture.detectChanges();

            expect(bandOf(fixture)).toHaveClass('marker-holiday');
            expect(bandOf(fixture)).not.toHaveClass('marker-weekday');
        });

        it('取れているダイヤが選んでいるダイヤと食い違うとき（前のダイヤ）は、印を出さない', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('calendar', {
                calendarId: 'cal-other',
                saturday: true,
                sunday: true,
            });
            fixture.detectChanges();

            expect(bandOf(fixture)).not.toHaveClass('marker-holiday');
            expect(bandOf(fixture)).not.toHaveClass('marker-weekday');
        });
    });

    describe('選び替えの取り消し', () => {
        it('revert() で選択欄と切り替えの表示を今の値に戻す', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('tripDirection', 0);
            fixture.detectChanges();
            const band = fixture.componentInstance;

            band.onCalendarChange('cal-special');
            band.onTripDirectionChange(1);
            expect(band.shownCalendarId()).toBe('cal-special');
            expect(band.shownToggleValue()).toBe(1);

            band.revert();
            fixture.detectChanges();

            expect(band.shownCalendarId()).toBe('cal-regular');
            expect(band.shownToggleValue()).toBe(0);
            const select = fixture.debugElement.query(By.directive(MatSelect))
                .componentInstance as MatSelect;
            expect(select.value).toBe('cal-regular');
        });

        it('親が URL を変えて入力の値が変わったら、表示もその値に追従する', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.detectChanges();
            fixture.componentInstance.onCalendarChange('cal-special');

            fixture.componentRef.setInput('calendarId', 'cal-special');
            fixture.detectChanges();

            expect(fixture.componentInstance.shownCalendarId()).toBe(
                'cal-special',
            );
        });
    });

    it('ダイヤの選択と向きの切り替えは、全線時刻表の帯と同じ 2 列の並びに置く', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-regular');
        fixture.detectChanges();

        const toggle = fixture.nativeElement.querySelector(
            'app-segment-toggle',
        ) as HTMLElement;
        const grid = toggle.parentElement as HTMLElement;
        expect(grid).toHaveClass('tw-grid');
        expect(grid).toHaveClass(
            'sm:tw-grid-cols-[minmax(0,1fr)_minmax(0,1fr)]',
        );
        expect(grid).toHaveClass('md:tw-max-w-[48rem]');
        expect(grid.querySelector('mat-form-field')).toHaveClass(
            'tw-min-w-0',
            'tw-flex-1',
        );
    });

    describe('路線で絞り込み', () => {
        const OPTIONS = [
            { value: 'r1', label: '本線', group: '相鉄' },
            { value: 'r2', label: 'いずみ野線', group: '相鉄' },
            { value: 'r3', label: '東横線', group: '東急' },
        ];
        const chips = (f: ComponentFixture<unknown>) =>
            f.nativeElement.querySelector('app-filter-chips');
        const summary = (f: ComponentFixture<unknown>) =>
            f.nativeElement.querySelector(
                '[data-testid="control-band-summary"]',
            );

        it('ダイヤが決まっていて選択肢があれば、路線のチップを出す', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('routeOptions', OPTIONS);
            fixture.detectChanges();

            expect(chips(fixture)).not.toBeNull();
            expect(fixture.nativeElement).toHaveTextContent('路線で絞り込み');
        });

        it('ダイヤが無い間（入力のフォームが無い間）は出さず、要約にも入れない', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('routeOptions', OPTIONS);
            fixture.detectChanges();

            expect(chips(fixture)).toBeNull();
            expect(fixture.componentInstance.routeSummary()).toBeNull();
        });

        it('選択肢がまだ無い間は出さない', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.detectChanges();

            expect(chips(fixture)).toBeNull();
        });

        it('全部選んでいるときの要約は「全路線」', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('routeOptions', OPTIONS);
            fixture.componentRef.setInput('selectedRouteIds', [
                'r1',
                'r2',
                'r3',
            ]);
            fixture.detectChanges();

            expect(summaryPartsText(fixture.componentInstance.summary())).toBe(
                '2024/3/16改正 平日ダイヤ 上り 全路線',
            );
        });

        it('会社の路線を全部選んでいれば「路線：相鉄の 2 路線」にまとめる', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('routeOptions', OPTIONS);
            fixture.componentRef.setInput('selectedRouteIds', ['r1', 'r2']);
            fixture.detectChanges();

            expect(summaryPartsText(fixture.componentInstance.summary())).toBe(
                '2024/3/16改正 平日ダイヤ 上り 路線：相鉄の 2 路線',
            );
            expect(fixture.componentInstance.summary().at(-1)).toEqual({
                text: '路線：相鉄の 2 路線',
                short: '路線：相鉄 2 路線',
            });
        });

        it('チップの選択を selectedRouteIdsChange で出す', () => {
            const { fixture } = setup();
            fixture.componentRef.setInput('calendarId', 'cal-regular');
            fixture.componentRef.setInput('routeOptions', OPTIONS);
            fixture.detectChanges();
            const emitted: unknown[] = [];
            fixture.componentInstance.selectedRouteIdsChange.subscribe((v) =>
                emitted.push(v),
            );

            fixture.debugElement
                .query(By.css('app-filter-chips'))
                .triggerEventHandler('selectedChange', ['r1']);

            expect(emitted).toEqual([['r1']]);
        });

        it.each(['add', 'copy', 'update'] as const)(
            '%s でもチップは押せる（表示する行を絞るだけ）',
            (mode) => {
                const { fixture } = setup();
                fixture.componentRef.setInput('mode', mode);
                fixture.componentRef.setInput('calendarId', 'cal-regular');
                fixture.componentRef.setInput('routeOptions', OPTIONS);
                fixture.detectChanges();

                expect(
                    chips(fixture).querySelectorAll('button[disabled]'),
                ).toHaveLength(0);
            },
        );
    });
});
