import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { TripBlockCommand } from '../infrastructure/commands/trip-block.command';
import { TripBlockQuery } from '../infrastructure/queries/trip-block.query';
import { TripBlockService } from './trip-block.service';

describe('TripBlockService の書き込み', () => {
    const setup = (result: 'ok' | 'ng') => {
        const reply = () =>
            result === 'ok' ? of({}) : throwError(() => new Error('ng'));
        const command = {
            createMany: jest.fn(() => (result === 'ok' ? of([]) : reply())),
            replaceOne: jest.fn(reply),
            addTripToTripBlock: jest.fn(reply),
            deleteTripFromTripBlock: jest.fn(reply),
        };
        const invalidator = { invalidate: jest.fn() };
        TestBed.configureTestingModule({
            providers: [
                { provide: TripBlockCommand, useValue: command },
                { provide: TripBlockQuery, useValue: {} },
                { provide: QueryInvalidator, useValue: invalidator },
            ],
        });
        return { service: TestBed.inject(TripBlockService), invalidator };
    };

    afterEach(() => TestBed.resetTestingModule());

    const writes: [string, (s: TripBlockService) => Observable<unknown>][] = [
        ['createMany', (s) => s.createMany([])],
        ['replaceOne', (s) => s.replaceOne('b1', {} as never)],
        ['addTripToTripBlock', (s) => s.addTripToTripBlock('b1', {} as never)],
        [
            'deleteTripFromTripBlock',
            (s) => s.deleteTripFromTripBlock('b1', {} as never),
        ],
    ];

    it.each(writes)(
        "%s が成功したら 'timetable' を 1 回知らせる",
        (_name, call) => {
            const { service, invalidator } = setup('ok');

            call(service).subscribe();

            expect(invalidator.invalidate).toHaveBeenCalledTimes(1);
            expect(invalidator.invalidate).toHaveBeenCalledWith('timetable');
        },
    );

    it.each(writes)('%s が失敗したら知らせない', (_name, call) => {
        const { service, invalidator } = setup('ng');

        call(service).subscribe({ error: () => undefined });

        expect(invalidator.invalidate).not.toHaveBeenCalled();
    });
});

describe('TripBlockService の要約の取得', () => {
    it('query へそのまま渡す', () => {
        const query = {
            findTripSummaries: jest.fn(() => of([])),
            findTripSummariesByTripBlockId: jest.fn(() => of([])),
        };
        TestBed.configureTestingModule({
            providers: [
                { provide: TripBlockCommand, useValue: {} },
                { provide: TripBlockQuery, useValue: query },
                { provide: QueryInvalidator, useValue: {} },
            ],
        });
        const service = TestBed.inject(TripBlockService);
        const params = {
            calendarId: 'c1',
            tripDirection: 0,
            forceReload: true,
        };

        service.findTripSummaries(params).subscribe();
        service
            .findTripSummariesByTripBlockId('b1', { forceReload: true })
            .subscribe();

        expect(query.findTripSummaries).toHaveBeenCalledWith(params);
        expect(query.findTripSummariesByTripBlockId).toHaveBeenCalledWith(
            'b1',
            {
                forceReload: true,
            },
        );
        TestBed.resetTestingModule();
    });
});

describe('TripBlockService の照合の口', () => {
    const body = {
        calendarId: 'c1',
        trips: [{ tripId: 't1', operationId: null }],
    };
    const setup = (copy: 'ok' | 'ng') => {
        const query = {
            findRevisionComparison: jest.fn(() => of({})),
            findOneByIdFresh: jest.fn(() => of(null)),
        };
        const command = {
            copyToRevision: jest.fn(() =>
                copy === 'ok'
                    ? of(undefined)
                    : throwError(() => new Error('ng')),
            ),
        };
        const invalidator = { invalidate: jest.fn() };
        TestBed.configureTestingModule({
            providers: [
                { provide: TripBlockCommand, useValue: command },
                { provide: TripBlockQuery, useValue: query },
                { provide: QueryInvalidator, useValue: invalidator },
            ],
        });
        return {
            service: TestBed.inject(TripBlockService),
            query,
            command,
            invalidator,
        };
    };

    afterEach(() => TestBed.resetTestingModule());

    it('読む口は query へそのまま渡す', () => {
        const { service, query } = setup('ok');

        service
            .findRevisionComparison({ calendarId: 'c1', tripDirection: 0 })
            .subscribe();
        service.findOneByIdFresh('b1').subscribe();

        expect(query.findRevisionComparison).toHaveBeenCalledWith({
            calendarId: 'c1',
            tripDirection: 0,
        });
        expect(query.findOneByIdFresh).toHaveBeenCalledWith('b1');
    });

    it("copyToRevision が成功したら 'timetable' を 1 回知らせる", () => {
        const { service, command, invalidator } = setup('ok');

        service.copyToRevision('b1', body).subscribe();

        expect(command.copyToRevision).toHaveBeenCalledWith('b1', body);
        expect(invalidator.invalidate).toHaveBeenCalledTimes(1);
        expect(invalidator.invalidate).toHaveBeenCalledWith('timetable');
    });

    it('copyToRevision が失敗したら知らせない', () => {
        const { service, invalidator } = setup('ng');

        service
            .copyToRevision('b1', body)
            .subscribe({ error: () => undefined });

        expect(invalidator.invalidate).not.toHaveBeenCalled();
    });
});
