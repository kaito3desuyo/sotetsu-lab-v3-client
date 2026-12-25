import { computed } from '@angular/core';
import {
    patchState,
    signalStore,
    withComputed,
    withMethods,
    withState,
} from '@ngrx/signals';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import {
    EditCar,
    EditRow,
    isDirty,
    toEditCars,
    toEditRows,
} from '../utils/modification-edit.util';

type StoreProps = {
    /** 編成番号の全期間の行（api が返した全編成ぶん） */
    rows: FormationDetailsDto[];
    /** rows がどの編成番号のために取ったものか。null なら未取得 */
    rowsFor: string | null;
    /** 取得に失敗したか */
    loadError: boolean;
    /** 保存したあと、ほかの期間の行が古いままか（同じ車両の記録は期間をまたぐ） */
    rowsStale: boolean;
    /** 直している期間の行 */
    selected: FormationDetailsDto | null;
    /** 画面の中で変えている記録（保存するまで送らない） */
    editRows: EditRow[];
    /** 読み込んだとき、または保存したときの記録 */
    initialRows: EditRow[];
    saving: boolean;
    loadingQueue: boolean[];
};

const initialState: StoreProps = {
    rows: [],
    rowsFor: null,
    loadError: false,
    rowsStale: false,
    selected: null,
    editRows: [],
    initialRows: [],
    saving: false,
    loadingQueue: [],
};

export const AdminFormationModificationsStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ loadingQueue, selected, editRows, initialRows }) => ({
        isLoading: computed(() => loadingQueue().length > 0),
        cars: computed((): EditCar[] => {
            const row = selected();
            return row ? toEditCars(row) : [];
        }),
        dirty: computed(() => isDirty(initialRows(), editRows())),
    })),
    withMethods((store) => {
        // 取得の世代番号。時間で変わる値なので computed でなくクロージャに持つ
        let fetchSeq = 0;
        let rowKeySeq = 0;
        return {
            nextFetchSeq(): number {
                return ++fetchSeq;
            },
            isLatestFetch(seq: number): boolean {
                return seq === fetchSeq;
            },
            /** 新しい行の key。取り込んだ行の key（r0…）とぶつからない */
            nextRowKey(): string {
                return `n${++rowKeySeq}`;
            },
            setRows(
                formationNumber: string,
                rows: FormationDetailsDto[],
            ): void {
                patchState(store, {
                    rows,
                    rowsFor: formationNumber,
                    loadError: false,
                    rowsStale: false,
                });
            },
            setLoadError(formationNumber: string): void {
                patchState(store, {
                    rows: [],
                    rowsFor: formationNumber,
                    loadError: true,
                    rowsStale: false,
                    selected: null,
                    editRows: [],
                    initialRows: [],
                });
            },
            /** 直す期間の行を選び、その行の記録を画面に読み込む */
            select(row: FormationDetailsDto | null): void {
                const editRows = row ? toEditRows(row) : [];
                patchState(store, {
                    selected: row,
                    editRows,
                    initialRows: editRows,
                });
            },
            setEditRows(editRows: EditRow[]): void {
                patchState(store, { editRows });
            },
            setSaving(saving: boolean): void {
                patchState(store, { saving });
            },
            /** 保存の返り値で、その行を置き換えて画面を描き直す */
            applySaved(saved: FormationDetailsDto): void {
                // 保存で変わるのは車両と改造の記録だけ。返り値の agency は
                // builder が undefined のキーで出すので、他は取得済みの行を使う
                patchState(store, (s) => {
                    const existing = s.rows.find(
                        (r) => r.formationId === saved.formationId,
                    );
                    const merged = existing
                        ? {
                              ...existing,
                              vehicleFormations: saved.vehicleFormations,
                          }
                        : saved;
                    const editRows = toEditRows(merged);
                    return {
                        rows: s.rows.map((r) =>
                            r.formationId === saved.formationId ? merged : r,
                        ),
                        rowsStale: true,
                        selected: merged,
                        editRows,
                        initialRows: editRows,
                    };
                });
            },
            enableLoading(): void {
                patchState(store, (s) => ({
                    loadingQueue: s.loadingQueue.concat(true),
                }));
            },
            disableLoading(): void {
                patchState(store, (s) => ({
                    loadingQueue: s.loadingQueue.slice(1),
                }));
            },
        };
    }),
    withAppDevtools('AdminFormationModificationsStore'),
);
