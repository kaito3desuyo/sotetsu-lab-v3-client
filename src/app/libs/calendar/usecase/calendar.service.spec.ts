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
        putDates: jest.fn(() => of(undefined)),
        putOperations: jest.fn(() => of(undefined)),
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
            'putDates',
            (s: CalendarService) =>
                s.putDates('W1', [{ date: '2027-03-22', memo: null }]),
        ],
        [
            'putOperations',
            (s: CalendarService) => s.putOperations('W1', ['91K']),
        ],
    ])(
        '書き込み %s は成功したら timetable を 1 回だけ失効する',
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

describe('CalendarService.updateDismissedTrips', () => {
    it('query へ body をそのまま渡し、時刻表系のキャッシュは捨てない', () => {
        const updateDismissedTrips = jest.fn(() => of(undefined));
        const invalidate = jest.fn();
        TestBed.configureTestingModule({
            providers: [
                {
                    provide: CalendarQuery,
                    useValue: { updateDismissedTrips },
                },
                { provide: QueryInvalidator, useValue: { invalidate } },
            ],
        });
        const body = { add: ['t1'], remove: ['t2'] };

        TestBed.inject(CalendarService)
            .updateDismissedTrips('c1', body)
            .subscribe();

        expect(updateDismissedTrips).toHaveBeenCalledWith('c1', body);
        expect(invalidate).not.toHaveBeenCalled();
    });
});
