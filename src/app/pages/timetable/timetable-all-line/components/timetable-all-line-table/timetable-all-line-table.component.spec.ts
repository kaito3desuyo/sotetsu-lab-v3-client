import { NO_ERRORS_SCHEMA } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { TripDetailsDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';

import { buildCalendarOperationScope } from 'src/app/shared/pick-trip-operation-list.util';
import { TimetableAllLineTableComponent } from './timetable-all-line-table.component';

describe('TimetableAllLineTableComponent', () => {
    let component: TimetableAllLineTableComponent;
    let fixture: ComponentFixture<TimetableAllLineTableComponent>;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineTableComponent],
            providers: [provideRouter([])],
        })
            .overrideComponent(TimetableAllLineTableComponent, {
                set: { imports: [], schemas: [NO_ERRORS_SCHEMA] },
            })
            .compileComponents();

        fixture = TestBed.createComponent(TimetableAllLineTableComponent);
        component = fixture.componentInstance;
        fixture.componentRef.setInput('tripDirection', 1);
        fixture.componentRef.setInput('stations', []);
        fixture.componentRef.setInput('trips', []);
        fixture.componentRef.setInput('pageSettings', {
            pageIndex: 0,
            pageSize: 10,
            length: 0,
        });
        fixture.componentRef.setInput('viewModes', new Map());
        fixture.componentRef.setInput('bordersAfter', new Map());
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });
});

