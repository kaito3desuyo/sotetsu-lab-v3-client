import '@testing-library/jest-dom';
import { OverlayContainer } from '@angular/cdk/overlay';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { signal } from '@angular/core';
import { of } from 'rxjs';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { NextSegmentCandidateDto } from 'src/app/libs/operation/usecase/dtos/next-segment-candidate.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import {
    IAdminTimetableEditFormOriginalSegment,
    IAdminTimetableEditFormTrip,
} from '../../interfaces/admin-timetable-edit-form.interface';
import { AdminTimetableEditFormNextSegmentComponent } from './admin-timetable-edit-form-next-segment.component';

const candidate = (
    id: string,
    operationNumber: string,
    startSeconds: number,
    isTaken = false,
    isFixedByTripBlock = false,
): NextSegmentCandidateDto => ({
    tripOperationListId: id,
    tripId: `trip-${id}`,
    operationId: `op-${operationNumber}`,
    operationNumber,
    startStationId: 'ebina',
    startSeconds,
    isTaken,
    isFixedByTripBlock,
});

describe('AdminTimetableEditFormNextSegmentComponent', () => {
    const findManyNextSegmentCandidates = jest.fn();
    let fixture: ComponentFixture<AdminTimetableEditFormNextSegmentComponent>;

    function makeTripForm(
        next: string | null,
        segments: IAdminTimetableEditFormOriginalSegment[] = [
            { id: 'a', operationId: 'op-1', nextTripOperationListId: next },
        ],
    ): IAdminTimetableEditFormTrip {
        return new FormBuilder().group({
            calendarId: ['cal-1'],
            tripOperationLists: [segments],
            nextByOperationId: [{ 'op-1': next, 'op-2': 'keep' }],
        }) as unknown as IAdminTimetableEditFormTrip;
    }

    async function render(
        candidates: NextSegmentCandidateDto[],
        next: string | null = null,
        arrivalTime: string | null = '08:00',
        calendarId = 'cal-1',
        segments?: IAdminTimetableEditFormOriginalSegment[],
    ): Promise<string[]> {
        findManyNextSegmentCandidates.mockReturnValue(of(candidates));
        fixture = TestBed.createComponent(
            AdminTimetableEditFormNextSegmentComponent,
        );
        fixture.componentRef.setInput('tripForm', makeTripForm(next, segments));
        fixture.componentRef.setInput('operationId', 'op-1');
        fixture.componentRef.setInput('operationNumber', '54');
        fixture.componentRef.setInput('calendarId', calendarId);
        fixture.componentRef.setInput('stationId', 'ebina');
        fixture.componentRef.setInput('arrivalTime', arrivalTime);
        fixture.detectChanges();
        await fixture.whenStable();

        (
            fixture.nativeElement.querySelector(
                '.mat-mdc-select-trigger',
            ) as HTMLElement
        ).click();
        fixture.detectChanges();
        await fixture.whenStable();

        return Array.from(
            TestBed.inject(OverlayContainer)
                .getContainerElement()
                .querySelectorAll('mat-option'),
        ).map((el) => el.textContent.replace(/[ \t\n]+/g, ' ').trim());
    }

    beforeEach(() => {
        findManyNextSegmentCandidates.mockReset();
        TestBed.configureTestingModule({
            imports: [AdminTimetableEditFormNextSegmentComponent],
            providers: [
                {
                    provide: OperationService,
                    useValue: { findManyNextSegmentCandidates },
                },
                {
                    provide: SpecialCalendarListState,
                    useValue: {
                        specials: signal([{ calendarId: 'sp-1' }]),
                        ensureLoaded: jest.fn(),
                    },
                },
            ],
        });
    });

    it('候補を時刻順に出し、ほかの区間の次になっているものは添え書きして選べなくする', async () => {
        const options = await render([
            candidate('b', '12K', 30600),
            candidate('c', '38G', 31200, true),
        ]);

        expect(options).toEqual([
            'なし',
            '12K　08:30',
            '38G　08:40（ほかの区間の次）',
        ]);
        const disabled = TestBed.inject(OverlayContainer)
            .getContainerElement()
            .querySelectorAll('mat-option.mdc-list-item--disabled');
        expect(disabled).toHaveLength(1);
    });

    it('終着駅と到着時刻を afterSeconds に換算して引く（4 時前は 2 日目）', async () => {
        await render([], null, '00:10');

        expect(findManyNextSegmentCandidates).toHaveBeenCalledWith({
            calendarId: 'cal-1',
            stationId: 'ebina',
            afterSeconds: 86400 + 600,
        });
    });

    it('候補は、入力のダイヤの運用から探す', async () => {
        await render([], null, '08:00', 'cal-sp');

        expect(findManyNextSegmentCandidates).toHaveBeenCalledWith({
            calendarId: 'cal-sp',
            stationId: 'ebina',
            afterSeconds: 8 * 3600,
        });
    });

    it('扱えない区間が先頭にあっても、今の値は扱える区間から読む', async () => {
        const options = await render(
            [candidate('b', '12K', 30600, true)],
            'b',
            '08:00',
            'cal-1',
            [
                {
                    id: 'copy',
                    operationId: 'op-sp',
                    nextTripOperationListId: 'zzz',
                    editable: false,
                },
                { id: 'a', operationId: 'op-1', nextTripOperationListId: 'b' },
            ],
        );

        expect(options).toEqual(['なし', '12K　08:30']);
    });

    it('到着時刻がまだ無いときは引かない', async () => {
        await render([], null, null);

        expect(findManyNextSegmentCandidates).not.toHaveBeenCalled();
    });

    it('今の値が候補に無いときは「現在の設定」を先頭に残す', async () => {
        const options = await render([candidate('b', '12K', 30600)], 'gone');

        expect(options).toEqual(['なし', '現在の設定', '12K　08:30']);
    });

    it('決まり 1 の行き元がある候補は別の文言で選べない', async () => {
        const options = await render(
            [candidate('b', '12K', 30600, true, true)],
            null,
        );

        expect(options).toEqual(['なし', '12K　08:30（列車の途中でつながる）']);
    });

    it('今の値と同じ候補は isTaken でも選べる', async () => {
        const options = await render([candidate('b', '12K', 30600, true)], 'b');

        expect(options).toEqual(['なし', '12K　08:30']);
    });
});

