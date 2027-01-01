import { provideHttpClient, withXhr } from '@angular/common/http';
import {
    HttpTestingController,
    provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { environment } from 'src/environments/environment';
import { FormationQuery } from './formation.query';

const url = environment.apiUrl + '/v3/formations';

describe('FormationQuery', () => {
    const setup = () => {
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withXhr()),
                provideHttpClientTesting(),
            ],
        });
        return {
            query: TestBed.inject(FormationQuery),
            controller: TestBed.inject(HttpTestingController),
            invalidator: TestBed.inject(QueryInvalidator),
        };
    };

    afterEach(() => TestBed.resetTestingModule());

    describe('findMany', () => {
        it('空の include と、編成番号の候補に使う項目だけの fields[formation] を送る', () => {
            const { query, controller } = setup();

            query.findMany().subscribe();
            const req = controller.expectOne((r) => r.url === url);

            expect(req.request.params.get('include')).toBe('');
            expect(req.request.params.get('fields[formation]')).toBe(
                'agencyId,vehicleType,formationNumber,endDate',
            );
            req.flush([]);
        });

        it('1 回だけ取り、あとは使い回す', () => {
            const { query, controller } = setup();

            query.findMany().subscribe();
            controller.expectOne((r) => r.url === url).flush([]);
            query.findMany().subscribe();
            controller.verify();
        });
    });

    describe('findManyBySpecificDate', () => {
        it('結合は空の include と、使う項目だけの fields[formation] を送る', () => {
            const { query, controller } = setup();

            query.findManyBySpecificDate({ date: '2026-10-25' }).subscribe();
            const req = controller.expectOne(
                (r) => r.url === `${url}/as/of/2026-10-25`,
            );

            expect(req.request.params.get('include')).toBe('');
            expect(req.request.params.get('fields[formation]')).toBe(
                'agencyId,vehicleType,formationNumber,formationDescription,startDate,endDate',
            );
            expect(req.request.params.keys().sort()).toEqual([
                'fields[formation]',
                'include',
            ]);
            req.flush([]);
        });

        it('日付ごとに 1 回だけ取り、forceReload で取り直す', () => {
            const { query, controller } = setup();
            const match = (r: { url: string }) =>
                r.url === `${url}/as/of/2026-10-25`;

            query.findManyBySpecificDate({ date: '2026-10-25' }).subscribe();
            controller.expectOne(match).flush([]);
            query.findManyBySpecificDate({ date: '2026-10-25' }).subscribe();
            controller.verify();

            query
                .findManyBySpecificDate({
                    date: '2026-10-25',
                    forceReload: true,
                })
                .subscribe();
            controller.expectOne(match).flush([]);
            controller.verify();
        });
    });

    describe('findManyBySpecificPeriod', () => {
        it('期間を引数なしで取る', () => {
            const { query, controller } = setup();

            query
                .findManyBySpecificPeriod({
                    startDate: '2026-11-01',
                    endDate: '2026-11-20',
                })
                .subscribe();
            const req = controller.expectOne(
                (r) => r.url === `${url}/from/2026-11-01/to/2026-11-20`,
            );

            expect(req.request.params.keys()).toEqual([]);
            req.flush([]);
        });
    });

    describe('findManyByFormationNumber', () => {
        const match = (r: { url: string }) => r.url === `${url}/number/10701`;

        it('編成番号の口へ、渡した include つきで取る', () => {
            const { query, controller } = setup();
            const include = 'vehicleFormations.vehicle.modifications,agency';

            query
                .findManyByFormationNumber({
                    formationNumber: '10701',
                    include,
                })
                .subscribe();
            const req = controller.expectOne(match);

            expect(req.request.method).toBe('GET');
            expect(req.request.params.get('include')).toBe(include);
            req.flush([]);
        });

        it('include を渡さなければ引数なしで取る', () => {
            const { query, controller } = setup();

            query
                .findManyByFormationNumber({ formationNumber: '10701' })
                .subscribe();
            const req = controller.expectOne(match);

            expect(req.request.params.keys()).toEqual([]);
            req.flush([]);
        });

        it('編成番号と include ごとに 1 回だけ取り、forceReload で取り直す', () => {
            const { query, controller } = setup();
            const params = { formationNumber: '10701', include: 'agency' };

            query.findManyByFormationNumber(params).subscribe();
            controller.expectOne(match).flush([]);
            query.findManyByFormationNumber(params).subscribe();
            controller.verify();

            query
                .findManyByFormationNumber({ ...params, include: '' })
                .subscribe();
            controller.expectOne(match).flush([]);

            query
                .findManyByFormationNumber({ ...params, forceReload: true })
                .subscribe();
            controller.expectOne(match).flush([]);
        });

        it("cache は requestCache('formation') で決め、'formation' が来たら同じ引数で取り直す", () => {
            const { query, controller, invalidator } = setup();
            const params = { formationNumber: '10701', include: 'agency' };

            query.findManyByFormationNumber(params).subscribe();
            const first = controller.expectOne(match);
            expect(first.request.cache).toBe('default');
            first.flush([]);

            invalidator.invalidate('formation');
            query.findManyByFormationNumber(params).subscribe();
            const second = controller.expectOne(match);
            expect(second.request.cache).toBe('reload');
            second.flush([]);
            controller.verify();
        });

        it("'timetable' では取り直さない", () => {
            const { query, controller, invalidator } = setup();
            const params = { formationNumber: '10701' };

            query.findManyByFormationNumber(params).subscribe();
            controller.expectOne(match).flush([]);

            invalidator.invalidate('timetable');
            query.findManyByFormationNumber(params).subscribe();
            controller.verify();
        });
    });

    describe('replaceModifications', () => {
        it('PUT で records を送り、include つきの応答を DTO に組む', () => {
            const { query, controller } = setup();
            const records = [
                {
                    vehicleId: 'v-1',
                    modifiedOn: '2026-11-01',
                    kind: 'livery',
                    value: '7000',
                    description: null,
                },
            ];
            let result: unknown;

            query
                .replaceModifications({ formationId: 'f-1', records })
                .subscribe((r) => (result = r));
            const req = controller.expectOne(
                (r) => r.url === `${url}/f-1/modifications`,
            );

            expect(req.request.method).toBe('PUT');
            expect(req.request.body).toEqual({ records });
            req.flush({
                id: 'f-1',
                formationNumber: '10701',
                vehicleFormations: [
                    {
                        carNumber: 1,
                        vehicleId: 'v-1',
                        vehicle: {
                            vehicleNumber: '7701',
                            modifications: [
                                {
                                    id: 'm-1',
                                    vehicleId: 'v-1',
                                    kind: 'livery',
                                    value: '7000',
                                },
                            ],
                        },
                    },
                ],
            });

            expect(result).toEqual({
                formationId: 'f-1',
                formationNumber: '10701',
                vehicleFormations: [
                    {
                        carNumber: 1,
                        vehicleId: 'v-1',
                        vehicle: {
                            vehicleNumber: '7701',
                            modifications: [
                                {
                                    modifiedOn: null,
                                    kind: 'livery',
                                    value: '7000',
                                    description: null,
                                },
                            ],
                        },
                    },
                ],
            });
        });
    });
});
