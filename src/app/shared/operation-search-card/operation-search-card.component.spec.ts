import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { OperationSearchCardComponent } from './operation-search-card.component';

const operation = (operationId: string, operationNumber: string) =>
    ({ operationId, operationNumber }) as OperationDetailsDto;

describe('OperationSearchCardComponent', () => {
    let component: OperationSearchCardComponent;
    let fixture: ComponentFixture<OperationSearchCardComponent>;
    let findManyByCalendarId: jest.Mock;

    beforeEach(async () => {
        findManyByCalendarId = jest.fn(({ calendarId }) =>
            of(
                calendarId === 'today'
                    ? [
                          operation('op-12', '12'),
                          operation('op-100', '100'),
                          operation('op-01', '01'),
                      ]
                    : [operation(`${calendarId}-op`, '21')],
            ),
        );

        await TestBed.configureTestingModule({
            imports: [OperationSearchCardComponent],
            providers: [
                provideRouter([]),
                provideNoopAnimations(),
                {
                    provide: CalendarListState,
                    useValue: {
                        calendars: signal([
                            {
                                calendarId: 'P',
                                calendarName: '名P',
                                startDate: '2024-01-01',
                            } as CalendarDetailsDto,
                        ]),
                    },
                },
                {
                    provide: SpecialCalendarListState,
                    useValue: {
                        specials: signal([
                            {
                                calendarId: 'S',
                                calendarName: '臨S',
                                startDate: '2024-02-01',
                                parentCalendarIds: ['P'],
                            } as SpecialCalendarDetailsDto,
                        ]),
                    },
                },
                {
                    provide: OperationService,
                    useValue: { findManyByCalendarId },
                },
            ],
        }).compileComponents();
        setTodaysCalendars(['today']);

        fixture = TestBed.createComponent(OperationSearchCardComponent);
        component = fixture.componentInstance;
    });

    it('ダイヤを渡さなければ今日のダイヤで、運用は 100 を除いて番号順に並べる', () => {
        fixture.detectChanges();

        expect(component.selectedCalendarId()).toBe('today');
        expect(component.selectedOperationId()).toBeNull();
        expect(component.operations().map((o) => o.operationNumber)).toEqual([
            '01',
            '12',
        ]);
    });

    it('ページから渡したダイヤと運用を選んだ状態で始める', () => {
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('operationId', 'cal-1-op');
        fixture.detectChanges();

        expect(component.selectedCalendarId()).toBe('cal-1');
        expect(component.selectedOperationId()).toBe('cal-1-op');
        expect(findManyByCalendarId).toHaveBeenLastCalledWith({
            calendarId: 'cal-1',
        });
    });

    it('ダイヤを選び直すと運用番号を外し、そのダイヤの運用を取り直す', () => {
        fixture.componentRef.setInput('operationId', 'op-12');
        fixture.detectChanges();

        component.selectCalendar('cal-2');
        fixture.detectChanges();

        expect(component.selectedOperationId()).toBeNull();
        expect(component.operations().map((o) => o.operationId)).toEqual([
            'cal-2-op',
        ]);
    });

    it('運用番号まで選んでいれば運用行路図へ移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.detectChanges();

        component.selectOperation('op-12');
        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            '/operation/route-diagram',
            { operation_id: 'op-12' },
        ]);
    });

    it('ダイヤだけなら運用表へ移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.detectChanges();

        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            '/operation/table',
            { calendar_id: 'today' },
        ]);
    });

    it('臨時が一覧にあれば、親の下に字下げして並べる', async () => {
        fixture.detectChanges();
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
        expect(options[1].querySelector('.tw-pl-4')).not.toBeNull();
        expect(options[0].querySelector('.tw-pl-4')).toBeNull();
    });

    it('臨時を選ぶと、運用の一覧を asSpecial で取り、運用表へ special_id を付けて移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.detectChanges();

        component.selectCalendar('P:S');
        fixture.detectChanges();
        expect(findManyByCalendarId).toHaveBeenLastCalledWith({
            calendarId: 'P',
            asSpecial: 'S',
        });

        component.submit();
        expect(navigate).toHaveBeenCalledWith([
            '/operation/table',
            { calendar_id: 'P', special_id: 'S' },
        ]);
    });

    it('臨時で運用まで選ぶと、行路図へ運用とダイヤの組を付けて移る', () => {
        const navigate = jest
            .spyOn(TestBed.inject(Router), 'navigate')
            .mockResolvedValue(true);
        fixture.detectChanges();
        component.selectCalendar('P:S');
        component.selectOperation('op-1');

        component.submit();

        expect(navigate).toHaveBeenCalledWith([
            '/operation/route-diagram',
            { operation_id: 'op-1', calendar_id: 'P', special_id: 'S' },
        ]);
    });

    it('calendarId と specialId を渡すと P:S が選ばれている', () => {
        fixture.componentRef.setInput('calendarId', 'P');
        fixture.componentRef.setInput('specialId', 'S');
        fixture.detectChanges();

        expect(component.selectedValue()).toBe('P:S');
        expect(component.selectedCalendarId()).toBe('P');
    });
});
