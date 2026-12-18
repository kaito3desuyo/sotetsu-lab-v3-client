import { signal } from '@angular/core';
import '@testing-library/jest-dom';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { of, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { AdminTimetableComponent } from './admin-timetable.component';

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

describe('AdminTimetableComponent', () => {
    let component: AdminTimetableComponent;
    let fixture: ComponentFixture<AdminTimetableComponent>;
    const el = (): HTMLElement => fixture.nativeElement;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [AdminTimetableComponent],
            providers: [
                provideRouter([]),
                provideNoopAnimations(),
                {
                    provide: CalendarListState,
                    // 定期の一覧に臨時が混ざっても二重に出さない
                    useValue: { calendars: signal([REGULAR, SPECIAL]) },
                },
                {
                    provide: CalendarService,
                    useValue: { findManySpecial: () => of([SPECIAL]) },
                },
            ],
        }).compileComponents();

        fixture = TestBed.createComponent(AdminTimetableComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('ダイヤを選ぶまで「列車情報入力へ移動する」は押せない', () => {
        expect(component.form.invalid).toBe(true);
    });

    it('1 回押すだけで開き、選択肢は定期ダイヤと臨時ダイヤの 2 グループに分かれる', () => {
        const select = el().querySelector('mat-select') as HTMLElement;
        select.querySelector<HTMLElement>('.mat-mdc-select-trigger')!.click();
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
        // 定期は「改正」の日付付き、臨時は名前だけ
        expect(groups[0].options).toEqual(['2024/3/16改正 平日ダイヤ']);
        expect(groups[1].options).toEqual(['花博臨ダイヤ']);
    });

    it('臨時ダイヤと下りを選んで進むと、列車の追加へ matrix param で渡す', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);

        component.form.setValue({
            calendarId: 'cal-special',
            tripDirection: ETripDirection.OUTBOUND,
        });
        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            '/admin/timetable',
            'add',
            {
                calendar_id: 'cal-special',
                trip_direction: ETripDirection.OUTBOUND,
            },
        ]);
    });

    it('権限の案内とログインの入口は出さない（ガードが先に止める）', () => {
        expect(el().querySelector('form')).not.toBeNull();
        expect(el()).not.toHaveTextContent('編集者のみです');
        expect(el().querySelectorAll('a')).toHaveLength(0);
    });

    it('臨時ダイヤを読み込めなかったら知らせ、選択肢は空にする', () => {
        const open = jest.fn();
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
            imports: [AdminTimetableComponent],
            providers: [
                provideRouter([]),
                provideNoopAnimations(),
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([REGULAR]) },
                },
                {
                    provide: CalendarService,
                    useValue: {
                        findManySpecial: () => throwError(() => new Error('x')),
                    },
                },
                { provide: NotificationService, useValue: { open } },
            ],
        });
        const f = TestBed.createComponent(AdminTimetableComponent);
        f.detectChanges();

        expect(open).toHaveBeenCalledWith(
            '臨時ダイヤを読み込めませんでした',
            'OK',
        );
        expect(f.componentInstance.specialCalendars()).toEqual([]);
    });
});
