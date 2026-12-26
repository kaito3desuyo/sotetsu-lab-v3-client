import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { TimetableSearchCardComponent } from './timetable-search-card.component';

const calendar = (calendarId: string) =>
    ({
        calendarId,
        calendarName: `名${calendarId}`,
        startDate: '2024-01-01',
    }) as CalendarDetailsDto;
const special = (calendarId: string, parentCalendarIds: string[]) =>
    ({
        calendarId,
        calendarName: `臨${calendarId}`,
        startDate: '2024-02-01',
        parentCalendarIds,
    }) as SpecialCalendarDetailsDto;

describe('TimetableSearchCardComponent', () => {
    let component: TimetableSearchCardComponent;
    let fixture: ComponentFixture<TimetableSearchCardComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TimetableSearchCardComponent],
            providers: [
                provideRouter([]),
                provideNoopAnimations(),
                {
                    provide: CalendarListState,
                    useValue: { calendars: signal([calendar('P')]) },
                },
                {
                    provide: SpecialCalendarListState,
                    useValue: { specials: signal([special('S', ['P'])]) },
                },
                {
                    provide: RouteStationListState,
                    useValue: { routeStations: signal([]) },
                },
                {
                    provide: AgencyListState,
                    useValue: { agencies: signal([]) },
                },
            ],
        }).compileComponents();
        setTodaysCalendars(['today']);

        fixture = TestBed.createComponent(TimetableSearchCardComponent);
        component = fixture.componentInstance;
    });

    it('ダイヤを渡さなければ今日のダイヤ・上り・駅指定なしで始まる', () => {
        fixture.detectChanges();

        expect(component.form.getRawValue()).toEqual({
            calendarId: 'today',
            tripDirection: ETripDirection.INBOUND,
            searchByStation: false,
            stationId: '',
        });
        expect(component.form.controls.stationId.disabled).toBe(true);
    });

    it('ページから渡したダイヤ・方向・駅をフォームに入れ、駅があれば駅指定にする', () => {
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('tripDirection', ETripDirection.OUTBOUND);
        fixture.componentRef.setInput('stationId', 'st-1');
        fixture.detectChanges();

        expect(component.form.getRawValue()).toEqual({
            calendarId: 'cal-1',
            tripDirection: ETripDirection.OUTBOUND,
            searchByStation: true,
            stationId: 'st-1',
        });
        expect(component.form.controls.stationId.enabled).toBe(true);
    });

    it('ページの値が変われば（同じページ内の遷移）フォームを入れ直す', () => {
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.detectChanges();
        fixture.componentRef.setInput('calendarId', 'cal-2');
        fixture.detectChanges();

        expect(component.form.controls.calendarId.value).toBe('cal-2');
    });

    it('駅を指定しなければ全線時刻表へ移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('tripDirection', ETripDirection.OUTBOUND);
        fixture.detectChanges();

        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'all-line',
            { calendar_id: 'cal-1', trip_direction: ETripDirection.OUTBOUND },
        ]);
    });

    it('駅を指定すれば駅別時刻表へ移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('stationId', 'st-1');
        fixture.detectChanges();

        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'station',
            {
                calendar_id: 'cal-1',
                station_id: 'st-1',
                trip_direction: ETripDirection.INBOUND,
            },
        ]);
    });

    it('臨時が一覧にあれば、親の下に字下げして並べる', async () => {
        fixture.detectChanges();
        component.options();
        expect(component.options().map((o) => o.value)).toEqual(['P', 'P:S']);
        const select = fixture.nativeElement.querySelector('mat-select');
        select.dispatchEvent(new Event('pointerdown'));
        fixture.detectChanges();
        select.querySelector('.mat-mdc-select-trigger').click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        const options = Array.from(
            document.querySelectorAll('mat-option'),
        ) as HTMLElement[];
        expect(options).toHaveLength(2);
        expect(options[1].querySelector('.tw-pl-4')).not.toBeNull();
        expect(options[0].querySelector('.tw-pl-4')).toBeNull();
    });

    it('臨時を選んで検索すると special_id を付けて移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.detectChanges();
        component.form.controls.calendarId.setValue('P:S');

        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'all-line',
            {
                calendar_id: 'P',
                special_id: 'S',
                trip_direction: ETripDirection.INBOUND,
            },
        ]);
    });

    it('定期を選べば special_id は付かない', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.detectChanges();
        component.form.controls.calendarId.setValue('P');
        component.form.controls.searchByStation.setValue(true);
        component.form.controls.stationId.setValue('st-1');

        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            'timetable',
            'station',
            {
                calendar_id: 'P',
                station_id: 'st-1',
                trip_direction: ETripDirection.INBOUND,
            },
        ]);
    });

    it('calendarId と specialId を渡すと P:S が選ばれている', () => {
        fixture.componentRef.setInput('calendarId', 'P');
        fixture.componentRef.setInput('specialId', 'S');
        fixture.detectChanges();

        expect(component.form.controls.calendarId.value).toBe('P:S');
    });
});
