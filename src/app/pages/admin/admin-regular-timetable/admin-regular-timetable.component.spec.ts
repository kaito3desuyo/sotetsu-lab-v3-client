import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { patchState } from '@ngrx/signals';
import { unprotected } from '@ngrx/signals/testing';
import { MatDialog } from '@angular/material/dialog';
import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { addDaysKey } from './utils/revision-dates.util';
import { UserState } from 'src/app/global-states/user.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import {
    DayPattern,
    RegularTimetableDto,
} from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { AdminRegularTimetableComponent } from './admin-regular-timetable.component';
import { AdminRegularTimetableRevisionFormComponent } from './components/admin-regular-timetable-revision-form/admin-regular-timetable-revision-form.component';
import { AdminRegularTimetableService } from './services/admin-regular-timetable.service';

function row(
    id: string,
    dayPattern: DayPattern,
    startDate: string,
    endDate: string | null,
): RegularTimetableDto {
    return {
        calendarId: id,
        serviceId: 'sv',
        calendarName: `名前${id}`,
        sunday: false,
        monday: false,
        tuesday: false,
        wednesday: false,
        thursday: false,
        friday: false,
        saturday: false,
        startDate,
        endDate,
        createdAt: '',
        updatedAt: '',
        dayPattern,
        operationCount: 105,
        tripCount: 1869,
        childCalendarIds: [],
    };
}

const ROWS = [
    row('W2', 'weekday', '2999-03-13', null),
    row('H2', 'holiday', '2999-03-13', null),
    row('W1', 'weekday', '2026-03-14', '2999-03-12'),
    row('O1', 'other', '2026-03-14', '2999-03-12'),
    row('H1', 'holiday', '2026-03-14', '2999-03-12'),
];

