import { signal } from '@angular/core';
import '@testing-library/jest-dom';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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
        expect(
            el.querySelector('[data-testid="control-band-summary"]'),
        ).toHaveTextContent('下り 2024/3/16改正 平日ダイヤ');
    });

    it('臨時ダイヤの要約は名前だけにする', () => {
        const { fixture } = setup();
        fixture.componentRef.setInput('calendarId', 'cal-special');
        fixture.detectChanges();

        expect(fixture.componentInstance.summary()).toBe('上り 花博臨ダイヤ');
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
});
