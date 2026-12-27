import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog } from '@angular/material/dialog';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import {
    ActivatedRoute,
    convertToParamMap,
    provideRouter,
} from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, Observable, Subject, of, throwError } from 'rxjs';
import { FetchError } from 'src/app/core/classes/custom-error';
import { NotificationService } from 'src/app/core/services/notification.service';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import {
    DayPattern,
    RegularTimetableDto,
} from 'src/app/libs/calendar/usecase/dtos/regular-timetable.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { ConfirmDialogService } from 'src/app/shared/confirm-dialog/services/confirm-dialog.service';
import { AdminRegularTimetableDetailComponent } from './admin-regular-timetable-detail.component';
import { AdminRegularTimetableDetailService } from './services/admin-regular-timetable-detail.service';

const ID_NEW = '11111111-1111-4111-8111-111111111111';
const ID_OLD = '22222222-2222-4222-8222-222222222222';

function row(
    id: string,
    dayPattern: DayPattern,
    startDate: string,
    endDate: string | null,
): RegularTimetableDto {
    return {
        calendarId: id,
        serviceId: 'sv',
        calendarName: '平日ダイヤ',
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
        operationCount: 0,
        tripCount: 0,
        childCalendarIds: [],
    };
}

function ops(calendarId: string, numbers: string[]) {
    return numbers.map((operationNumber) => ({
        operationId: `${calendarId}-${operationNumber}`,
        calendarId,
        operationNumber,
        createdAt: '',
        updatedAt: '',
    }));
}

