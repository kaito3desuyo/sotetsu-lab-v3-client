import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Observable } from 'rxjs';
import { filter, map } from 'rxjs/operators';
import { QueryInvalidator } from 'src/app/core/query-cache/query-invalidator';
import { QueryCache } from 'src/app/core/query-cache/query-cache';
import { requireBody } from 'src/app/core/utils/require-body';
import { toFieldsParams } from 'src/app/core/utils/to-fields-params';
import { environment } from 'src/environments/environment';
import { FormationDetailsDto } from '../../usecase/dtos/formation-details.dto';
import { ReplaceModificationRecordDto } from '../../usecase/dtos/replace-modification-record.dto';
import {
    FORMATION_OPTION_FIELDS,
    TODAYS_FORMATION_FIELDS,
} from '../../usecase/formation-fields';
import { FormationDtoBuilder } from '../builders/formation.dto.builder';
import { FormationModel } from '../models/formation.model';

@Injectable({ providedIn: 'root' })
export class FormationQuery {
    readonly #http = inject(HttpClient);

    readonly #v3ApiUrl = environment.apiUrl + '/v3/formations';
    readonly #cache = new QueryCache();
    readonly #invalidator = inject(QueryInvalidator);

    constructor() {
        // 改造の記録を書いたら、編成番号の取得を捨てる（次の購読で取り直す）
        this.#invalidator.invalidated$
            .pipe(
                filter((tag) => tag === 'formation'),
                takeUntilDestroyed(),
            )
            .subscribe(() => this.#cache.clear(['findManyByFormationNumber']));
    }

    /** 全期間の編成の行（引退した編成も含む）。編成番号の候補に使う項目だけを取る */
    findMany(
        params: { forceReload?: boolean } = {},
    ): Observable<FormationDetailsDto[]> {
        return this.#cache
            .get({
                name: 'findMany',
                params: {},
                fetch: () =>
                    this.#http.get<FormationModel[]>(this.#v3ApiUrl, {
                        params: new HttpParams({
                            fromObject: {
                                include: '',
                                ...toFieldsParams(FORMATION_OPTION_FIELDS),
                            },
                        }),
                        observe: 'response',
                    }),
                forceReload: params.forceReload,
            })
            .pipe(
                map((res) =>
                    FormationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    // 号車・車両は使わないので結合しない。時刻印も読まない（API の include・fields）。
    findManyBySpecificDate(params: {
        date: string;
        forceReload?: boolean;
    }): Observable<FormationDetailsDto[]> {
        const { date, forceReload } = params;

        return this.#cache
            .get({
                name: 'findManyBySpecificDate',
                params: { date },
                fetch: () =>
                    this.#http.get<FormationModel[]>(
                        `${this.#v3ApiUrl}/as/of/${date}`,
                        {
                            params: new HttpParams({
                                fromObject: {
                                    include: '',
                                    ...toFieldsParams(TODAYS_FORMATION_FIELDS),
                                },
                            }),
                            observe: 'response',
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    FormationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    findManyBySpecificPeriod(params: {
        startDate: string;
        endDate: string;
        forceReload?: boolean;
    }): Observable<FormationDetailsDto[]> {
        const { startDate, endDate, forceReload } = params;

        return this.#cache
            .get({
                name: 'findManyBySpecificPeriod',
                params: { startDate, endDate },
                fetch: () =>
                    this.#http.get<FormationModel[]>(
                        `${this.#v3ApiUrl}/from/${startDate}/to/${endDate}`,
                        { observe: 'response' },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    FormationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    /** 編成番号の期間の行すべて（始まりの日の古い順）。include は agency・vehicleFormations.vehicle.modifications */
    findManyByFormationNumber(params: {
        formationNumber: string;
        include?: string;
        forceReload?: boolean;
    }): Observable<FormationDetailsDto[]> {
        const { formationNumber, include, forceReload } = params;

        return this.#cache
            .get({
                name: 'findManyByFormationNumber',
                params: { formationNumber, include },
                fetch: () =>
                    this.#http.get<FormationModel[]>(
                        `${this.#v3ApiUrl}/number/${encodeURIComponent(formationNumber)}`,
                        {
                            params:
                                include === undefined
                                    ? undefined
                                    : new HttpParams({
                                          fromObject: { include },
                                      }),
                            observe: 'response',
                            cache: this.#invalidator.requestCache('formation'),
                        },
                    ),
                forceReload,
            })
            .pipe(
                map((res) =>
                    FormationDtoBuilder.buildFromModels(requireBody(res)),
                ),
            );
    }

    /** 編成の 1 行の改造の記録を置き換える。応答は findManyByFormationNumber の 1 件と同じ形 */
    replaceModifications(params: {
        formationId: string;
        records: ReplaceModificationRecordDto[];
    }): Observable<FormationDetailsDto> {
        const { formationId, records } = params;

        return this.#http
            .put<FormationModel>(
                `${this.#v3ApiUrl}/${encodeURIComponent(formationId)}/modifications`,
                { records },
                { observe: 'response' },
            )
            .pipe(
                map((res) =>
                    FormationDtoBuilder.buildFromModel(requireBody(res)),
                ),
            );
    }
}
