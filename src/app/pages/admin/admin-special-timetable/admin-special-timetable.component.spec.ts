import { HttpErrorResponse } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { Router } from '@angular/router';
import { patchState } from '@ngrx/signals';
import { unprotected } from '@ngrx/signals/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { Subject, of, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarDateService } from 'src/app/libs/calendar/usecase/calendar-date.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { UserState } from 'src/app/global-states/user.state';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { AdminSpecialTimetableDatesHelperComponent } from './components/admin-special-timetable-dates-helper/admin-special-timetable-dates-helper.component';
import { AdminSpecialTimetableFormComponent } from './components/admin-special-timetable-form/admin-special-timetable-form.component';
import { AdminSpecialTimetableOperationsComponent } from './components/admin-special-timetable-operations/admin-special-timetable-operations.component';
import { AdminSpecialTimetableReplacedTripsComponent } from './components/admin-special-timetable-replaced-trips/admin-special-timetable-replaced-trips.component';
import { AdminSpecialTimetableService } from './services/admin-special-timetable.service';
import { AdminSpecialTimetableComponent } from './admin-special-timetable.component';

const WEEKDAY: CalendarDetailsDto = {
    calendarId: 'R1',
    serviceId: 'sv',
    calendarName: '平日',
    sunday: false,
    monday: true,
    tuesday: true,
    wednesday: true,
    thursday: true,
    friday: true,
    saturday: false,
    startDate: '2026-01-01',
    endDate: null,
    createdAt: '',
    updatedAt: '',
};
const HOLIDAY: CalendarDetailsDto = {
    ...WEEKDAY,
    calendarId: 'R2',
    calendarName: '土休日',
    sunday: true,
    monday: false,
    tuesday: false,
    wednesday: false,
    thursday: false,
    friday: false,
    saturday: true,
};
const SPECIAL: SpecialCalendarDetailsDto = {
    calendarId: 'S1',
    serviceId: 'sv',
    calendarName: '花博臨',
    startDate: '2026-01-01',
    endDate: null,
    parentCalendarIds: ['R1'],
    operationMode: 'replace',
    operatingDates: ['2027-03-19', '2027-03-22'],
    replacedTripIds: ['T1'],
};

