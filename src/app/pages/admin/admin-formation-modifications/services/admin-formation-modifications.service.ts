import { Injectable, inject } from '@angular/core';
import { Observable, defer, of } from 'rxjs';
import { catchError, finalize, map, tap } from 'rxjs/operators';
import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import { FormationService } from 'src/app/libs/formation/usecase/formation.service';
import { AdminFormationModificationsStore } from '../stores/admin-formation-modifications.store';
import { expandToRecords } from '../utils/modification-edit.util';

export type FetchResult = 'loaded' | 'failed' | 'stale';

/** 改造の記録を直す画面の取得と保存。 */
@Injectable()
export class AdminFormationModificationsService {
    readonly #store = inject(AdminFormationModificationsStore);
    readonly #formationService = inject(FormationService);

    /** 編成の全期間（号車・車両・車両の改造の記録つき）を取る。結果を返す（取っている間に新しい取得が始まったら、古い結果は捨てて 'stale'） */
    fetchRows(formationNumber: string): Observable<FetchResult> {
        const seq = this.#store.nextFetchSeq();
        this.#store.enableLoading();
        return this.#formationService
            .findManyByFormationNumber({
                formationNumber,
                include: 'vehicleFormations.vehicle.modifications,agency',
            })
            .pipe(
                map((rows): FetchResult => {
                    if (!this.#store.isLatestFetch(seq)) return 'stale';
                    this.#store.setRows(formationNumber, rows);
                    return 'loaded';
                }),
                catchError((error: unknown) => {
                    console.error(error);
                    if (!this.#store.isLatestFetch(seq))
                        return of('stale' as const);
                    this.#store.setLoadError(formationNumber);
                    return of('failed' as const);
                }),
                finalize(() => this.#store.disableLoading()),
            );
    }

    /**
     * 画面の記録を、編成の行の全車ぶん 1 回で送る。返ってきた行で画面を描き直す（取り直さない）。
     * 保存の最中にもう一度呼ばれても送らない（null を返す）。
     */
    save(): Observable<FormationDetailsDto | null> {
        return defer(() => {
            const selected = this.#store.selected();
            if (!selected || this.#store.saving()) return of(null);
            const records = expandToRecords(
                this.#store.editRows(),
                this.#store.cars(),
            );
            this.#store.setSaving(true);
            return this.#formationService
                .replaceModifications({
                    formationId: selected.formationId,
                    records,
                })
                .pipe(
                    tap((saved) => this.#store.applySaved(saved)),
                    finalize(() => this.#store.setSaving(false)),
                );
        });
    }
}