describe('AdminRegularTimetableComponent', () => {
    let fixture: ComponentFixture<AdminRegularTimetableComponent>;
    const calendarService = {
        findManyRegular: jest.fn(),
        createRevision: jest.fn(),
        moveRevision: jest.fn(),
        cancelRevision: jest.fn(),
    };
    const calendarListState = { fetch: jest.fn() };
    const confirmService = { open: jest.fn() };
    const notification = { open: jest.fn() };

    async function setup(
        role: string,
        rows: RegularTimetableDto[] = ROWS,
    ): Promise<HTMLElement> {
        jest.resetAllMocks();
        calendarService.findManyRegular.mockReturnValue(of(rows));
        calendarListState.fetch.mockReturnValue(of(undefined));
        confirmService.open.mockReturnValue({ afterClosed: () => of(true) });
        await TestBed.configureTestingModule({
            imports: [AdminRegularTimetableComponent, NoopAnimationsModule],
            providers: [
                provideRouter([]),
                AdminRegularTimetableService,
                { provide: CalendarService, useValue: calendarService },
                { provide: CalendarListState, useValue: calendarListState },
                { provide: ConfirmDialogService, useValue: confirmService },
                { provide: NotificationService, useValue: notification },
            ],
        }).compileComponents();
        patchState(unprotected(TestBed.inject(UserState)), {
            role: role as 'manager',
        });
        fixture = TestBed.createComponent(AdminRegularTimetableComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    it('manager にのみ「改正を作る」と ⋮ を出す', async () => {
        let el = await setup('manager');
        expect(
            el.querySelector('[data-testid="revision-create"]'),
        ).not.toBeNull();
        expect(
            el.querySelectorAll('[data-testid="revision-menu"]').length,
        ).toBe(1);
        TestBed.resetTestingModule();
        el = await setup('editor');
        expect(el.querySelector('[data-testid="revision-create"]')).toBeNull();
        expect(el.querySelector('[data-testid="revision-menu"]')).toBeNull();
    });

    it('行は /admin/regular-timetable/<id> へのリンク', async () => {
        const el = await setup('manager');
        const rows = el.querySelectorAll('[data-testid="regular-row"]');
        expect(rows.length).toBe(5);
        expect(rows[0].tagName).toBe('A');
        expect(rows[0]).toHaveAttribute('href', '/admin/regular-timetable/W2');
        expect(rows[0]).toHaveTextContent(/2999\/3\/13〜/);
        expect(rows[0]).toHaveTextContent(/運用 105/);
        expect(rows[0]).toHaveTextContent(/列車 1869 本/);
        expect(rows[2]).toHaveTextContent(/2026\/3\/14〜2999\/3\/12/);
    });

    it('曜日の指定なしの行に「曜日の指定なし」を添える', async () => {
        const el = await setup('manager');
        const rows = el.querySelectorAll('[data-testid="regular-row"]');
        expect(rows[3]).toHaveTextContent(/曜日の指定なし/);
        expect(rows[2]).not.toHaveTextContent(/曜日の指定なし/);
    });

    it('改正の数を「N 件」で出す', async () => {
        const el = await setup('manager');
        expect(
            el.querySelector('[data-testid="revision-count"]'),
        ).toHaveTextContent('2 件');
    });

    it('改正ごとに状態の札を出す', async () => {
        const ended = [
            row('WE', 'weekday', '2020-03-14', '2020-12-31'),
            row('HE', 'holiday', '2020-03-14', '2020-12-31'),
        ];
        const el = await setup('manager', [...ROWS, ...ended]);
        const chips = Array.from(
            el.querySelectorAll('[data-testid="revision-status"]'),
        );
        expect(
            chips.map((c) => [
                c.getAttribute('data-status'),
                c.textContent?.trim(),
            ]),
        ).toEqual([
            ['planned', '予定'],
            ['running', '運転中'],
            ['ended', '終了'],
        ]);
    });

    it('行に走る曜日の升を出す', async () => {
        const weekday = {
            ...row('WX', 'weekday', '2026-03-14', null),
            monday: true,
            tuesday: true,
            wednesday: true,
            thursday: true,
            friday: true,
        };
        const el = await setup('manager', [
            weekday,
            row('HX', 'holiday', '2026-03-14', null),
        ]);
        const strip = el.querySelector('[data-testid="weekday-strip"]');
        expect(strip).toHaveAttribute(
            'aria-label',
            '走る曜日: 月・火・水・木・金',
        );
        const cells = Array.from(
            strip?.querySelectorAll('[data-testid="weekday-cell"]') ?? [],
        );
        expect(cells.map((c) => c.textContent?.trim())).toEqual([
            '月',
            '火',
            '水',
            '木',
            '金',
            '土',
            '日',
        ]);
        expect(cells.map((c) => c.getAttribute('data-on'))).toEqual([
            'true',
            'true',
            'true',
            'true',
            'true',
            'false',
            'false',
        ]);
    });

    it('土休日ダイヤの行は土・日だけ升が点く', async () => {
        const holiday = {
            ...row('HX', 'holiday', '2026-03-14', null),
            saturday: true,
            sunday: true,
        };
        const el = await setup('manager', [holiday]);
        const strip = el.querySelector('[data-testid="weekday-strip"]');
        expect(strip).toHaveAttribute('aria-label', '走る曜日: 土・日');
        const cells = Array.from(
            strip?.querySelectorAll('[data-testid="weekday-cell"]') ?? [],
        );
        expect(cells.map((c) => c.getAttribute('data-on'))).toEqual([
            'false',
            'false',
            'false',
            'false',
            'false',
            'true',
            'true',
        ]);
    });

    it('other で曜日の値が全部 false の行は升が 1 つも点かない', async () => {
        const el = await setup('manager', [
            row('OX', 'other', '2026-03-14', null),
        ]);
        const r = el.querySelector('[data-testid="regular-row"]');
        expect(
            r?.querySelectorAll('[data-testid="weekday-cell"][data-on="true"]')
                .length,
        ).toBe(0);
        expect(
            r?.querySelector('[data-testid="weekday-strip"]'),
        ).toHaveAttribute('aria-label', '曜日の指定なし');
        expect(r).toHaveTextContent('曜日の指定なし');
    });

    it('other でも曜日の値が立っていれば、その升だけ点き「曜日の指定なし」も出す', async () => {
        const other = {
            ...row('OY', 'other', '2026-03-14', null),
            monday: true,
        };
        const el = await setup('manager', [other]);
        const r = el.querySelector('[data-testid="regular-row"]');
        const on = Array.from(
            r?.querySelectorAll(
                '[data-testid="weekday-cell"][data-on="true"]',
            ) ?? [],
        );
        expect(on.map((c) => c.textContent?.trim())).toEqual(['月']);
        expect(r).toHaveTextContent('曜日の指定なし');
    });

    it('改正が 0 件のとき件数を出さない', async () => {
        const el = await setup('manager', []);
        expect(el.querySelector('[data-testid="revision-count"]')).toBeNull();
    });

    it('状態の札は改正の日の見出しのすぐ右にある', async () => {
        const el = await setup('manager');
        const header = el.querySelector('[data-testid="revision-header"]');
        const h2 = header?.querySelector('h2');
        expect(h2?.className).not.toContain('tw-flex-1');
        expect(h2?.nextElementSibling).toBe(
            header?.querySelector('[data-testid="revision-status"]'),
        );
    });

    it('行に期間・運用・列車を名前の付いた値で出す', async () => {
        const el = await setup('manager');
        const meta = el.querySelector('[data-testid="regular-meta"]');
        expect(meta).toHaveTextContent('期間');
        expect(meta).toHaveTextContent('運用');
        expect(meta).toHaveTextContent('列車');
        expect(meta).toHaveTextContent('1869 本');
    });

    it('ページ名と同じ見出しも説明文も置かない', async () => {
        const el = await setup('manager');
        const headings = Array.from(el.querySelectorAll('h1, h2, h3')).map(
            (h) => h.textContent?.trim(),
        );
        expect(headings).toEqual(['2999/3/13 改正', '2026/3/14 改正']);
        expect(el).not.toHaveTextContent(/定期ダイヤ /);
    });

    describe('改正の操作', () => {
        const RESULT = { created: [], ended: [], copiedHolidayDates: [] };

        afterEach(() => {
            TestBed.inject(MatDialog).closeAll();
        });

        function click(el: HTMLElement, testId: string): void {
            (
                el.querySelector(`[data-testid="${testId}"]`) as HTMLElement
            ).click();
            fixture.detectChanges();
        }

        async function openCreate(): Promise<{
            form: AdminRegularTimetableRevisionFormComponent;
            dialog: HTMLElement;
        }> {
            const el = await setup('manager');
            click(el, 'revision-create');
            await fixture.whenStable();
            fixture.detectChanges();
            const ref = TestBed.inject(MatDialog).openDialogs[0];
            return {
                form: ref.componentInstance as AdminRegularTimetableRevisionFormComponent,
                dialog: document.querySelector(
                    'app-admin-regular-timetable-revision-form',
                ) as HTMLElement,
            };
        }

        async function submit(dialog: HTMLElement): Promise<void> {
            (
                dialog.querySelector(
                    '[data-testid="revision-submit"]',
                ) as HTMLElement
            ).click();
            await fixture.whenStable();
            fixture.detectChanges();
        }

        it('作成ダイアログは 2 つのチェックが入った状態で開き、startDate と 2 つの値を送る', async () => {
            const { form, dialog } = await openCreate();
            expect(form.copyOperations.value).toBe(true);
            expect(form.copyHolidays.value).toBe(true);
            calendarService.createRevision.mockReturnValue(of(RESULT));
            form.startDate.setValue(new Date(3000, 2, 13));
            fixture.detectChanges();
            await submit(dialog);
            expect(calendarService.createRevision).toHaveBeenCalledWith({
                startDate: '3000-03-13',
                copyOperations: true,
                copyHolidays: true,
            });
            expect(notification.open).toHaveBeenCalledWith(
                '改正を作成しました',
                'OK',
            );
            expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(0);
        });

        it('作成のあとに一覧を読み直し、CalendarListState.fetch を呼ぶ', async () => {
            const { form, dialog } = await openCreate();
            calendarService.createRevision.mockReturnValue(of(RESULT));
            calendarService.findManyRegular.mockClear();
            form.startDate.setValue(new Date(3000, 2, 13));
            fixture.detectChanges();
            await submit(dialog);
            expect(calendarService.findManyRegular).toHaveBeenCalledTimes(1);
            expect(calendarListState.fetch).toHaveBeenCalledTimes(1);
        });

        it('作成が 422 なら、API の文をダイアログの中に出して閉じない', async () => {
            const { form, dialog } = await openCreate();
            calendarService.createRevision.mockReturnValue(
                throwError(
                    () =>
                        new HttpErrorResponse({
                            status: 422,
                            error: { message: '始まりの日が近すぎます' },
                        }),
                ),
            );
            form.startDate.setValue(new Date(3000, 2, 13));
            fixture.detectChanges();
            await submit(dialog);
            const alert = dialog.querySelector('[role="alert"]');
            expect(alert).toHaveTextContent('始まりの日が近すぎます');
            expect(TestBed.inject(MatDialog).openDialogs).toHaveLength(1);
        });

        it('前のダイヤの終わりの日の文が、選んだ日の前日になる', async () => {
            const { form, dialog } = await openCreate();
            form.startDate.setValue(new Date(3000, 2, 13));
            fixture.detectChanges();
            expect(
                dialog.querySelector(
                    '[data-testid="revision-previous-notice"]',
                ),
            ).toHaveTextContent(
                '前のダイヤ（平日ダイヤ・土休日ダイヤ 2999/3/13〜）は、終わりの日が 3000/3/12 になります。',
            );
        });

        it('作成の最初の日は前のダイヤの始まりの翌日より前にならない', async () => {
            const { form } = await openCreate();
            const min = (form as unknown as { minDate: Date }).minDate;
            expect(min).toEqual(new Date(2999, 2, 14));
        });

        it('いちばん新しい改正に終わりの日があれば「改正を作る」を押せない', async () => {
            const el = await setup('manager', [
                row('W2', 'weekday', '2999-03-13', '2999-12-31'),
                row('H2', 'holiday', '2999-03-13', '2999-12-31'),
            ]);
            expect(
                el.querySelector('[data-testid="revision-create"]'),
            ).toBeDisabled();
        });

        it('日を変更すると moveRevision(元の日, 新しい日) を送る', async () => {
            const el = await setup('manager');
            calendarService.moveRevision.mockReturnValue(of(RESULT));
            click(el, 'revision-menu');
            click(document.body, 'revision-move');
            await fixture.whenStable();
            fixture.detectChanges();
            const ref = TestBed.inject(MatDialog).openDialogs[0];
            const form =
                ref.componentInstance as AdminRegularTimetableRevisionFormComponent;
            const dialog = document.querySelector(
                'app-admin-regular-timetable-revision-form',
            ) as HTMLElement;
            // 今と同じ日は押せない
            expect(
                dialog.querySelector('[data-testid="revision-submit"]'),
            ).toBeDisabled();
            const bounds = form as unknown as { minDate: Date; maxDate: Date };
            // 前のダイヤの始まりの翌日（2026/3/15）より、今日の翌日のほうが遅い
            const [y, m, d] = addDaysKey(railwayDateKey(), 1)
                .split('-')
                .map(Number);
            expect(bounds.minDate).toEqual(new Date(y, m - 1, d));
            expect(bounds.maxDate).toEqual(new Date(3000, 2, 14));
            form.startDate.setValue(new Date(2999, 2, 20));
            fixture.detectChanges();
            await submit(dialog);
            expect(calendarService.moveRevision).toHaveBeenCalledWith(
                '2999-03-13',
                '2999-03-20',
            );
            expect(notification.open).toHaveBeenCalledWith(
                '改正の日を変更しました',
                'OK',
            );
        });

        it('取り消しは確認のあとに cancelRevision を送る。列車のある改正では押せない', async () => {
            const empty = (
                id: string,
                pattern: DayPattern,
            ): RegularTimetableDto => ({
                ...row(id, pattern, '2999-03-13', null),
                tripCount: 0,
            });
            const cancellable = [
                empty('W2', 'weekday'),
                empty('H2', 'holiday'),
                ...ROWS.slice(2),
            ];
            let el = await setup('manager', cancellable);
            calendarService.cancelRevision.mockReturnValue(of(undefined));
            click(el, 'revision-menu');
            click(document.body, 'revision-cancel');
            await fixture.whenStable();
            expect(confirmService.open).toHaveBeenCalledTimes(1);
            expect(confirmService.open.mock.calls[0][0].data.html).toContain(
                '2999/3/13 改正を取り消します。平日ダイヤと土休日ダイヤ、その運用と祝日を削除し、前のダイヤの終わりの日を空にします。',
            );
            expect(calendarService.cancelRevision).toHaveBeenCalledWith(
                '2999-03-13',
            );
            expect(notification.open).toHaveBeenCalledWith(
                '改正を取り消しました',
                'OK',
            );

            TestBed.resetTestingModule();
            el = await setup('manager', [
                { ...row('W2', 'weekday', '2999-03-13', null), tripCount: 3 },
                row('H2', 'holiday', '2999-03-13', null),
            ]);
            click(el, 'revision-menu');
            expect(
                document.querySelector('[data-testid="revision-cancel"]'),
            ).toBeDisabled();
        });
    });
});
