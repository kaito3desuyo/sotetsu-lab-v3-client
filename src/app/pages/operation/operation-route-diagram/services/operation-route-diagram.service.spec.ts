import { TestBed, inject } from '@angular/core/testing';
import { lastValueFrom, of, throwError } from 'rxjs';
import { tap } from 'rxjs/operators';

import { ServiceListState } from 'src/app/global-states/service-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { ServiceService } from 'src/app/libs/service/usecase/service.service';
import { OperationRouteDiagramStore } from '../stores/operation-route-diagram.store';
import { OperationRouteDiagramService } from './operation-route-diagram.service';

describe('Service: OperationRouteDiagram', () => {
    const operationService = {
        findOneWithTrips: jest.fn(),
        findManyItineraryLinks: jest.fn(),
    };
    const calendarService = { findOneSpecial: jest.fn() };

    beforeEach(() => {
        jest.clearAllMocks();
        TestBed.configureTestingModule({
            providers: [
                OperationRouteDiagramService,
                { provide: ServiceService, useValue: {} },
                { provide: CalendarService, useValue: calendarService },
                { provide: OperationService, useValue: operationService },
                { provide: ServiceListState, useValue: {} },
            ],
        });
    });

    it('should ...', inject(
        [OperationRouteDiagramService],
        (service: OperationRouteDiagramService) => {
            expect(service).toBeTruthy();
        },
    ));

    // api は無い ID に 404 でなく 200 と空の本文（null）を返す
    it('運用の行路: 取れたら true、api が null を返したら false（ストアは null にする）', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            const store = TestBed.inject(OperationRouteDiagramStore);
            store.setOperationId('op-1');

            const found = {
                operation: { operationId: 'op-1' },
                trips: [],
            };
            operationService.findOneWithTrips.mockReturnValue(of(found));
            expect(await lastValueFrom(service.fetchOperationTrips())).toBe(
                true,
            );
            expect(store.operation()).toEqual(found.operation);

            operationService.findOneWithTrips.mockReturnValue(of(null));
            expect(await lastValueFrom(service.fetchOperationTrips())).toBe(
                false,
            );
            expect(store.operation()).toBeUndefined();
        },
    ));

    it('運用の行路: 失敗（5xx・通信の失敗）はエラーのまま流す', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            TestBed.inject(OperationRouteDiagramStore).setOperationId('op-1');
            operationService.findOneWithTrips.mockReturnValue(
                throwError(() => new Error('500')),
            );

            await expect(
                lastValueFrom(service.fetchOperationTrips()),
            ).rejects.toThrow('500');
        },
    ));

    it('運用の行路と前後の運用: 組があれば asSpecial を渡し、前後の運用は親のダイヤで取る', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            const store = TestBed.inject(OperationRouteDiagramStore);
            store.setOperationId('op-1');
            store.setSelection({ calendarId: 'P', specialId: 'S' });
            operationService.findOneWithTrips.mockReturnValue(
                of({
                    operation: { operationId: 'op-1', calendarId: 'S' },
                    trips: [],
                }),
            );
            operationService.findManyItineraryLinks.mockReturnValue(of([]));

            await lastValueFrom(service.fetchOperationTrips());
            await lastValueFrom(service.fetchItineraryLinks());

            expect(operationService.findOneWithTrips).toHaveBeenCalledWith({
                operationId: 'op-1',
                asSpecial: 'S',
            });
            expect(
                operationService.findManyItineraryLinks,
            ).toHaveBeenCalledWith({ calendarId: 'P', asSpecial: 'S' });
        },
    ));

    it('fetchSpecial: 臨時が無ければ null にして true', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            const store = TestBed.inject(OperationRouteDiagramStore);
            store.setSpecial({ calendarId: 'old' } as never);
            expect(await lastValueFrom(service.fetchSpecial())).toBe(true);
            expect(store.special()).toBeNull();
        },
    ));

    it('fetchSpecial: 親の組なら入れて true、臨時が無い・親でなければ false', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            const store = TestBed.inject(OperationRouteDiagramStore);
            store.setSelection({ calendarId: 'P', specialId: 'S' });
            const special = { calendarId: 'S', parentCalendarIds: ['P'] };
            calendarService.findOneSpecial.mockReturnValue(of(special));
            expect(await lastValueFrom(service.fetchSpecial())).toBe(true);
            expect(store.special()).toBe(special);

            calendarService.findOneSpecial.mockReturnValue(
                of({ calendarId: 'S', parentCalendarIds: ['Z'] }),
            );
            expect(await lastValueFrom(service.fetchSpecial())).toBe(false);
            expect(store.special()).toBeNull();

            calendarService.findOneSpecial.mockReturnValue(of(null));
            expect(await lastValueFrom(service.fetchSpecial())).toBe(false);
        },
    ));

    it('fetchSpecial: 取っている間に組が替わったら何も書かずに true', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            const store = TestBed.inject(OperationRouteDiagramStore);
            store.setSelection({ calendarId: 'P', specialId: 'S' });
            calendarService.findOneSpecial.mockReturnValue(
                of({ calendarId: 'S', parentCalendarIds: ['P'] }).pipe(
                    tap(() =>
                        store.setSelection({
                            calendarId: 'Q',
                            specialId: null,
                        }),
                    ),
                ),
            );
            expect(await lastValueFrom(service.fetchSpecial())).toBe(true);
            expect(store.special()).toBeNull();
        },
    ));

    it('fetchOperationTrips: 取っている間に組が替わったら書かない', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            const store = TestBed.inject(OperationRouteDiagramStore);
            store.setOperationId('op-1');
            store.setSelection({ calendarId: 'P', specialId: 'S' });
            operationService.findOneWithTrips.mockReturnValue(
                of({ operation: { operationId: 'op-1' }, trips: [] }).pipe(
                    tap(() =>
                        store.setSelection({
                            calendarId: 'P',
                            specialId: null,
                        }),
                    ),
                ),
            );

            await lastValueFrom(service.fetchOperationTrips());

            expect(store.operationTrips()).toBeNull();
        },
    ));

    it('fetchItineraryLinks: 取っている間に組が替わったら書かない', inject(
        [OperationRouteDiagramService],
        async (service: OperationRouteDiagramService) => {
            const store = TestBed.inject(OperationRouteDiagramStore);
            store.setOperationId('op-1');
            store.setSelection({ calendarId: 'P', specialId: 'S' });
            operationService.findManyItineraryLinks.mockReturnValue(
                of([{ id: 'x' }]).pipe(
                    tap(() =>
                        store.setSelection({
                            calendarId: 'P',
                            specialId: null,
                        }),
                    ),
                ),
            );

            await lastValueFrom(service.fetchItineraryLinks());

            expect(store.itineraryLinks()).toEqual([]);
        },
    ));
});
