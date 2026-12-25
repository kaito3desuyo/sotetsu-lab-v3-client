import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { FormationQuery } from '../infrastructure/queries/formation.query';
import { FormationDetailsDto } from './dtos/formation-details.dto';
import { FormationService } from './formation.service';

describe('FormationService', () => {
    const params = { formationId: 'f-1', records: [] };

    const setup = (replaceModifications: jest.Mock) => {
        const invalidate = jest.fn();
        TestBed.configureTestingModule({
            providers: [
                { provide: FormationQuery, useValue: { replaceModifications } },
                { provide: QueryInvalidator, useValue: { invalidate } },
            ],
        });
        return { service: TestBed.inject(FormationService), invalidate };
    };

    afterEach(() => TestBed.resetTestingModule());

    it("replaceModifications は成功したら 'formation' を 1 回だけ無効にし、応答を返す", () => {
        const dto = { formationId: 'f-1' } as FormationDetailsDto;
        const replace = jest.fn().mockReturnValue(of(dto));
        const { service, invalidate } = setup(replace);
        let result: unknown;

        service.replaceModifications(params).subscribe((r) => (result = r));

        expect(replace).toHaveBeenCalledWith(params);
        expect(result).toBe(dto);
        expect(invalidate).toHaveBeenCalledTimes(1);
        expect(invalidate).toHaveBeenCalledWith('formation');
    });

    it('失敗したら無効にしない', () => {
        const { service, invalidate } = setup(
            jest.fn().mockReturnValue(throwError(() => new Error('403'))),
        );
        let error: unknown;

        service
            .replaceModifications(params)
            .subscribe({ error: (e) => (error = e) });

        expect(error).toBeInstanceOf(Error);
        expect(invalidate).not.toHaveBeenCalled();
    });
});