describe('AdminSpecialTimetableComponent', () => {
    let fixture: ComponentFixture<AdminSpecialTimetableComponent>;
    let dialog: MatDialog;
    const calendarService = {
        findMany: jest.fn(),
        findManySpecial: jest.fn(),
        findOneSpecial: jest.fn(),
        createSpecial: jest.fn(),
        updateSpecial: jest.fn(),
        putDates: jest.fn(),
        deleteSpecial: jest.fn(),
        setReplacedTrips: jest.fn(),
        addOperations: jest.fn(),
        removeOperation: jest.fn(),
        copyOperationsFromParent: jest.fn(),
    };
    const calendarDateService = {
        findMany: jest.fn(),
        findAllByCalendarId: jest.fn(),
    };
    const dateRows = (dates: string[]) =>
        dates.map((date) => ({
            calendarDateId: `cd-${date}`,
            calendarId: 'S1',
            date,
            exceptionType: 1 as const,
            memo: null,
        }));
    const operationService = { findManyByCalendarId: jest.fn() };
    const tripBlockService = { findManyByFilter: jest.fn() };
    const confirmService = { open: jest.fn() };
    const notification = { open: jest.fn() };

    const tick = async (): Promise<void> => {
        await fixture.whenStable();
        fixture.detectChanges();
    };
    const instance = <T>(): T => dialog.openDialogs[0].componentInstance as T;
    const body = (): HTMLElement => document.body;

    beforeEach(async () => {
        jest.clearAllMocks();
        calendarService.findMany.mockReturnValue(of([WEEKDAY, HOLIDAY]));
        calendarService.findManySpecial.mockReturnValue(of([SPECIAL]));
        calendarService.findOneSpecial.mockReturnValue(of(SPECIAL));
        calendarService.createSpecial.mockReturnValue(of(SPECIAL));
        calendarService.updateSpecial.mockReturnValue(of(SPECIAL));
        calendarService.putDates.mockReturnValue(of(undefined));
        calendarService.deleteSpecial.mockReturnValue(of(undefined));
        calendarService.setReplacedTrips.mockReturnValue(of(SPECIAL));
        calendarService.addOperations.mockReturnValue(of([]));
        calendarService.removeOperation.mockReturnValue(of(undefined));
        calendarService.copyOperationsFromParent.mockReturnValue(of([]));
        calendarDateService.findMany.mockReturnValue(of([]));
        calendarDateService.findAllByCalendarId.mockReturnValue(
            of(dateRows(SPECIAL.operatingDates)),
        );
        operationService.findManyByCalendarId.mockReturnValue(of([]));
        tripBlockService.findManyByFilter.mockImplementation(
            (p: { tripDirection: number }) =>
                of(
                    p.tripDirection === 0
                        ? [
                              {
                                  tripBlockId: 'B1',
                                  trips: [
                                      {
                                          tripId: 'T1',
                                          tripNumber: '101A',
                                          tripDirection: 0,
                                          times: [
                                              {
                                                  stationId: 's1',
                                                  stopSequence: 1,
                                                  departureDays: 0,
                                                  departureTime: '06:00:00',
                                              },
                                          ],
                                      },
                                      {
                                          tripId: 'T2',
                                          tripNumber: '103A',
                                          tripDirection: 0,
                                          times: [
                                              {
                                                  stationId: 's1',
                                                  stopSequence: 1,
                                                  departureDays: 0,
                                                  departureTime: '07:00:00',
                                              },
                                          ],
                                      },
                                  ],
                              },
                          ]
                        : [],
                ),
        );
        confirmService.open.mockReturnValue({ afterClosed: () => of(true) });

        await TestBed.configureTestingModule({
            imports: [AdminSpecialTimetableComponent, NoopAnimationsModule],
            providers: [
                AdminSpecialTimetableService,
                { provide: CalendarService, useValue: calendarService },
                { provide: CalendarDateService, useValue: calendarDateService },
                { provide: OperationService, useValue: operationService },
                { provide: TripBlockService, useValue: tripBlockService },
                { provide: ConfirmDialogService, useValue: confirmService },
                { provide: NotificationService, useValue: notification },
            ],
        }).compileComponents();
        dialog = TestBed.inject(MatDialog);
        patchState(unprotected(TestBed.inject(UserState)), {
            role: 'manager',
        });
        fixture = TestBed.createComponent(AdminSpecialTimetableComponent);
        fixture.detectChanges();
        await tick();
    });

    afterEach(() => {
        dialog.closeAll();
    });

    // 行の操作は ⋮ のメニューの中にある。メニューを開いてから、
    // body に出た項目を押す
    const ROW_ACTIONS = [
        'special-edit',
        'special-assign-operations',
        'special-replaced',
        'special-trips',
        'special-operations',
        'special-delete',
    ];
    const click = (testId: string, scope: ParentNode = body()): void => {
        if (ROW_ACTIONS.includes(testId)) {
            (
                scope.querySelector(
                    '[data-testid="special-menu"]',
                ) as HTMLElement
            ).click();
            fixture.detectChanges();
            scope = body();
        }
        (
            scope.querySelector(`[data-testid="${testId}"]`) as HTMLElement
        ).click();
    };

    const menuItems = (): string[] => {
        (
            fixture.nativeElement.querySelector(
                '[data-testid="special-menu"]',
            ) as HTMLElement
        ).click();
        fixture.detectChanges();
        return ROW_ACTIONS.filter(
            (id) => body().querySelector(`[data-testid="${id}"]`) !== null,
        );
    };

    it('editor には作成・編集・置き換える列車・削除を出さず、運用の割り当て・列車・運用を出す', async () => {
        patchState(unprotected(TestBed.inject(UserState)), {
            role: 'editor',
        });
        await tick();
        expect(
            fixture.nativeElement.querySelector(
                '[data-testid="special-create"]',
            ),
        ).toBeNull();
        expect(menuItems()).toEqual([
            'special-assign-operations',
            'special-trips',
            'special-operations',
        ]);
    });

    it('manager には全部を出す', () => {
        expect(
            fixture.nativeElement.querySelector(
                '[data-testid="special-create"]',
            ),
        ).not.toBeNull();
        expect(menuItems()).toEqual(ROW_ACTIONS);
    });

    it('一覧が出る', () => {
        const rows = fixture.nativeElement.querySelectorAll(
            '[data-testid="special-row"]',
        );
        expect(rows).toHaveLength(1);
        expect(rows[0]).toHaveTextContent(/花博臨/);
        expect(rows[0]).toHaveTextContent(/置き換え/);
        expect(rows[0]).toHaveTextContent(/2 日/);
        expect(fixture.nativeElement.querySelector('h1')).toBeNull();
    });

    describe('一覧の行の見た目', () => {
        const render = async (
            specials: SpecialCalendarDetailsDto[],
        ): Promise<HTMLElement> => {
            calendarService.findManySpecial.mockReturnValue(of(specials));
            fixture = TestBed.createComponent(AdminSpecialTimetableComponent);
            fixture.detectChanges();
            await tick();
            return fixture.nativeElement as HTMLElement;
        };
        const range = (el: HTMLElement): HTMLElement | null =>
            el.querySelector('[data-testid="special-date-range"]');

        it.each([
            [['2026-05-02', '2026-04-18'], '（2026/4/18〜5/2）'],
            [['2025-12-30', '2026-01-03'], '（2025/12/30〜2026/1/3）'],
            [['2026-04-04'], '（2026/4/4）'],
        ])('運転日 %j は %s と出す', async (operatingDates, expected) => {
            const el = await render([{ ...SPECIAL, operatingDates }]);
            expect(range(el)).toHaveTextContent(expected);
        });

        it.each([
            ['append', '追加', 'tw-text-blue-700'],
            ['replace', '置き換え', 'tw-text-orange-800'],
            ['none', '運用なし', 'tw-text-grey-700'],
        ] as const)(
            '運用の持ち方 %s は名前の左の札に「%s」と出す',
            async (operationMode, label, colorClass) => {
                const el = await render([{ ...SPECIAL, operationMode }]);
                const tag = el.querySelector(
                    '[data-testid="special-mode"]',
                ) as HTMLElement;
                expect(tag).toHaveTextContent(label);
                expect(tag.className).toContain(colorClass);
                expect(tag.className).toContain('tw-border-solid');
                expect(
                    tag.nextElementSibling?.getAttribute('data-testid'),
                ).toBe('special-name');
            },
        );

        it('2 行目は親・運転日・置き換えの 3 つで、置き換えは運用の持ち方によらず出す', async () => {
            const el = await render([
                {
                    ...SPECIAL,
                    operationMode: 'append',
                    replacedTripIds: ['T1'],
                },
            ]);
            const meta = el.querySelector(
                '[data-testid="special-meta"]',
            ) as HTMLElement;
            const items = Array.from(meta.children).map((c) =>
                c.textContent?.replace(/\s+/g, ' ').trim(),
            );
            expect(items).toEqual([
                '親 平日',
                '運転日 2 日（2027/3/19〜3/22）',
                '置き換え 1 本',
            ]);
            expect(meta).not.toHaveTextContent('・');
        });

        it('作成ボタンの行の左に件数を出し、0 件では出さない', async () => {
            const el = await render([
                SPECIAL,
                { ...SPECIAL, calendarId: 'S2' },
            ]);
            expect(
                el.querySelector('[data-testid="special-count"]'),
            ).toHaveTextContent('2 件');
            const none = await render([]);
            expect(
                none.querySelector('[data-testid="special-count"]'),
            ).toBeNull();
        });

        it('manager でなくても件数は出す', async () => {
            patchState(unprotected(TestBed.inject(UserState)), {
                role: 'editor',
            });
            const el = await render([SPECIAL]);
            expect(
                el.querySelector('[data-testid="special-count"]'),
            ).toHaveTextContent('1 件');
        });
    });

    describe('メニューの区切り', () => {
        const dividers = (): number => {
            (
                fixture.nativeElement.querySelector(
                    '[data-testid="special-menu"]',
                ) as HTMLElement
            ).click();
            fixture.detectChanges();
            return body().querySelectorAll('mat-divider').length;
        };

        it('manager は 4 つのまとまりの間に線を 3 本引く', () => {
            expect(dividers()).toBe(3);
        });

        it('editor は割り当てのまとまりと列車・運用のまとまりの間に 1 本', async () => {
            patchState(unprotected(TestBed.inject(UserState)), {
                role: 'editor',
            });
            await tick();
            expect(dividers()).toBe(1);
        });

        it('editor で運用なしなら、列車・運用だけで線は引かない', async () => {
            patchState(unprotected(TestBed.inject(UserState)), {
                role: 'editor',
            });
            calendarService.findManySpecial.mockReturnValue(
                of([{ ...SPECIAL, operationMode: 'none' }]),
            );
            fixture = TestBed.createComponent(AdminSpecialTimetableComponent);
            fixture.detectChanges();
            await tick();
            expect(dividers()).toBe(0);
        });

        it('列車の追加の項目は出さない', () => {
            dividers();
            expect(
                body().querySelector(
                    '[data-testid="special-add-trip-inbound"]',
                ),
            ).toBeNull();
            expect(
                body().querySelector(
                    '[data-testid="special-add-trip-outbound"]',
                ),
            ).toBeNull();
        });
    });

    it('説明文は置かず、作成ボタンはカードの中の右上に置く', () => {
        const main = fixture.nativeElement.querySelector('main') as HTMLElement;
        expect(main.firstElementChild?.tagName).not.toBe('P');
        const card = fixture.nativeElement.querySelector(
            '[data-testid="special-card"]',
        ) as HTMLElement;
        expect(
            card.querySelector('[data-testid="special-create"]'),
        ).not.toBeNull();
    });

    it('作成ダイアログが 4 項目を送る', async () => {
        click('special-create', fixture.nativeElement);
        await tick();
        const form = instance<AdminSpecialTimetableFormComponent>();
        form.form.patchValue({
            calendarName: '  新規臨  ',
            parentCalendarIds: ['R1'],
            operationMode: 'append',
        });
        form.addDates(['2027-04-02', '2027-04-01']);
        await tick();
        click('form-save');
        expect(calendarService.createSpecial).toHaveBeenCalledWith({
            calendarName: '新規臨',
            parentCalendarIds: ['R1'],
            operationMode: 'append',
            operatingDates: ['2027-04-01', '2027-04-02'],
        });
        await tick();
        expect(dialog.openDialogs).toHaveLength(0);
        expect(calendarService.findManySpecial).toHaveBeenCalledTimes(2);
    });

    it('置き換えで親が 2 つなら保存できない', async () => {
        click('special-create', fixture.nativeElement);
        await tick();
        const form = instance<AdminSpecialTimetableFormComponent>();
        form.form.patchValue({
            calendarName: 'x',
            parentCalendarIds: ['R1', 'R2'],
            operationMode: 'replace',
        });
        form.addDates(['2027-04-01']);
        await tick();
        expect(
            body().querySelector('[data-testid="parent-error"]'),
        ).not.toBeNull();
        click('form-save');
        expect(calendarService.createSpecial).not.toHaveBeenCalled();
    });

    describe('編集の保存', () => {
        const unprocessable = (message: string): HttpErrorResponse =>
            new HttpErrorResponse({
                status: 422,
                error: { message, statusCode: 422 },
            });
        const openEdit =
            async (): Promise<AdminSpecialTimetableFormComponent> => {
                click('special-edit', fixture.nativeElement);
                await tick();
                return instance<AdminSpecialTimetableFormComponent>();
            };

        beforeEach(() => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
        });

        it('PATCH のあとに運転日を丸ごと PUT し、PATCH の body に operatingDates が入らない', async () => {
            const calls: string[] = [];
            calendarService.updateSpecial.mockImplementation(() => {
                calls.push('updateSpecial');
                return of(SPECIAL);
            });
            calendarService.putDates.mockImplementation(() => {
                calls.push('putDates');
                return of(undefined);
            });
            const form = await openEdit();
            form.form.patchValue({ calendarName: '花博臨2' });
            form.removeDate('2027-03-22');
            form.addDates(['2027-03-25']);
            await tick();
            click('form-save');
            expect(calls).toEqual(['updateSpecial', 'putDates']);
            expect(calendarService.updateSpecial).toHaveBeenCalledWith('S1', {
                calendarName: '花博臨2',
                parentCalendarIds: ['R1'],
                operationMode: 'replace',
            });
            expect(
                'operatingDates' in
                    calendarService.updateSpecial.mock.calls[0][1],
            ).toBe(false);
            expect(calendarService.putDates).toHaveBeenCalledWith('S1', [
                { date: '2027-03-19', memo: null },
                { date: '2027-03-25', memo: null },
            ]);
        });

        it('全部の日を入れ替えても、PATCH のあとに PUT 1 回で送る', async () => {
            const form = await openEdit();
            form.removeDate('2027-03-19');
            form.removeDate('2027-03-22');
            form.addDates(['2027-03-25']);
            await tick();
            click('form-save');
            expect(calendarService.putDates).toHaveBeenCalledTimes(1);
            expect(calendarService.putDates).toHaveBeenCalledWith('S1', [
                { date: '2027-03-25', memo: null },
            ]);
        });

        it('運転日だけを変えたときは PATCH を呼ばない', async () => {
            const form = await openEdit();
            form.removeDate('2027-03-22');
            await tick();
            click('form-save');
            expect(calendarService.updateSpecial).not.toHaveBeenCalled();
            expect(calendarService.putDates).toHaveBeenCalledWith('S1', [
                { date: '2027-03-19', memo: null },
            ]);
        });

        it('運転日を変えないときは日付の口を呼ばない', async () => {
            const form = await openEdit();
            form.form.patchValue({ calendarName: '花博臨2' });
            await tick();
            click('form-save');
            expect(calendarService.updateSpecial).toHaveBeenCalled();
            expect(calendarService.putDates).not.toHaveBeenCalled();
        });

        it('運転日が 1000 日を超えたら保存できない', async () => {
            const form = await openEdit();
            const dates = (n: number): string[] =>
                Array.from({ length: n }, (_, i) =>
                    new Date(Date.UTC(2028, 0, 1 + i))
                        .toISOString()
                        .slice(0, 10),
                );
            const save = (): HTMLButtonElement =>
                body().querySelector(
                    '[data-testid="form-save"]',
                ) as HTMLButtonElement;
            form.operatingDates.set(dates(1000));
            await tick();
            expect(save().disabled).toBe(false);
            form.operatingDates.set(dates(1001));
            await tick();
            click('form-save');
            expect(calendarService.putDates).not.toHaveBeenCalled();
            expect(save().disabled).toBe(true);
        });

        it('PATCH が 422 なら、足す口を呼ばず、API の文をダイアログに出して閉じない', async () => {
            calendarService.updateSpecial.mockReturnValue(
                throwError(() => unprocessable('親の期間の外です')),
            );
            const form = await openEdit();
            form.form.patchValue({ calendarName: '花博臨2' });
            form.addDates(['2027-03-25']);
            await tick();
            click('form-save');
            await tick();
            expect(calendarService.putDates).not.toHaveBeenCalled();
            const alert = body().querySelector(
                '[data-testid="special-form-error"]',
            ) as HTMLElement;
            expect(alert).toHaveTextContent('親の期間の外です');
            expect(alert).toHaveAttribute('role', 'alert');
            expect(dialog.openDialogs).toHaveLength(1);
        });

        it('失敗のあとの保存は、読み直した運転日との差だけを見る', async () => {
            calendarService.updateSpecial.mockReturnValue(
                throwError(() => unprocessable('親の期間の外です')),
            );
            const form = await openEdit();
            form.form.patchValue({ calendarName: '花博臨2' });
            form.removeDate('2027-03-22');
            await tick();
            // 読み直しは、外したあとの運転日を返す
            calendarService.findManySpecial.mockReturnValue(
                of([{ ...SPECIAL, operatingDates: ['2027-03-19'] }]),
            );
            click('form-save');
            await tick();
            expect(calendarService.putDates).not.toHaveBeenCalled();

            calendarService.updateSpecial.mockReturnValue(of(SPECIAL));
            click('form-save');
            await tick();
            expect(calendarService.putDates).not.toHaveBeenCalled();
            expect(calendarService.updateSpecial).toHaveBeenCalledTimes(2);
        });

        it('PUT の直前に運転日を読み直し、読み直した一覧に足した日と外した日を当てて送る', async () => {
            const calls: string[] = [];
            // ほかの端末で 2027-03-30 が足され、2027-03-19 の memo が付いている
            calendarDateService.findAllByCalendarId.mockImplementation(() => {
                calls.push('findAllByCalendarId');
                return of([
                    { ...dateRows(['2027-03-19'])[0], memo: '花博' },
                    ...dateRows(['2027-03-22', '2027-03-30']),
                ]);
            });
            calendarService.putDates.mockImplementation(() => {
                calls.push('putDates');
                return of(undefined);
            });
            const form = await openEdit();
            form.removeDate('2027-03-22');
            form.addDates(['2027-03-25']);
            await tick();
            click('form-save');
            await tick();
            expect(
                calendarDateService.findAllByCalendarId,
            ).toHaveBeenCalledWith('S1');
            expect(calls).toEqual(['findAllByCalendarId', 'putDates']);
            expect(calendarService.putDates).toHaveBeenCalledWith('S1', [
                { date: '2027-03-19', memo: '花博' },
                { date: '2027-03-25', memo: null },
                { date: '2027-03-30', memo: null },
            ]);
        });

        it('読み直しに失敗したら PUT せず、ダイアログに失敗を出して閉じない', async () => {
            calendarDateService.findAllByCalendarId.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 500 })),
            );
            const form = await openEdit();
            form.addDates(['2027-03-25']);
            await tick();
            click('form-save');
            await tick();
            expect(calendarService.putDates).not.toHaveBeenCalled();
            expect(
                body().querySelector('[data-testid="special-form-error"]'),
            ).toHaveTextContent('保存できませんでした');
            expect(dialog.openDialogs).toHaveLength(1);
        });

        it('読み直した一覧に当てた結果が 1000 日を超えたら PUT しない', async () => {
            const many = Array.from({ length: 1000 }, (_, i) =>
                new Date(Date.UTC(2028, 0, 1 + i)).toISOString().slice(0, 10),
            );
            calendarDateService.findAllByCalendarId.mockReturnValue(
                of(dateRows(many)),
            );
            const form = await openEdit();
            form.addDates(['2027-03-25']);
            await tick();
            click('form-save');
            await tick();
            expect(calendarService.putDates).not.toHaveBeenCalled();
            expect(dialog.openDialogs).toHaveLength(1);
        });

        it('PUT が 422 なら、API の文をダイアログに出して閉じない', async () => {
            calendarService.putDates.mockReturnValue(
                throwError(() => unprocessable('親の期間の外です')),
            );
            const form = await openEdit();
            form.addDates(['2027-03-25']);
            await tick();
            click('form-save');
            await tick();
            expect(
                body().querySelector('[data-testid="special-form-error"]'),
            ).toHaveTextContent('親の期間の外です');
            expect(dialog.openDialogs).toHaveLength(1);
        });
    });

    it('運転日の補助が、親の走る日だけを入れる', async () => {
        click('special-create', fixture.nativeElement);
        await tick();
        const form = instance<AdminSpecialTimetableFormComponent>();
        form.form.patchValue({
            calendarName: 'x',
            parentCalendarIds: ['R1', 'R2'],
            operationMode: 'append',
        });
        await tick();
        const helperInstance =
            form.helper() as AdminSpecialTimetableDatesHelperComponent;
        // 2027-03-20（土）〜03-24（水）の土休日 = 土日
        helperInstance.from.setValue(new Date(2027, 2, 20));
        helperInstance.to.setValue(new Date(2027, 2, 24));
        helperInstance.kind.setValue('holiday');
        helperInstance.add();
        await tick();
        expect(form.operatingDates()).toEqual(['2027-03-20', '2027-03-21']);
    });

    it('置き換える列車を選んで保存する', async () => {
        click('special-replaced', fixture.nativeElement);
        await tick();
        await tick();
        const checkboxes = body().querySelectorAll('mat-checkbox');
        expect(checkboxes).toHaveLength(2);
        expect(body()).toHaveTextContent(/置き換え中/);
        const second = instance<AdminSpecialTimetableReplacedTripsComponent>();
        second.toggle('T2', true);
        second.toggle('T1', false);
        await tick();
        click('replaced-save');
        expect(calendarService.setReplacedTrips).toHaveBeenCalledWith('S1', [
            'T2',
        ]);
    });

    describe('運用', () => {
        const OP = {
            operationId: 'O1',
            calendarId: 'S1',
            operationNumber: '91K',
            createdAt: '',
            updatedAt: '',
        };
        const unprocessable = (message: string): HttpErrorResponse =>
            new HttpErrorResponse({
                status: 422,
                error: { message, statusCode: 422 },
            });

        beforeEach(async () => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            click('special-operations', fixture.nativeElement);
            await tick();
        });

        it('足す・消す・写す', async () => {
            // 運用が無いので写せる
            click('operation-copy');
            expect(
                calendarService.copyOperationsFromParent,
            ).toHaveBeenCalledWith('S1');
            await tick();

            // 写したあとの取り直しで運用が出る
            operationService.findManyByCalendarId.mockReturnValue(of([OP]));
            const ops = instance<AdminSpecialTimetableOperationsComponent>();
            ops.numbers.setValue('91K, 92K');
            click('operation-add');
            expect(calendarService.addOperations).toHaveBeenCalledWith('S1', [
                '91K',
                '92K',
            ]);
            await tick();

            click('operation-remove');
            expect(calendarService.removeOperation).toHaveBeenCalledWith(
                'S1',
                'O1',
            );
        });

        it('送信中は、押せず、もう一度押しても送らない', async () => {
            const pending = new Subject<never[]>();
            calendarService.copyOperationsFromParent.mockReturnValue(pending);
            click('operation-copy');
            await tick();
            const button = body().querySelector(
                '[data-testid="operation-copy"]',
            ) as HTMLButtonElement;
            expect(button.disabled).toBe(true);
            button.click();
            click('operation-add');
            expect(
                calendarService.copyOperationsFromParent,
            ).toHaveBeenCalledTimes(1);
            expect(calendarService.addOperations).not.toHaveBeenCalled();

            pending.next([]);
            pending.complete();
            await tick();
            expect(
                (
                    body().querySelector(
                        '[data-testid="operation-add"]',
                    ) as HTMLButtonElement
                ).disabled,
            ).toBe(false);
        });

        it('足す・写すが 422 なら、本文を通知に出す', async () => {
            calendarService.addOperations.mockReturnValue(
                throwError(() => unprocessable('運用番号が重なっています')),
            );
            instance<AdminSpecialTimetableOperationsComponent>().numbers.setValue(
                '91K',
            );
            click('operation-add');
            expect(notification.open).toHaveBeenCalledWith(
                '運用番号が重なっています',
                'OK',
            );

            calendarService.copyOperationsFromParent.mockReturnValue(
                throwError(() => unprocessable('すでに運用があります')),
            );
            click('operation-copy');
            expect(notification.open).toHaveBeenCalledWith(
                'すでに運用があります',
                'OK',
            );
        });

        it('消すが 422 なら、本文を通知に出す', async () => {
            operationService.findManyByCalendarId.mockReturnValue(of([OP]));
            instance<AdminSpecialTimetableOperationsComponent>().numbers.setValue(
                '91K',
            );
            click('operation-add');
            await tick();
            calendarService.removeOperation.mockReturnValue(
                throwError(() => unprocessable('運用が使われています')),
            );
            click('operation-remove');
            expect(notification.open).toHaveBeenCalledWith(
                '運用が使われています',
                'OK',
            );
        });
    });

    describe('保存の失敗', () => {
        beforeEach(() => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
        });

        it('作成ダイアログの保存が 422 なら、本文を通知に出し、閉じない', async () => {
            calendarService.createSpecial.mockReturnValue(
                throwError(
                    () =>
                        new HttpErrorResponse({
                            status: 422,
                            error: { message: '日付が親の期間の外です' },
                        }),
                ),
            );
            click('special-create', fixture.nativeElement);
            await tick();
            const form = instance<AdminSpecialTimetableFormComponent>();
            form.form.patchValue({
                calendarName: 'x',
                parentCalendarIds: ['R1'],
                operationMode: 'none',
            });
            form.addDates(['2027-04-01']);
            await tick();
            click('form-save');
            expect(notification.open).toHaveBeenCalledWith(
                '日付が親の期間の外です',
                'OK',
            );
            expect(dialog.openDialogs).toHaveLength(1);
        });

        it('置き換える列車の保存が失敗したら、通知し、閉じない', async () => {
            calendarService.setReplacedTrips.mockReturnValue(
                throwError(
                    () =>
                        new HttpErrorResponse({
                            status: 422,
                            error: { message: '列車が運用で使われています' },
                        }),
                ),
            );
            click('special-replaced', fixture.nativeElement);
            await tick();
            await tick();
            click('replaced-save');
            expect(notification.open).toHaveBeenCalledWith(
                '列車が運用で使われています',
                'OK',
            );
            expect(dialog.openDialogs).toHaveLength(1);
        });

        it('書いたあとの一覧の取り直しに失敗したら、通知する', async () => {
            click('special-create', fixture.nativeElement);
            await tick();
            const form = instance<AdminSpecialTimetableFormComponent>();
            form.form.patchValue({
                calendarName: 'x',
                parentCalendarIds: ['R1'],
                operationMode: 'none',
            });
            form.addDates(['2027-04-01']);
            await tick();
            calendarService.findManySpecial.mockReturnValue(
                throwError(() => new Error('network')),
            );
            click('form-save');
            expect(notification.open).toHaveBeenCalledWith(
                '一覧の更新に失敗しました。再読み込みしてください',
                'OK',
            );
        });
    });

    it('削除は確認のあとに送る', async () => {
        confirmService.open.mockReturnValueOnce({
            afterClosed: () => of(false),
        });
        click('special-delete', fixture.nativeElement);
        expect(calendarService.deleteSpecial).not.toHaveBeenCalled();

        click('special-delete', fixture.nativeElement);
        expect(confirmService.open).toHaveBeenCalledTimes(2);
        expect(calendarService.deleteSpecial).toHaveBeenCalledWith('S1');
        expect(notification.open).toHaveBeenCalledWith(
            '臨時ダイヤを削除しました',
            'OK',
        );
    });

    it('422 の本文を通知にそのまま出す', async () => {
        calendarService.deleteSpecial.mockReturnValue(
            throwError(
                () =>
                    new HttpErrorResponse({
                        status: 422,
                        error: {
                            message: '臨時ダイヤの列車が残っています',
                            statusCode: 422,
                        },
                    }),
            ),
        );
        jest.spyOn(console, 'error').mockImplementation(() => undefined);
        click('special-delete', fixture.nativeElement);
        expect(notification.open).toHaveBeenCalledWith(
            '臨時ダイヤの列車が残っています',
            'OK',
        );
    });

    describe('列車・運用の割り当ての移動', () => {
        let navigate: jest.SpyInstance;
        beforeEach(() => {
            navigate = jest
                .spyOn(TestBed.inject(Router), 'navigate')
                .mockResolvedValue(true);
        });
        const openMenu = (): void => {
            (
                fixture.nativeElement.querySelector(
                    '[data-testid="special-menu"]',
                ) as HTMLElement
            ).click();
            fixture.detectChanges();
        };

        it('「列車」が管理の列車のページへ臨時ダイヤを指定して移動する', () => {
            click('special-trips', fixture.nativeElement);
            expect(navigate).toHaveBeenCalledWith([
                '/admin/trips',
                { calendar_id: 'S1' },
            ]);
        });

        it('「運用を割り当てる」が親の全線時刻表へ移動する', () => {
            click('special-assign-operations', fixture.nativeElement);
            expect(navigate).toHaveBeenCalledWith([
                'timetable',
                'all-line',
                {
                    calendar_id: 'R1',
                    trip_direction: 0,
                    operation_calendar_id: 'S1',
                },
            ]);
        });

        it('運用なしなら「運用を割り当てる」を表示しない', async () => {
            calendarService.findManySpecial.mockReturnValue(
                of([{ ...SPECIAL, operationMode: 'none' }]),
            );
            fixture = TestBed.createComponent(AdminSpecialTimetableComponent);
            fixture.detectChanges();
            await tick();
            openMenu();
            expect(
                body().querySelector(
                    '[data-testid="special-assign-operations"]',
                ),
            ).toBeNull();
            expect(
                body().querySelector('[data-testid="special-trips"]'),
            ).not.toBeNull();
        });

        it('親が 2 つなら親ごとに項目を表示する', async () => {
            calendarService.findManySpecial.mockReturnValue(
                of([
                    {
                        ...SPECIAL,
                        operationMode: 'append',
                        parentCalendarIds: ['R1', 'R2'],
                    },
                ]),
            );
            fixture = TestBed.createComponent(AdminSpecialTimetableComponent);
            fixture.detectChanges();
            await tick();
            openMenu();
            const items = Array.from(
                body().querySelectorAll(
                    '[data-testid="special-assign-operations"]',
                ),
            ) as HTMLElement[];
            expect(items.map((i) => i.textContent?.trim())).toEqual([
                expect.stringContaining('運用を割り当てる（平日）'),
                expect.stringContaining('運用を割り当てる（土休日）'),
            ]);
            items[1].click();
            expect(navigate).toHaveBeenCalledWith([
                'timetable',
                'all-line',
                {
                    calendar_id: 'R2',
                    trip_direction: 0,
                    operation_calendar_id: 'S1',
                },
            ]);
        });
    });
});
