import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActiveCalendarDto } from 'src/app/libs/calendar/usecase/dtos/active-calendar.dto';
import { setTodaysCalendars } from 'src/app/global-states/testing/set-todays-calendars';
import { TodayCalendarButtonComponent } from './today-calendar-button.component';

describe('TodayCalendarButtonComponent', () => {
    let fixture: ComponentFixture<TodayCalendarButtonComponent>;
    const button = () =>
        (fixture.nativeElement as HTMLElement).querySelector('button')!;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TodayCalendarButtonComponent],
        }).compileComponents();
        setTodaysCalendars(['special', 'base']);
        fixture = TestBed.createComponent(TodayCalendarButtonComponent);
    });

    it.each(['special', 'base'])(
        '今日のダイヤ（%s）を見ている間は押せない',
        (calendarId) => {
            fixture.componentRef.setInput('calendarId', calendarId);
            fixture.detectChanges();
            expect(button().disabled).toBe(true);
        },
    );

    it('別のダイヤを見ているときは押せて、今日の先頭のダイヤを流す', () => {
        fixture.componentRef.setInput('calendarId', 'old');
        fixture.detectChanges();
        const emitted: string[] = [];
        fixture.componentInstance.selectToday.subscribe((id) =>
            emitted.push(id),
        );

        expect(button().disabled).toBe(false);
        button().click();
        expect(emitted).toEqual(['special']);
    });

    it('今日のダイヤがまだ無い間は、別のダイヤを見ていても押せない', () => {
        setTodaysCalendars([]);
        fixture.componentRef.setInput('calendarId', 'old');
        fixture.detectChanges();
        expect(button().disabled).toBe(true);
    });

    it('calendarId が null（ページがまだダイヤを持たない）のときは押せて、今日の先頭のダイヤを流す', () => {
        fixture.componentRef.setInput('calendarId', null);
        fixture.detectChanges();
        const emitted: string[] = [];
        fixture.componentInstance.selectToday.subscribe((id) =>
            emitted.push(id),
        );

        expect(button().disabled).toBe(false);
        button().click();
        expect(emitted).toEqual(['special']);
    });

    describe('specialId を渡すページ', () => {
        beforeEach(() => {
            setTodaysCalendars(
                ['base'],
                ['S', 'base'],
                [
                    {
                        calendarId: 'S',
                        kind: 'special',
                        parentCalendarIds: ['base'],
                    } as ActiveCalendarDto,
                ],
            );
        });

        it('今日の臨時が 1 つの日、親だけで臨時なしを見ていると押せて、親の id を流す', () => {
            fixture.componentRef.setInput('calendarId', 'base');
            fixture.componentRef.setInput('specialId', null);
            fixture.detectChanges();
            const emitted: string[] = [];
            fixture.componentInstance.selectToday.subscribe((id) =>
                emitted.push(id),
            );

            expect(button().disabled).toBe(false);
            button().click();
            expect(emitted).toEqual(['base']);
        });

        it('今日の臨時が無い日、今日の定期が 2 つあって 2 つ目を選んでいても押せない', () => {
            setTodaysCalendars(['base', 'base2']);
            fixture.componentRef.setInput('calendarId', 'base2');
            fixture.componentRef.setInput('specialId', null);
            fixture.detectChanges();
            expect(button().disabled).toBe(true);
        });

        it('今日の臨時を見ている間は押せない', () => {
            fixture.componentRef.setInput('calendarId', 'base');
            fixture.componentRef.setInput('specialId', 'S');
            fixture.detectChanges();
            expect(button().disabled).toBe(true);
        });
    });
});