describe('TimetableAllLineTableComponent の編集操作', () => {
    let fixture: ComponentFixture<TimetableAllLineTableComponent>;

    const trip = {
        tripId: 't1',
        tripNumber: '101',
        tripBlockId: 'b1',
        calendarId: 'c1',
        tripOperationLists: [],
        tripClass: {
            tripClassId: 'k1',
            tripClassName: '各停',
            tripClassColor: '#000000',
        },
        times: [],
    } as unknown as TripDetailsDto;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TimetableAllLineTableComponent],
            providers: [provideRouter([]), provideNoopAnimations()],
        }).compileComponents();

        fixture = TestBed.createComponent(TimetableAllLineTableComponent);
        fixture.componentRef.setInput('calendar', {
            calendarId: 'c1',
            startDate: '2026-03-14',
        });
        fixture.componentRef.setInput('tripDirection', 1);
        fixture.componentRef.setInput('stations', []);
        fixture.componentRef.setInput('trips', [trip]);
        fixture.componentRef.setInput('pageSettings', {
            pageIndex: 0,
            pageSize: 10,
            length: 1,
        });
        fixture.componentRef.setInput('viewModes', new Map());
        fixture.componentRef.setInput('bordersAfter', new Map());
    });

    const labels = (): string[] =>
        Array.from(
            (fixture.nativeElement as HTMLElement).querySelectorAll(
                'button[aria-label]',
            ),
        ).map((b) => b.getAttribute('aria-label') ?? '');

    it('編集できない人には、編集・コピー・削除・グループの操作を出さない', () => {
        fixture.componentRef.setInput('canEdit', false);
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('tfoot')).toBeNull();
        expect(labels().filter((l) => l.startsWith('列車 '))).toEqual([]);
    });

    it('編集できる人には、編集・コピー・削除・グループの操作を出す', () => {
        fixture.componentRef.setInput('canEdit', true);
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('tfoot')).not.toBeNull();
        expect(labels()).toEqual(
            expect.arrayContaining([
                '列車 101 を編集する',
                '列車 101 をコピーして新規作成',
                '列車 101 を削除する',
                '列車 101 を基準にグルーピングする',
            ]),
        );
    });

    it('施行済みのダイヤでも、編集できる人は列車を削除できる', () => {
        // calendar の startDate は 2026-03-14（施行済み）
        fixture.componentRef.setInput('canEdit', true);
        fixture.detectChanges();

        const button = (fixture.nativeElement as HTMLElement).querySelector(
            'button[aria-label="列車 101 を削除する"]',
        ) as HTMLButtonElement;
        expect(button).not.toBeNull();
        expect(button.disabled).toBe(false);
    });

    it('既定では編集操作を出さない', () => {
        fixture.detectChanges();

        expect(fixture.nativeElement.querySelector('tfoot')).toBeNull();
    });
    // 見出しの段は 24px ちょうど（下の罫線 1px を含む）で sticky の位置を決めている。
    // 14px の字のチップは 24px あり段を押し広げるので、ここだけ字を 13px にする（docs/design.md）
    it('見出しの運用番号のチップは字を 13px にして段に収める', () => {
        fixture.componentRef.setInput('trips', [
            {
                ...trip,
                tripOperationLists: [
                    {
                        operationId: 'op-1',
                        operation: { operationNumber: '54' },
                    },
                ],
            },
        ]);
        fixture.detectChanges();

        const tag = (fixture.nativeElement as HTMLElement).querySelector(
            'thead app-operation-number-tag',
        );
        expect(tag).toHaveClass('!tw-text-[13px]');
    });
    it('臨時の列車は番号の隣に ◆、運休する列車は ◇ を出し、定期の列車には出さない。注記は表の下に出す', () => {
        fixture.componentRef.setInput('trips', [
            trip,
            { ...trip, tripId: 't2', tripNumber: '102' },
            { ...trip, tripId: 't3', tripNumber: '103' },
        ]);
        fixture.componentRef.setInput(
            'specialMarks',
            new Map([
                ['t2', 'special' as const],
                ['t3', 'cancellable' as const],
            ]),
        );
        fixture.componentRef.setInput('specialNotes', [
            { key: 'sp', mark: 'special', text: '花博臨: 3/19〜9/26 運転' },
            { key: 'cancel', mark: 'cancellable', text: '3/19〜9/26 は運休' },
        ]);
        fixture.detectChanges();

        const root = fixture.nativeElement as HTMLElement;
        const headCells = root.querySelectorAll('thead tr:first-child th');
        // 先頭は「列車番号」の見出し。続く 2 列が t1・t2
        expect(headCells[1].querySelector('app-special-trip-mark')).toBeNull();
        expect(headCells[2]).toHaveTextContent('102');
        expect(
            headCells[2].querySelector('app-special-trip-mark'),
        ).toHaveTextContent('◆');
        expect(
            headCells[3].querySelector('app-special-trip-mark'),
        ).toHaveTextContent('◇');
        const note = root.querySelector('app-special-trip-note');
        expect(note?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
            '◆ 花博臨: 3/19〜9/26 運転 ◇ 3/19〜9/26 は運休',
        );
    });

    it('注記が無ければ何も出さない', () => {
        fixture.detectChanges();

        expect(
            (fixture.nativeElement as HTMLElement).querySelector(
                'app-special-trip-note li',
            ),
        ).toBeNull();
    });
    it('運用の割り当て中は、臨時の運用の行がある列車にその行の番号を出し、無い列車は今までどおり', () => {
        const withLists = (
            tripId: string,
            lists: [string, string][],
        ): TripDetailsDto =>
            ({
                ...trip,
                tripId,
                calendarId: 'c1',
                tripOperationLists: lists.map(
                    ([operationId, operationNumber]) => ({
                        operationId,
                        operation: { operationNumber },
                    }),
                ),
            }) as unknown as TripDetailsDto;
        fixture.componentRef.setInput('trips', [
            withLists('has-special', [
                ['op-regular', '95G'],
                ['op-special', '91K'],
            ]),
            withLists('no-special', [['op-regular2', '96G']]),
        ]);
        fixture.componentRef.setInput(
            'operationScope',
            buildCalendarOperationScope(
                'c1',
                new Map([
                    [
                        'c1',
                        [
                            {
                                operationId: 'op-regular',
                                operationNumber: '95G',
                            },
                            {
                                operationId: 'op-regular2',
                                operationNumber: '96G',
                            },
                        ],
                    ],
                    [
                        'sp-1',
                        [{ operationId: 'op-special', operationNumber: '91K' }],
                    ],
                ]),
            ),
        );
        const tags = (): (string | undefined)[] =>
            Array.from(
                (fixture.nativeElement as HTMLElement).querySelectorAll(
                    'app-operation-number-tag',
                ),
            ).map((el) => el.textContent?.trim());

        fixture.detectChanges();
        expect(tags()).toEqual(['95G', '96G']);

        fixture.componentRef.setInput('assigningCalendarId', 'sp-1');
        fixture.detectChanges();
        expect(tags()).toEqual(['91K', '96G']);
    });

    it('運用番号は、列車のダイヤに合う運用の行から出し、「undefined」と出さない', () => {
        const withLists = (
            tripId: string,
            calendarId: string,
            lists: [string, string][],
        ) =>
            ({
                ...trip,
                tripId,
                calendarId,
                tripOperationLists: lists.map(
                    ([operationId, operationNumber]) => ({
                        operationId,
                        operation: { operationNumber },
                    }),
                ),
            }) as unknown as TripDetailsDto;
        fixture.componentRef.setInput('trips', [
            // 臨時の写しが先頭にある定期の列車
            withLists('regular', 'c1', [
                ['op-copy', '91K'],
                ['op-regular', '95G'],
            ]),
            // 臨時ダイヤの列車
            withLists('special', 'sp-1', [
                ['op-regular', '95G'],
                ['op-special', '91K'],
            ]),
            // 範囲に無い運用
            withLists('unknown', 'c1', []),
        ]);
        fixture.componentRef.setInput(
            'operationScope',
            buildCalendarOperationScope(
                'c1',
                new Map([
                    [
                        'c1',
                        [{ operationId: 'op-regular', operationNumber: '95G' }],
                    ],
                    [
                        'sp-1',
                        [{ operationId: 'op-special', operationNumber: '91K' }],
                    ],
                ]),
            ),
        );
        fixture.detectChanges();

        const tags = Array.from(
            (fixture.nativeElement as HTMLElement).querySelectorAll(
                'app-operation-number-tag',
            ),
        ).map((el) => el.textContent?.trim());
        expect(tags).toEqual(['95G', '91K']);
        // 臨時の列車の運用番号は、臨時のダイヤの運用表へ結ぶ
        const links = Array.from(
            (fixture.nativeElement as HTMLElement).querySelectorAll(
                'app-operation-number-tag a',
            ),
        ) as HTMLAnchorElement[];
        expect(links[0].href).toContain('c1');
        expect(links[1].href).toContain('sp-1');
        expect(fixture.nativeElement as HTMLElement).not.toHaveTextContent(
            'undefined',
        );
    });
});
