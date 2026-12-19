import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { CalendarQuery } from '../infrastructure/queries/calendar.query';
import { CalendarService } from './calendar.service';

describe('CalendarService の臨時ダイヤの書き込み', () => {
    const query = {
        createSpecial: jest.fn(() => of({})),
        updateSpecial: jest.fn(() => of({})),
        deleteSpecial: jest.fn(() => of(undefined)),
        setReplacedTrips: jest.fn(() => of({})),
        addOperations: jest.fn(() => of([])),
        removeOperation: jest.fn(() => of(undefined)),
        copyOperationsFromParent: jest.fn(() => of([])),
        createRevision: jest.fn(() => of({})),
        moveRevision: jest.fn(() => of({})),
        cancelRevision: jest.fn(() => of(undefined)),
        addDates: jest.fn(() => of([])),
        removeDates: jest.fn(() => of(undefined)),
        removeOperations: jest.fn(() => of(undefined)),
    };
    const invalidate = jest.fn();

    beforeEach(() => {
        jest.clearAllMocks();
        TestBed.configureTestingModule({
            providers: [
                { provide: CalendarQuery, useValue: query },
                { provide: QueryInvalidator, useValue: { invalidate } },
            ],
        });
    });

    it.each<[string, (s: CalendarService) => Observable<unknown>]>([
        ['createSpecial', (s: CalendarService) => s.createSpecial({} as never)],
        ['updateSpecial', (s: CalendarService) => s.updateSpecial('S', {})],
        ['deleteSpecial', (s: CalendarService) => s.deleteSpecial('S')],
        [
            'setReplacedTrips',
            (s: CalendarService) => s.setReplacedTrips('S', []),
        ],
        ['addOperations', (s: CalendarService) => s.addOperations('S', ['1'])],
        [
            'removeOperation',
            (s: CalendarService) => s.removeOperation('S', 'O'),
        ],
        [
            'copyOperationsFromParent',
            (s: CalendarService) => s.copyOperationsFromParent('S'),
        ],
    ])('%s は成功したら timetable を失効する', (_name, call) => {
        const service = TestBed.inject(CalendarService);
        call(service).subscribe();
        expect(invalidate).toHaveBeenCalledWith('timetable');
    });

    it.each<[string, (s: CalendarService) => Observable<unknown>]>([
        [
            'createRevision',
            (s: CalendarService) =>
                s.createRevision({
                    startDate: '2027-03-13',
                    copyOperations: true,
                    copyHolidays: true,
                }),
        ],
        [
            'moveRevision',
            (s: CalendarService) => s.moveRevision('2027-03-13', '2027-03-20'),
        ],
        [
            'cancelRevision',
            (s: CalendarService) => s.cancelRevision('2027-03-13'),
        ],
        [
            'addDates',
            (s: CalendarService) => s.addDates('W1', [{ date: '2027-03-22' }]),
        ],
        [
            'removeDates',
            (s: CalendarService) => s.removeDates('W1', ['2027-03-22']),
        ],
        [
            'removeOperations',
            (s: CalendarService) => s.removeOperations('W1', ['O1']),
        ],
    ])(
        '改正・日付・運用の書き込み %s のあとに timetable を失効させる',
        (_name, call) => {
            const service = TestBed.inject(CalendarService);
            call(service).subscribe();
            expect(invalidate).toHaveBeenCalledTimes(1);
            expect(invalidate).toHaveBeenCalledWith('timetable');
        },
    );

    it('失敗したら失効しない', () => {
        query.deleteSpecial.mockReturnValueOnce(
            throwError(() => new Error('x')),
        );
        TestBed.inject(CalendarService)
            .deleteSpecial('S')
            .subscribe({ error: () => undefined });
        expect(invalidate).not.toHaveBeenCalled();
    });
});