describe('AdminTimetableEditFormNextSegmentComponent の選択', () => {
    it('選んだ値はこの運番のぶんだけ nextByOperationId に入れ、ほかの運番は変えない', async () => {
        const findMany = jest.fn(() => of([candidate('b', '12K', 30600)]));
        TestBed.configureTestingModule({
            imports: [AdminTimetableEditFormNextSegmentComponent],
            providers: [
                {
                    provide: OperationService,
                    useValue: { findManyNextSegmentCandidates: findMany },
                },
                {
                    provide: SpecialCalendarListState,
                    useValue: {
                        specials: signal([]),
                        ensureLoaded: jest.fn(),
                    },
                },
            ],
        });
        const fixture = TestBed.createComponent(
            AdminTimetableEditFormNextSegmentComponent,
        );
        const tripForm = new FormBuilder().group({
            calendarId: ['cal-1'],
            tripOperationLists: [[]],
            nextByOperationId: [{ 'op-1': null, 'op-2': 'keep' }],
        }) as unknown as IAdminTimetableEditFormTrip;
        fixture.componentRef.setInput('tripForm', tripForm);
        fixture.componentRef.setInput('operationId', 'op-1');
        fixture.componentRef.setInput('calendarId', 'cal-1');
        fixture.componentRef.setInput('stationId', 'ebina');
        fixture.componentRef.setInput('arrivalTime', '08:00');
        fixture.detectChanges();
        await fixture.whenStable();

        fixture.componentInstance.onSelect('b');

        expect(tripForm.controls.nextByOperationId.value).toEqual({
            'op-1': 'b',
            'op-2': 'keep',
        });
        expect(tripForm.controls.nextByOperationId.dirty).toBe(true);
    });
});

describe('AdminTimetableEditFormNextSegmentComponent の候補の日（asSpecial）', () => {
    const findMany = jest.fn();

    async function callWith(
        operationCalendarId: string,
        tripCalendarId: string,
    ): Promise<unknown> {
        findMany.mockReset();
        findMany.mockReturnValue(of([]));
        TestBed.configureTestingModule({
            imports: [AdminTimetableEditFormNextSegmentComponent],
            providers: [
                {
                    provide: OperationService,
                    useValue: { findManyNextSegmentCandidates: findMany },
                },
                {
                    provide: SpecialCalendarListState,
                    useValue: {
                        specials: signal([
                            { calendarId: 'sp-1' },
                            { calendarId: 'sp-2' },
                        ]),
                        ensureLoaded: jest.fn(),
                    },
                },
            ],
        });
        const fixture = TestBed.createComponent(
            AdminTimetableEditFormNextSegmentComponent,
        );
        const tripForm = new FormBuilder().group({
            calendarId: [tripCalendarId],
            tripOperationLists: [[]],
            nextByOperationId: [{}],
        }) as unknown as IAdminTimetableEditFormTrip;
        fixture.componentRef.setInput('tripForm', tripForm);
        fixture.componentRef.setInput('operationId', 'op-1');
        fixture.componentRef.setInput('calendarId', operationCalendarId);
        fixture.componentRef.setInput('stationId', 'ebina');
        fixture.componentRef.setInput('arrivalTime', '08:00');
        fixture.detectChanges();
        await fixture.whenStable();
        return findMany.mock.calls[0][0];
    }

    it('運用のダイヤが臨時なら、そのダイヤを asSpecial にする', async () => {
        expect(await callWith('sp-1', 'sp-2')).toEqual({
            calendarId: 'sp-1',
            stationId: 'ebina',
            afterSeconds: 28800,
            asSpecial: 'sp-1',
        });
    });

    it('運用のダイヤが定期で列車のダイヤが臨時なら、列車のダイヤを asSpecial にする', async () => {
        expect(await callWith('cal-1', 'sp-2')).toEqual({
            calendarId: 'cal-1',
            stationId: 'ebina',
            afterSeconds: 28800,
            asSpecial: 'sp-2',
        });
    });

    it('どちらも定期なら asSpecial を渡さない', async () => {
        const args = (await callWith('cal-1', 'cal-1')) as Record<
            string,
            unknown
        >;
        expect(args).toEqual({
            calendarId: 'cal-1',
            stationId: 'ebina',
            afterSeconds: 28800,
        });
        expect('asSpecial' in args).toBe(false);
    });
});
