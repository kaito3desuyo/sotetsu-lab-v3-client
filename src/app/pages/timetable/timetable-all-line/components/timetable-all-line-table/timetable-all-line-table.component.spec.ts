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
    it('見出しの 4 段目は「運転日」。印のある列車の枠だけボタンにし、印の記号を出す', () => {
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
        fixture.detectChanges();

        const root = fixture.nativeElement as HTMLElement;
        const cells = root.querySelectorAll('thead tr:nth-child(4) th');
        expect(cells[0]).toHaveTextContent('運転日');
        expect(cells[1].querySelector('button')).toBeNull();
        const special = cells[2].querySelector('button');
        expect(special).toHaveAttribute('aria-label', '102の運転日を見る');
        expect(special).toHaveTextContent('◆');
        const cancellable = cells[3].querySelector('button');
        expect(cancellable).toHaveAttribute('aria-label', '103の運休日を見る');
        expect(cancellable).toHaveTextContent('◇');
        // 列車番号の枠に印を重ねず、表の下の注記も出さない
        expect(
            root.querySelector('thead tr:first-child app-special-trip-mark'),
        ).toBeNull();
        expect(root.querySelector('app-special-trip-note')).toBeNull();
    });

    it('印のある枠を押すと、列車と印を specialMarkSelect で知らせる', () => {
        fixture.componentRef.setInput('trips', [
            { ...trip, tripId: 't2', tripNumber: '102' },
        ]);
        fixture.componentRef.setInput(
            'specialMarks',
            new Map([['t2', 'special' as const]]),
        );
        const emitted: unknown[] = [];
        fixture.componentInstance.specialMarkSelect.subscribe((e) =>
            emitted.push(e),
        );
        fixture.detectChanges();

        (fixture.nativeElement as HTMLElement)
            .querySelector<HTMLButtonElement>('thead button')!
            .click();
        expect(emitted).toEqual([
            { tripId: 't2', tripNumber: '102', mark: 'special' },
        ]);
    });

    it('始発駅の行は 96px、始発時刻の行は 96px に始発駅の行の高さを足した位置に貼り付く', () => {
        fixture.detectChanges();

        const root = fixture.nativeElement as HTMLElement;
        expect(
            root.querySelector('tbody tr:first-child td')?.className,
        ).toContain('tw-top-[96px]');
        expect(
            root.querySelector<HTMLElement>('tbody tr:nth-child(2) td')?.style
                .top,
        ).toMatch(/^(9[6-9]|[1-9]\d\d)(\.\d+)?px$/);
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

    it('臨時ダイヤ S を選んでいるときは、どのダイヤの列車でも運用番号のリンクを親の定期と S の組にする', () => {
        const withList = (tripId: string, calendarId: string) =>
            ({
                ...trip,
                tripId,
                calendarId,
                tripOperationLists: [
                    {
                        operationId: 'op-regular',
                        operation: { operationNumber: '95G' },
                    },
                ],
            }) as unknown as TripDetailsDto;
        fixture.componentRef.setInput('trips', [
            withList('regular', 'c1'),
            withList('special', 'sp-1'),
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
                        [{ operationId: 'op-regular', operationNumber: '95G' }],
                    ],
                ]),
            ),
        );
        fixture.componentRef.setInput('specialId', 'sp-1');
        fixture.detectChanges();

        const links = Array.from(
            (fixture.nativeElement as HTMLElement).querySelectorAll(
                'app-operation-number-tag a',
            ),
        ) as HTMLAnchorElement[];
        expect(links).toHaveLength(2);
        for (const link of links) {
            expect(link).toHaveAttribute(
                'href',
                '/timetable/operation;operation_number=95G;calendar_id=c1;special_id=sp-1',
            );
        }
    });
});
