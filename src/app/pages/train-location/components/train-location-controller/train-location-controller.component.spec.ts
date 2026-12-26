import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { TrainLocationControllerComponent } from './train-location-controller.component';

describe('TrainLocationControllerComponent', () => {
    let component: TrainLocationControllerComponent;
    let fixture: ComponentFixture<TrainLocationControllerComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TrainLocationControllerComponent],
            providers: [
                provideRouter([]),
                provideNoopAnimations(),
                {
                    provide: CalendarListState,
                    useValue: {
                        calendars: signal([
                            {
                                calendarId: 'calendar-1',
                                calendarName: '土休日',
                                startDate: '2026-03-14',
                            },
                        ]),
                    },
                },
                {
                    provide: RouteStationListState,
                    useValue: {
                        routeStations: signal([
                            {
                                routeId: 'route-1',
                                routeName: '本線',
                                agencyId: 'agency-1',
                            },
                        ]),
                    },
                },
            ],
        }).compileComponents();

        fixture = TestBed.createComponent(TrainLocationControllerComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('onRouteChange: 値が空なら emit しない', () => {
        const spy = jest.spyOn(component.routeIdChange, 'emit');
        component.onRouteChange([]);
        expect(spy).not.toHaveBeenCalled();
    });

    it('onRouteChange: 単一選択の値を emit する', () => {
        const spy = jest.spyOn(component.routeIdChange, 'emit');
        component.onRouteChange(['route-1']);
        expect(spy).toHaveBeenCalledWith('route-1');
    });

    it('onModeChange: モードを emit する', () => {
        const spy = jest.spyOn(component.modeChange, 'emit');
        component.onModeChange('specified');
        expect(spy).toHaveBeenCalledWith('specified');
    });

    it('畳まない（折りたたみパネルを使わない）', () => {
        expect(
            fixture.nativeElement.querySelector('app-collapsible-panel'),
        ).toBeNull();
    });

    it('路線チップは全線時刻表と同じ横スクロール 1 行（単一選択）', () => {
        const chips = fixture.debugElement.query(
            By.directive(FilterChipsComponent),
        ).componentInstance as FilterChipsComponent;
        expect(chips.scrollMode()).toBe(true);
        expect(chips.mode()).toBe('single');
    });

    it('時計の行に時計を出す', () => {
        fixture.componentRef.setInput('clockText', '12:26:00');
        fixture.detectChanges();

        expect(
            fixture.nativeElement
                .querySelector('[data-clock]')
                .textContent.trim(),
        ).toBe('12:26:00');
    });

    it('現在時刻のときはダイヤを字で示し、選択欄と時刻の入力欄は出さない', () => {
        fixture.componentRef.setInput('mode', 'now');
        fixture.componentRef.setInput('calendarId', 'calendar-1');
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(
            el.querySelector('[data-calendar-label]')?.textContent?.trim(),
        ).toBe('2026/3/14改正 土休日');
        expect(el.querySelector('mat-select')).toBeNull();
        expect(el.querySelector('input[type="time"]')).toBeNull();
    });

    it('時刻指定のときは時刻の入力欄とダイヤの選択欄を出す', () => {
        fixture.componentRef.setInput('mode', 'specified');
        fixture.componentRef.setInput('calendarId', 'calendar-1');
        fixture.detectChanges();

        const el = fixture.nativeElement as HTMLElement;
        expect(el.querySelector('input[type="time"]')).not.toBeNull();
        expect(el.querySelector('mat-select')).not.toBeNull();
        expect(el.querySelector('[data-calendar-label]')).toBeNull();
    });

    it('時刻指定のときは、時計の場所に時刻の入力欄を出す', () => {
        fixture.componentRef.setInput('mode', 'specified');
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('[data-clock]')).toBeNull();
    });

    it.each(['now', 'specified'])(
        '%s: 時刻 → ダイヤ → 切り替えの順に並べる',
        (mode) => {
            fixture.componentRef.setInput('mode', mode);
            fixture.componentRef.setInput('calendarId', 'calendar-1');
            fixture.detectChanges();

            const row = (fixture.nativeElement as HTMLElement).querySelector(
                'app-segment-toggle',
            )?.parentElement;
            const kinds = Array.from(row?.children ?? []).map((child) => {
                if (child.matches('[data-clock]')) return 'time';
                if (child.querySelector('input[type="time"]')) return 'time';
                if (child.matches('[data-calendar-label]')) return 'calendar';
                if (child.querySelector('mat-select')) return 'calendar';
                if (child.matches('app-segment-toggle')) return 'toggle';
                return child.tagName;
            });
            expect(kinds).toEqual(['time', 'calendar', 'toggle']);
        },
    );

    it('onTimeInputChange: 入力した時刻を emit する', () => {
        const spy = jest.spyOn(component.timeInputValueChange, 'emit');
        component.onTimeInputChange('12:34');
        expect(spy).toHaveBeenCalledWith('12:34');
    });

    describe('openTimePicker', () => {
        function renderSpecified(): HTMLInputElement {
            fixture.componentRef.setInput('mode', 'specified');
            fixture.componentRef.setInput('calendarId', 'calendar-1');
            fixture.detectChanges();
            return (fixture.nativeElement as HTMLElement).querySelector(
                'input[type="time"]',
            )!;
        }

        it('入力欄の枠（ラベルの辺り）を押すと、時刻の選択画面を開く', () => {
            const input = renderSpecified();
            const showPicker = jest.fn();
            input.showPicker = showPicker;

            (fixture.nativeElement as HTMLElement)
                .querySelector('mat-label')!
                .dispatchEvent(new MouseEvent('click', { bubbles: true }));

            // mat-label は input を指す <label> なので input にもクリックが届き、2 回呼ばれうる（2 回目は何もしない）
            expect(showPicker).toHaveBeenCalled();
        });

        it('showPicker が無いブラウザでは何もしない', () => {
            const input = renderSpecified();
            (input as { showPicker?: unknown }).showPicker = undefined;

            expect(() => component.openTimePicker(input)).not.toThrow();
        });

        it('showPicker が例外を投げても止まらない', () => {
            const input = renderSpecified();
            input.showPicker = jest.fn(() => {
                throw new DOMException('', 'InvalidStateError');
            });

            expect(() => component.openTimePicker(input)).not.toThrow();
        });
    });
    describe('臨時ダイヤ', () => {
        const special = {
            calendarId: 'special-1',
            calendarName: '埼スタ臨',
            startDate: '2026-03-14',
            parentCalendarIds: ['calendar-1'],
        } as unknown as SpecialCalendarDetailsDto;

        it('欄に、定期の直後にその臨時の行が並ぶ', () => {
            fixture.componentRef.setInput('specials', [special]);

            expect(
                component.calendarOptions().map((option) => option.value),
            ).toEqual(['calendar-1', 'calendar-1:special-1']);
        });

        it('臨時を選んでいるときは、欄の値が P:S で、題の字に臨時の名前が付く', () => {
            fixture.componentRef.setInput('mode', 'specified');
            fixture.componentRef.setInput('calendarId', 'calendar-1');
            fixture.componentRef.setInput('specialId', 'special-1');
            fixture.componentRef.setInput('specials', [special]);
            fixture.detectChanges();

            expect(component.selectedCalendarValue()).toBe(
                'calendar-1:special-1',
            );
            expect(component.calendarLabel()).toContain('埼スタ臨');
        });

        it('選んだ値（P か P:S）をそのまま emit する', () => {
            const spy = jest.spyOn(component.calendarIdChange, 'emit');
            component.onCalendarChange('calendar-1:special-1');
            expect(spy).toHaveBeenCalledWith('calendar-1:special-1');
        });
    });
});