describe('AdminRegularTimetableDetailComponent', () => {
    const calendarService = {
        findManyRegular: jest.fn(),
        addOperations: jest.fn(),
        putOperations: jest.fn(),
    };
    const notification = { open: jest.fn() };
    const confirmService = { open: jest.fn() };
    const operationService = {
        findManyByCalendarId: jest.fn(),
        findManyByCalendarIdFresh: jest.fn(),
    };

    let fixture: ComponentFixture<AdminRegularTimetableDetailComponent>;

    async function setup(
        calendarId: string,
        rows: RegularTimetableDto[],
        current: string[] = ['01K', '91K'],
        previous: string[] = ['01K', '37G'],
        paramMap: Observable<unknown> = of(convertToParamMap({ calendarId })),
    ): Promise<HTMLElement> {
        jest.resetAllMocks();
        calendarService.findManyRegular.mockReturnValue(of(rows));
        confirmService.open.mockReturnValue({ afterClosed: () => of(true) });
        operationService.findManyByCalendarId.mockImplementation(
            ({ calendarId: id }: { calendarId: string }) =>
                of(id === ID_NEW ? ops(id, current) : ops(id, previous)),
        );
        operationService.findManyByCalendarIdFresh.mockImplementation(
            (id: string) =>
                of(id === ID_NEW ? ops(id, current) : ops(id, previous)),
        );
        await TestBed.configureTestingModule({
            imports: [
                AdminRegularTimetableDetailComponent,
                NoopAnimationsModule,
            ],
            providers: [
                provideRouter([]),
                AdminRegularTimetableDetailService,
                { provide: CalendarService, useValue: calendarService },
                { provide: OperationService, useValue: operationService },
                { provide: NotificationService, useValue: notification },
                { provide: ConfirmDialogService, useValue: confirmService },
                {
                    provide: ActivatedRoute,
                    useValue: { paramMap },
                },
            ],
        }).compileComponents();
        fixture = TestBed.createComponent(AdminRegularTimetableDetailComponent);
        fixture.detectChanges();
        await fixture.whenStable();
        fixture.detectChanges();
        return fixture.nativeElement as HTMLElement;
    }

    const ROWS = [
        row(ID_NEW, 'weekday', '2027-03-13', null),
        row(ID_OLD, 'weekday', '2026-03-14', '2027-03-12'),
    ];

    it('「このダイヤの列車」が管理の列車のページへ、このダイヤを指定して移る', async () => {
        const el = await setup(ID_NEW, ROWS);
        expect(el.querySelector('[data-testid="trips-link"]')).toHaveAttribute(
            'href',
            `/admin/trips;calendar_id=${ID_NEW}`,
        );
    });

    it('前のダイヤがあれば「前のダイヤとの照合」が照合のページを指す', async () => {
        const el = await setup(ID_NEW, ROWS);
        const link = el.querySelector('[data-testid="comparison-link"]');
        expect(link).toHaveAttribute(
            'href',
            `/admin/regular-timetable/${ID_NEW}/comparison`,
        );
        expect(link).toHaveTextContent('前のダイヤとの照合');
    });

    it('前のダイヤが無ければ「前のダイヤとの照合」を出さない', async () => {
        const el = await setup(ID_OLD, ROWS);
        expect(el.querySelector('[data-testid="comparison-link"]')).toBeNull();
    });

    it('見出しに改正の日とダイヤの名前を出す', async () => {
        const el = await setup(ID_NEW, ROWS);
        expect(el.querySelector('h2')).toHaveTextContent(
            '2027/3/13 改正 平日ダイヤ（2027/3/13〜）',
        );
        expect(
            el.querySelectorAll('[data-testid="operation-cell"]').length,
        ).toBe(2);
    });

    it('運用を群ごとに区切り、群の見出しに名前と本数を出す', async () => {
        const el = await setup(ID_NEW, ROWS, ['12', '11', '02K', '01K', '100']);
        const headings = Array.from(
            el.querySelectorAll('[data-testid="operation-group-heading"]'),
        );
        expect(
            headings.map(
                (h) =>
                    h
                        .querySelector('[data-testid="operation-group-name"]')
                        ?.textContent?.trim() +
                    '/' +
                    h
                        .querySelector('[data-testid="operation-group-count"]')
                        ?.textContent?.trim(),
            ),
        ).toEqual(['1群/2', 'K群（目黒線）/2', '休/1']);
        // 群の中は運用番号の順
        const groups = Array.from(
            el.querySelectorAll('[data-testid="operation-group"]'),
        );
        expect(
            groups.map((g) =>
                Array.from(
                    g.querySelectorAll('[data-testid="operation-cell"]'),
                ).map((c) => c.textContent?.trim()),
            ),
        ).toEqual([['11', '12'], ['01K', '02K'], ['休']]);
    });

    it('運用番号を app-operation-number-tag で出す', async () => {
        const el = await setup(ID_NEW, ROWS);
        const cells = el.querySelectorAll('[data-testid="operation-cell"]');
        expect(cells.length).toBe(2);
        cells.forEach((cell) =>
            expect(
                cell.querySelector('app-operation-number-tag'),
            ).not.toBeNull(),
        );
    });

    it('前のダイヤとの違いを出し、違いが無ければ「違いはありません」', async () => {
        let el = await setup(ID_NEW, ROWS);
        const diff = el.querySelector('[data-testid="operation-diff"]');
        expect(diff).toHaveTextContent('前のダイヤ（2026/3/14 改正）との違い');
        expect(diff).toHaveTextContent('追加 91K');
        expect(diff).toHaveTextContent('削除 37G');
        TestBed.resetTestingModule();
        el = await setup(ID_NEW, ROWS, ['01K'], ['01K']);
        expect(
            el.querySelector('[data-testid="operation-diff"]'),
        ).toHaveTextContent('違いはありません');
    });

    it('前のダイヤが無ければ違いの欄を出さない', async () => {
        const el = await setup(ID_OLD, ROWS);
        expect(el.querySelector('[data-testid="operation-diff"]')).toBeNull();
    });

    it('一覧に無い id と UUID でない id は見つからない表示', async () => {
        let el = await setup('33333333-3333-4333-8333-333333333333', ROWS);
        expect(el.querySelector('app-not-found-content')).not.toBeNull();
        TestBed.resetTestingModule();
        el = await setup('abc', ROWS);
        expect(el.querySelector('app-not-found-content')).not.toBeNull();
    });

    describe('まとめて追加・削除', () => {
        function fixtureEl(): HTMLElement {
            return document.body;
        }
        async function flush(): Promise<void> {
            await new Promise((r) => setTimeout(r));
        }
        function clickTestId(root: ParentNode, id: string): void {
            (
                root.querySelector(`[data-testid="${id}"]`) as HTMLElement
            ).click();
        }
        async function openAndType(el: HTMLElement, text: string) {
            clickTestId(el, 'operations-add-open');
            await flush();
            const input = fixtureEl().querySelector(
                '[data-testid="operation-numbers-input"]',
            ) as HTMLTextAreaElement;
            input.value = text;
            input.dispatchEvent(new Event('input'));
            await flush();
            return input;
        }

        afterEach(() => TestBed.inject(MatDialog).closeAll());

        it('まとめて追加は toAdd だけを送り、成功したら件数を通知して一覧を読み直す', async () => {
            const el = await setup(ID_NEW, ROWS, ['01K']);
            calendarService.addOperations.mockReturnValue(of([]));
            await openAndType(el, '９１Ｋ、92K 01K');
            const preview = fixtureEl().querySelector(
                '[data-testid="operation-numbers-preview"]',
            );
            expect(preview).toHaveTextContent('追加する運用 2 件: 91K・92K');
            expect(preview).toHaveTextContent(
                '既にある運用 1 件（追加しません）: 01K',
            );
            const calls =
                operationService.findManyByCalendarId.mock.calls.length;
            clickTestId(fixtureEl(), 'operations-add-submit');
            await flush();
            expect(calendarService.addOperations).toHaveBeenCalledWith(ID_NEW, [
                '91K',
                '92K',
            ]);
            expect(notification.open).toHaveBeenCalledWith(
                '運用を 2 件追加しました',
                'OK',
            );
            expect(
                operationService.findManyByCalendarId.mock.calls.length,
            ).toBeGreaterThan(calls);
        });

        it('追加の欄に、読点でも区切れると書く', async () => {
            const el = await setup(ID_NEW, ROWS, ['01K']);
            await openAndType(el, '');
            expect(fixtureEl().querySelector('mat-hint')).toHaveTextContent(
                '改行・空白・カンマ・読点で区切って貼り付けられます',
            );
        });

        it('追加が 422 なら通知に API の文を出し、ダイアログを閉じない', async () => {
            const el = await setup(ID_NEW, ROWS, ['01K']);
            calendarService.addOperations.mockReturnValue(
                throwError(
                    () =>
                        new FetchError(422, 'x', {}, null, {
                            message: '追加できません',
                            statusCode: 422,
                        }),
                ),
            );
            await openAndType(el, '91K');
            clickTestId(fixtureEl(), 'operations-add-submit');
            await flush();
            expect(notification.open).toHaveBeenCalledWith(
                '追加できません',
                'OK',
            );
            expect(
                fixtureEl().querySelector(
                    '[data-testid="operation-numbers-input"]',
                ),
            ).not.toBeNull();
        });

        function check(el: HTMLElement, index: number): void {
            (
                el.querySelectorAll(
                    '[data-testid="operation-cell"] input[type="checkbox"]',
                )[index] as HTMLInputElement
            ).click();
        }

        it('選択した運用を確認のあとにまとめて消す', async () => {
            const el = await setup(ID_NEW, ROWS, ['01K', '02K', '91K']);
            calendarService.putOperations.mockReturnValue(of(undefined));
            check(el, 0);
            check(el, 2);
            await flush();
            clickTestId(el, 'operations-remove');
            await flush();
            expect(confirmService.open.mock.calls[0][0].data.html).toContain(
                '選択した 2 件の運用を削除します。',
            );
            expect(calendarService.putOperations).toHaveBeenCalledWith(
                ID_NEW,
                ['02K'],
                expect.any(Array),
            );
            expect(notification.open).toHaveBeenCalledWith(
                '運用を 2 件削除しました',
                'OK',
            );
        });

        it('削除が 422 なら API の文を通知し、選択を残す', async () => {
            const el = await setup(ID_NEW, ROWS);
            calendarService.putOperations.mockReturnValue(
                throwError(
                    () =>
                        new FetchError(422, 'x', {}, null, {
                            message: '列車のある運用は消せません',
                            statusCode: 422,
                        }),
                ),
            );
            check(el, 0);
            await flush();
            clickTestId(el, 'operations-remove');
            await flush();
            expect(notification.open).toHaveBeenCalledWith(
                '列車のある運用は消せません',
                'OK',
            );
            expect(
                el.querySelector('[data-testid="selected-count"]'),
            ).toHaveTextContent('選択中 1 件');
        });

        it('削除は直前に運用を読み直し、読み直した一覧から選んだ分を除いて送る', async () => {
            const el = await setup(ID_NEW, ROWS, ['01K', '02K', '91K']);
            calendarService.putOperations.mockReturnValue(of(undefined));
            // ほかの端末で 92K が足されている
            operationService.findManyByCalendarIdFresh.mockReturnValue(
                of(ops(ID_NEW, ['01K', '02K', '91K', '92K'])),
            );
            check(el, 0);
            check(el, 2);
            await flush();
            clickTestId(el, 'operations-remove');
            await flush();
            expect(
                operationService.findManyByCalendarIdFresh,
            ).toHaveBeenCalledWith(ID_NEW);
            expect(calendarService.putOperations).toHaveBeenCalledWith(
                ID_NEW,
                ['02K', '92K'],
                ['01K', '02K', '91K', '92K'],
            );
        });

        it('削除が 409 なら 1 回だけ読み直し、読み直した一覧から選んだ分を除いて送り直す', async () => {
            const el = await setup(ID_NEW, ROWS, ['01K', '02K', '91K']);
            calendarService.putOperations
                .mockReturnValueOnce(
                    throwError(
                        () =>
                            new HttpErrorResponse({
                                status: 409,
                                error: {
                                    message: '変えられています',
                                    statusCode: 409,
                                },
                            }),
                    ),
                )
                .mockReturnValueOnce(of(undefined));
            operationService.findManyByCalendarIdFresh
                .mockReturnValueOnce(of(ops(ID_NEW, ['01K', '02K', '91K'])))
                .mockReturnValueOnce(
                    of(ops(ID_NEW, ['01K', '02K', '91K', '93K'])),
                );
            check(el, 0);
            await flush();
            clickTestId(el, 'operations-remove');
            await flush();
            expect(calendarService.putOperations).toHaveBeenCalledTimes(2);
            expect(calendarService.putOperations).toHaveBeenLastCalledWith(
                ID_NEW,
                ['02K', '91K', '93K'],
                ['01K', '02K', '91K', '93K'],
            );
            expect(notification.open).toHaveBeenCalledWith(
                '運用を 1 件削除しました',
                'OK',
            );
        });

        it('削除の 409 が続けば送り直しは 1 回までで、API の文を通知する', async () => {
            const el = await setup(ID_NEW, ROWS);
            // 送り直しの判定（サービス）は HttpErrorResponse を見たままなので、1 回目はそれで流す。
            // 通知の文を作る adminErrorMessage は FetchError を見るので、2 回目は FetchError で流す
            calendarService.putOperations
                .mockReturnValueOnce(
                    throwError(
                        () =>
                            new HttpErrorResponse({
                                status: 409,
                                error: { statusCode: 409 },
                            }),
                    ),
                )
                .mockReturnValue(
                    throwError(
                        () =>
                            new FetchError(409, 'x', {}, null, {
                                message: '変えられています',
                                statusCode: 409,
                            }),
                    ),
                );
            check(el, 0);
            await flush();
            clickTestId(el, 'operations-remove');
            await flush();
            expect(calendarService.putOperations).toHaveBeenCalledTimes(2);
            expect(notification.open).toHaveBeenCalledWith(
                '変えられています',
                'OK',
            );
        });

        it('削除の前の読み直しに失敗したら PUT せず、失敗を通知する', async () => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const el = await setup(ID_NEW, ROWS);
            operationService.findManyByCalendarIdFresh.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 500 })),
            );
            check(el, 0);
            await flush();
            clickTestId(el, 'operations-remove');
            await flush();
            expect(calendarService.putOperations).not.toHaveBeenCalled();
            expect(notification.open).toHaveBeenCalledWith(
                '削除できませんでした',
                'OK',
            );
        });

        it('追加は成功して読み直しだけ失敗したら、選択を空にし、読み直すまで書き込めない', async () => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const el = await setup(ID_NEW, ROWS, ['01K']);
            calendarService.addOperations.mockReturnValue(of([]));
            check(el, 0);
            await flush();
            operationService.findManyByCalendarId.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 500 })),
            );
            await openAndType(el, '91K');
            clickTestId(fixtureEl(), 'operations-add-submit');
            await flush();
            fixture.detectChanges();
            expect(notification.open).toHaveBeenCalledWith(
                '一覧を更新できませんでした。再読み込みしてください',
                'OK',
            );
            expect(
                el.querySelector('[data-testid="operations-remove"]'),
            ).toBeNull();
            expect(
                el.querySelector('[data-testid="operations-add-open"]'),
            ).toBeNull();
            expect(el.querySelector('app-empty-state')).not.toBeNull();
        });

        it('すべて選択で全部の運用を選び、もう一度で外す', async () => {
            const el = await setup(ID_NEW, ROWS);
            const all = el.querySelector(
                '[data-testid="select-all"] input',
            ) as HTMLInputElement;
            all.click();
            await flush();
            expect(
                el.querySelector('[data-testid="selected-count"]'),
            ).toHaveTextContent('選択中 2 件');
            all.click();
            await flush();
            expect(
                el.querySelector('[data-testid="selected-count"]'),
            ).toHaveTextContent('選択中 0 件');
        });
    });

    describe('定期ダイヤを移ったとき', () => {
        it('移った先の取得に失敗したら、前のダイヤの運用を出さない', async () => {
            jest.spyOn(console, 'error').mockImplementation(() => undefined);
            const params = new BehaviorSubject(
                convertToParamMap({ calendarId: ID_NEW }),
            );
            const el = await setup(ID_NEW, ROWS, ['01K'], ['37G'], params);
            expect(
                el.querySelectorAll('[data-testid="operation-cell"]').length,
            ).toBe(1);
            calendarService.findManyRegular.mockReturnValue(
                throwError(() => new HttpErrorResponse({ status: 500 })),
            );
            params.next(convertToParamMap({ calendarId: ID_OLD }));
            await fixture.whenStable();
            fixture.detectChanges();
            expect(el.querySelector('[data-testid="detail-card"]')).toBeNull();
            expect(el.querySelector('app-empty-state')).not.toBeNull();
        });

        it('移った先を取っている間は、前のダイヤを出さず書き込めない', async () => {
            const params = new BehaviorSubject(
                convertToParamMap({ calendarId: ID_NEW }),
            );
            const el = await setup(ID_NEW, ROWS, ['01K'], ['37G'], params);
            const pending = new Subject<RegularTimetableDto[]>();
            calendarService.findManyRegular.mockReturnValue(pending);
            params.next(convertToParamMap({ calendarId: ID_OLD }));
            fixture.detectChanges();
            expect(el.querySelector('[data-testid="detail-card"]')).toBeNull();
            expect(
                el.querySelector('[data-testid="operations-add-open"]'),
            ).toBeNull();
        });

        it('同じダイヤを読み直している間は、書き込みのボタンを止める', async () => {
            const params = new BehaviorSubject(
                convertToParamMap({ calendarId: ID_NEW }),
            );
            const el = await setup(ID_NEW, ROWS, ['01K'], ['37G'], params);
            const pending = new Subject<RegularTimetableDto[]>();
            calendarService.findManyRegular.mockReturnValue(pending);
            params.next(convertToParamMap({ calendarId: ID_NEW }));
            fixture.detectChanges();
            const add = el.querySelector(
                '[data-testid="operations-add-open"]',
            ) as HTMLButtonElement;
            expect(add.disabled).toBe(true);
        });
    });
});
