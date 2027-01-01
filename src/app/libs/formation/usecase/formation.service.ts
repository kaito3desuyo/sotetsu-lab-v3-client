import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { FormationQuery } from '../infrastructure/queries/formation.query';
import { FormationDetailsDto } from './dtos/formation-details.dto';
import { ReplaceModificationRecordDto } from './dtos/replace-modification-record.dto';

@Injectable({ providedIn: 'root' })
export class FormationService {
    readonly #formationQuery = inject(FormationQuery);
    readonly #queryInvalidator = inject(QueryInvalidator);

    findMany(
        params: { forceReload?: boolean } = {},
    ): Observable<FormationDetailsDto[]> {
        return this.#formationQuery.findMany(params);
    }

    findManyBySpecificDate(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<FormationDetailsDto[]> {
        return this.#formationQuery.findManyBySpecificDate(params);
    }

    findManyBySpecificPeriod(params: {
        startDate: string;
        endDate: string;
        forceReload?: boolean;
    }): Observable<FormationDetailsDto[]> {
        return this.#formationQuery.findManyBySpecificPeriod(params);
    }

    findManyByFormationNumber(params: {
        formationNumber: string;
        include?: string;
        forceReload?: boolean;
    }): Observable<FormationDetailsDto[]> {
        return this.#formationQuery.findManyByFormationNumber(params);
    }

    /** 編成の 1 行（期間）の車両の改造の記録を、送った records で丸ごと置き換える */
    replaceModifications(params: {
        formationId: string;
        records: ReplaceModificationRecordDto[];
    }): Observable<FormationDetailsDto> {
        return this.#formationQuery
            .replaceModifications(params)
            .pipe(tap(() => this.#queryInvalidator.invalidate('formation')));
    }
}
