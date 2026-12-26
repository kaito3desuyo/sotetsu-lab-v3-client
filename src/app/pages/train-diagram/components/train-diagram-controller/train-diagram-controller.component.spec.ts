import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { of } from 'rxjs';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { FilterChipsComponent } from 'src/app/shared/filter-chips/filter-chips.component';
import { TrainDiagramControllerComponent } from './train-diagram-controller.component';

describe('TrainDiagramControllerComponent', () => {
    let component: TrainDiagramControllerComponent;
    let fixture: ComponentFixture<TrainDiagramControllerComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TrainDiagramControllerComponent],
            providers: [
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
                            {
                                routeId: 'route-2',
                                routeName: 'いずみ野線',
                                agencyId: 'agency-1',
                            },
                        ]),
                    },
                },
                {
                    provide: AgencyListState,
                    useValue: {
                        agencies: signal([
                            { agencyId: 'agency-1', agencyName: '相鉄' },
                        ]),
                    },
                },
            ],
        }).compileComponents();

        fixture = TestBed.createComponent(TrainDiagramControllerComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('routeOptions: 会社名を group に設定する', () => {
        expect(component.routeOptions()).toEqual([
            { value: 'route-1', label: '本線', group: '相鉄' },
            { value: 'route-2', label: 'いずみ野線', group: '相鉄' },
        ]);
    });

    it('onRouteChange: 複数選択の値を emit する', () => {
        const spy = jest.spyOn(component.routeIdsChange, 'emit');
        component.onRouteChange(['route-1', 'route-2']);
        expect(spy).toHaveBeenCalledWith(['route-1', 'route-2']);
    });

    it('畳まない（折りたたみパネルを使わない）', () => {
        expect(
            fixture.nativeElement.querySelector('app-collapsible-panel'),
        ).toBeNull();
    });

    it('路線チップは複数選択・横スクロール 1 行', () => {
        const chips = fixture.debugElement.query(
            By.directive(FilterChipsComponent),
        ).componentInstance as FilterChipsComponent;
        expect(chips.mode()).toBe('multiple');
        expect(chips.scrollMode()).toBe(true);
    });

    it('「時刻へ跳ぶ」の選択肢が 22 個（4:00〜25:00）', async () => {
        // mat-select の options は overlay（document.body 直下）にレンダーされるため、
        // 2つ目（「時刻へ跳ぶ」）の mat-select トリガーを開いて body から options を読む。
        const trigger: HTMLElement =
            fixture.nativeElement.querySelectorAll('mat-select')[1];
        trigger.click();
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();

        const options = document.querySelectorAll(
            '.cdk-overlay-container mat-option',
        );
        expect(options.length).toBe(22);
        expect(options[0].textContent?.trim()).toBe('4:00');
        expect(options[21].textContent?.trim()).toBe('25:00');
    });

    it('「時刻へ跳ぶ」で 18 を選ぶと jumpToHour に 18 を emit し、select の値を null に戻す', () => {
        const spy = jest.spyOn(component.jumpToHour, 'emit');
        const event = {
            value: 18,
            source: { value: 18 },
        } as any;
        component.onJump(event);
        expect(spy).toHaveBeenCalledWith(18);
        expect(event.source.value).toBeNull();
    });

    it('showNowButton=false のとき「今」ボタンは無く、true のとき有って押すと jumpToNow を emit する', () => {
        expect(
            fixture.nativeElement.querySelector('[data-now-button]'),
        ).toBeNull();

        fixture.componentRef.setInput('showNowButton', true);
        fixture.detectChanges();

        const button: HTMLButtonElement =
            fixture.nativeElement.querySelector('[data-now-button]');
        expect(button).not.toBeNull();

        const spy = jest.spyOn(component.jumpToNow, 'emit');
        button.click();
        expect(spy).toHaveBeenCalled();
    });

    it('− で zoomStep に -1、＋ で zoomStep に 1 を emit する', () => {
        const spy = jest.spyOn(component.zoomStep, 'emit');

        const zoomOut: HTMLButtonElement =
            fixture.nativeElement.querySelector('[data-zoom-out]');
        zoomOut.click();
        expect(spy).toHaveBeenCalledWith(-1);

        const zoomIn: HTMLButtonElement =
            fixture.nativeElement.querySelector('[data-zoom-in]');
        zoomIn.click();
        expect(spy).toHaveBeenCalledWith(1);
    });

    it('Task 13: ダイヤ選択欄はスマホで行いっぱい・sm 以上で 320px 固定幅', () => {
        const calendarField: HTMLElement =
            fixture.nativeElement.querySelectorAll('mat-form-field')[0];
        expect(calendarField.className).toContain('tw-basis-full');
        expect(calendarField.className).toContain('sm:tw-w-80');
        expect(calendarField.className).toContain('sm:tw-basis-auto');
        expect(calendarField.className).toContain('sm:tw-flex-none');
    });

    // 上り/下りの切り替えは app-segment-toggle（docs/design.md 操作カード）
    it('方向の切り替えは共通の app-segment-toggle で、上り・下り・両方の順', () => {
        // 先頭は「ダイヤ／日付」の切り替え。方向はその次
        const toggle = fixture.nativeElement.querySelectorAll(
            'app-segment-toggle',
        )[1] as HTMLElement;
        expect(toggle).not.toBeNull();
        expect(
            Array.from(toggle.querySelectorAll('mat-button-toggle')).map((t) =>
                t.textContent?.trim(),
            ),
        ).toEqual(['上り', '下り', '両方']);
    });

    it('方向のトグルで directionFilterChange を emit する', () => {
        const spy = jest.spyOn(component.directionFilterChange, 'emit');
        // 上り・下り・両方の順で並ぶ最初のトグル（上り）を押す
        const upToggle: HTMLElement = fixture.nativeElement.querySelectorAll(
            'app-segment-toggle:nth-of-type(2) mat-button-toggle',
        )[0];
        upToggle
            .querySelector('button')
            ?.dispatchEvent(new MouseEvent('click'));
        fixture.detectChanges();
        expect(spy).toHaveBeenCalledWith('up');
    });

    describe('ダイヤ／日付の切り替え', () => {
        const toggleButtons = (): HTMLElement[] =>
            Array.from(
                fixture.nativeElement
                    .querySelectorAll('app-segment-toggle')[0]
                    .querySelectorAll('mat-button-toggle button'),
            );

        it('先頭に「ダイヤ」「日付」の順で並ぶ', () => {
            const labels = Array.from(
                fixture.nativeElement
                    .querySelectorAll('app-segment-toggle')[0]
                    .querySelectorAll('mat-button-toggle'),
            ).map((t) => (t as HTMLElement).textContent?.trim());

            expect(labels).toEqual(['ダイヤ', '日付']);
        });

        it('ダイヤで開いているときはダイヤの選択を出し、日付の入力は出さない', () => {
            fixture.componentRef.setInput('calendarId', 'calendar-1');
            fixture.detectChanges();

            expect(component.mode()).toBe('calendar');
            expect(
                fixture.nativeElement.querySelector('mat-select'),
            ).not.toBeNull();
            expect(
                fixture.nativeElement.querySelector('[data-today-button]'),
            ).toBeNull();
        });

        it('日付モードでは日付の入力と「今日」を出し、ダイヤの選択は出さない', () => {
            fixture.componentRef.setInput('date', '2027-03-19');
            fixture.detectChanges();

            expect(component.mode()).toBe('date');
            expect(
                fixture.nativeElement.querySelector('input[matinput]'),
            ).not.toBeNull();
            expect(
                fixture.nativeElement.querySelector('[data-today-button]'),
            ).not.toBeNull();
            expect(
                fixture.nativeElement.querySelector('mat-label'),
            ).toHaveTextContent('日付');
        });

        it('「日付」を押すと modeChange(date) を emit する', () => {
            fixture.componentRef.setInput('calendarId', 'calendar-1');
            fixture.detectChanges();
            const spy = jest.spyOn(component.modeChange, 'emit');

            toggleButtons()[1].dispatchEvent(new MouseEvent('click'));

            expect(spy).toHaveBeenCalledWith('date');
        });

        it('「ダイヤ」を押すと modeChange(calendar) を emit する', () => {
            fixture.componentRef.setInput('date', '2027-03-19');
            fixture.detectChanges();
            const spy = jest.spyOn(component.modeChange, 'emit');

            toggleButtons()[0].dispatchEvent(new MouseEvent('click'));

            expect(spy).toHaveBeenCalledWith('calendar');
        });

        it('「今日」を押すと todayClick を emit する', () => {
            fixture.componentRef.setInput('date', '2027-03-19');
            fixture.detectChanges();
            const spy = jest.spyOn(component.todayClick, 'emit');

            (
                fixture.nativeElement.querySelector(
                    '[data-today-button]',
                ) as HTMLElement
            ).click();

            expect(spy).toHaveBeenCalled();
        });

        it('onDateInput: 選んだ日を yyyy-MM-dd で emit する', () => {
            const spy = jest.spyOn(component.dateChange, 'emit');

            component.onDateInput({ value: new Date(2027, 2, 19) } as never);

            expect(spy).toHaveBeenCalledWith('2027-03-19');
        });
    });

    describe('ダイヤの欄の臨時', () => {
        const special = {
            calendarId: 'special-1',
            calendarName: '花博臨',
            startDate: '2027-03-01',
            parentCalendarIds: ['calendar-1'],
        };

        it('定期の直後に、その臨時が並ぶ', () => {
            fixture.componentRef.setInput('specials', [special]);
            fixture.detectChanges();

            expect(component.calendarOptions().map((o) => o.value)).toEqual([
                'calendar-1',
                'calendar-1:special-1',
            ]);
        });

        it('臨時を選ぶと「P:S」を emit する', () => {
            const spy = jest.spyOn(component.calendarIdChange, 'emit');
            component.onCalendarChange('calendar-1:special-1');
            expect(spy).toHaveBeenCalledWith('calendar-1:special-1');
        });

        it('臨時を選んでいるとき、欄の値と表示は臨時の行', () => {
            fixture.componentRef.setInput('specials', [special]);
            fixture.componentRef.setInput('calendarId', 'calendar-1');
            fixture.componentRef.setInput('specialId', 'special-1');
            fixture.detectChanges();

            expect(component.selectedCalendarValue()).toBe(
                'calendar-1:special-1',
            );
            expect(component.calendarLabel()).toContain('花博臨');
        });

        it('欄を開くと、臨時の行は字下げして名前だけを出す', async () => {
            fixture.componentRef.setInput('specials', [special]);
            fixture.componentRef.setInput('calendarId', 'calendar-1');
            fixture.detectChanges();
            const trigger: HTMLElement =
                fixture.nativeElement.querySelectorAll('mat-select')[0];
            trigger.click();
            fixture.detectChanges();
            await fixture.whenStable();
            fixture.detectChanges();

            const options = document.querySelectorAll(
                '.cdk-overlay-container mat-option',
            );
            expect(options.length).toBe(2);
            expect(options[1].textContent?.trim()).toBe('花博臨');
            expect(options[1].querySelector('.tw-pl-4')).not.toBeNull();
        });
    });

    describe('列車番号・運用番号で探す', () => {
        it('Enter で、打った文字列を tripSearch に出す', () => {
            const spy = jest.spyOn(component.tripSearch, 'emit');
            const input: HTMLInputElement =
                fixture.nativeElement.querySelector('[data-trip-search]');
            input.value = '54K';
            input.dispatchEvent(new Event('input'));
            input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
            expect(spy).toHaveBeenCalledWith('54K');
        });

        it('IME の変換確定の Enter では tripSearch を出さない', () => {
            const spy = jest.spyOn(component.tripSearch, 'emit');
            const input: HTMLInputElement =
                fixture.nativeElement.querySelector('[data-trip-search]');
            input.value = '５４Ｋ';
            input.dispatchEvent(new Event('input'));
            input.dispatchEvent(
                new KeyboardEvent('keydown', {
                    key: 'Enter',
                    isComposing: true,
                }),
            );
            input.dispatchEvent(
                new KeyboardEvent('keydown', { key: 'Enter', keyCode: 229 }),
            );
            expect(spy).not.toHaveBeenCalled();
        });

        it('検索のボタンでも tripSearch を出す', () => {
            const spy = jest.spyOn(component.tripSearch, 'emit');
            const input: HTMLInputElement =
                fixture.nativeElement.querySelector('[data-trip-search]');
            input.value = '1530';
            input.dispatchEvent(new Event('input'));
            fixture.nativeElement.querySelector('[aria-label="探す"]').click();
            expect(spy).toHaveBeenCalledWith('1530');
        });

        it('searchNotFound が true なら「見つかりません」を出す', () => {
            expect(fixture.nativeElement).not.toHaveTextContent(
                /見つかりません/,
            );
            fixture.componentRef.setInput('searchNotFound', true);
            fixture.detectChanges();
            expect(fixture.nativeElement).toHaveTextContent(/見つかりません/);
        });

        it('打ち直すと tripSearchEdit を出す', () => {
            const spy = jest.spyOn(component.tripSearchEdit, 'emit');
            const input: HTMLInputElement =
                fixture.nativeElement.querySelector('[data-trip-search]');
            input.value = '5';
            input.dispatchEvent(new Event('input'));
            expect(spy).toHaveBeenCalled();
        });
    });
});
