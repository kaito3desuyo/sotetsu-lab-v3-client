import { isPlatformServer } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import {
    ChangeDetectionStrategy,
    Component,
    DestroyRef,
    HostListener,
    PLATFORM_ID,
    computed,
    inject,
    signal,
    viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { MatSelect, MatSelectModule } from '@angular/material/select';
import { ActivatedRoute, Router } from '@angular/router';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { FormationDetailsDto } from 'src/app/libs/formation/usecase/dtos/formation-details.dto';
import { AppButtonComponent } from 'src/app/shared/app-button/app-button.component';
import { EmptyStateComponent } from 'src/app/shared/empty-state/empty-state.component';
import {
    formatSlashDate,
    toModificationRow,
} from 'src/app/pages/records/shared/modification-history.util';
import {
    ModificationDraft,
    ModificationRowFormComponent,
} from './components/modification-row-form/modification-row-form.component';
import { AdminFormationModificationsService } from './services/admin-formation-modifications.service';
import { AdminFormationModificationsStore } from './stores/admin-formation-modifications.store';
import { EditRow, selectPeriodRow } from './utils/modification-edit.util';

type FormState = { mode: 'add' } | { mode: 'edit'; key: string } | null;

const saveErrorMessage = (error: unknown): string => {
    const status = error instanceof HttpErrorResponse ? error.status : null;
    if (status === 422) {
        return '入力内容に誤りがあります。日付と種類を確認してください';
    }
    if (status === 403) {
        return '改造の記録を編集する権限がありません';
    }
    return '保存できませんでした。通信状態を確認して、再度保存してください';
};

/** 'YYYY-MM-DD' の組を「2002/1/1〜2010/3/31」の形にする。 */
const periodLabel = (row: FormationDetailsDto): string => {
    const start = row.startDate ? formatSlashDate(row.startDate) : '';
    const end = row.endDate ? formatSlashDate(row.endDate) : '';
    return start || end ? `${start}〜${end}` : '期間不明';
};

/**
 * 改造の記録の編集。編成番号（と期間の行の id）をマトリクスパラメータで受け、
 * その期間の行の全車の記録を画面の中で足す・直す・消し、保存で 1 回だけ送る。
 */
@Component({
    selector: 'app-admin-formation-modifications',
    templateUrl: './admin-formation-modifications.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatButtonModule,
        MatFormFieldModule,
        MatProgressBarModule,
        MatSelectModule,
        AppButtonComponent,
        EmptyStateComponent,
        ModificationRowFormComponent,
    ],
})
export class AdminFormationModificationsComponent {
    readonly #destroyRef = inject(DestroyRef);
    readonly #route = inject(ActivatedRoute);
    readonly #router = inject(Router);
    readonly #notification = inject(NotificationService);
    readonly #store = inject(AdminFormationModificationsStore);
    readonly #service = inject(AdminFormationModificationsService);
    readonly #isServer = isPlatformServer(inject(PLATFORM_ID));

    protected readonly formationNumber = signal<string | null>(null);
    protected readonly formationId = signal<string | null>(null);
    /** 足す・直すフォームの状態。閉じていれば null */
    protected readonly form = signal<FormState>(null);

    protected readonly isLoading = this.#store.isLoading;
    protected readonly saving = this.#store.saving;
    protected readonly cars = this.#store.cars;
    protected readonly selected = this.#store.selected;
    protected readonly periodSelect = viewChild<MatSelect>('periodSelect');

    /** ストアの中身が、いま URL で開いている編成のものか */
    readonly #ready = computed(
        () =>
            this.#store.rowsFor() === this.formationNumber() &&
            this.formationNumber() !== null,
    );
    protected readonly view = computed(() => {
        if (!this.formationNumber()) return 'notFound';
        if (!this.#ready()) return 'loading';
        if (this.#store.loadError()) return 'error';
        return this.selected() ? 'content' : 'notFound';
    });

    protected readonly periods = computed(() =>
        this.#ready()
            ? this.#store.rows().map((r) => ({
                  formationId: r.formationId,
                  label: periodLabel(r),
              }))
            : [],
    );
    protected readonly summaryNumber = computed(
        () => this.selected()?.formationNumber ?? '',
    );
    /** 形式と会社。「10000・相鉄」 */
    protected readonly summaryNote = computed(() => {
        const row = this.selected();
        if (!row) return '';
        const agency = row.agency?.agencyName;
        return agency ? `${row.vehicleType}・${agency}` : row.vehicleType;
    });

    protected readonly displayRows = computed(() =>
        this.#store.editRows().map((row) => ({
            row,
            view: toModificationRow(row),
        })),
    );
    protected readonly editingRow = computed((): EditRow | null => {
        const form = this.form();
        if (form?.mode !== 'edit') return null;
        return this.#store.editRows().find((r) => r.key === form.key) ?? null;
    });
    protected readonly formComponent = viewChild(ModificationRowFormComponent);
    /** フォームを開いている間は保存できない（反映していない入力を黙って捨てないため） */
    protected readonly canSave = computed(
        () => this.#store.dirty() && !this.saving() && this.form() === null,
    );

    constructor() {
        this.#route.paramMap
            .pipe(takeUntilDestroyed(this.#destroyRef))
            .subscribe((paramMap) => {
                const formationNumber =
                    paramMap.get('formation_number')?.trim() || null;
                const formationId =
                    paramMap.get('formation_id')?.trim() || null;
                this.formationNumber.set(formationNumber);
                this.formationId.set(formationId);
                this.form.set(null);
                if (this.#isServer || !formationNumber) return;
                this.#load(formationNumber, formationId);
            });
    }

    /** 保存していない変更があるか（離れる前の確認が見る） */
    hasUnsavedChanges(): boolean {
        return (
            this.#store.dirty() ||
            (this.form() !== null && !!this.formComponent()?.isModified())
        );
    }

    @HostListener('window:beforeunload', ['$event'])
    protected onBeforeUnload(event: BeforeUnloadEvent): void {
        if (this.hasUnsavedChanges()) event.preventDefault();
    }

    #load(formationNumber: string, formationId: string | null): void {
        const today = railwayDateKey(new Date());
        const reuse =
            this.#store.rowsFor() === formationNumber &&
            !this.#store.loadError() &&
            !this.#store.rowsStale();
        if (reuse) {
            this.#store.select(
                selectPeriodRow(this.#store.rows(), formationId, today),
            );
            return;
        }
        this.#service.fetchRows(formationNumber).subscribe((result) => {
            if (result === 'stale') return;
            if (result === 'failed') {
                this.#notification.open('データの取得に失敗しました', 'OK');
                return;
            }
            this.#store.select(
                selectPeriodRow(this.#store.rows(), formationId, today),
            );
        });
    }

    protected reload(): void {
        const number = this.formationNumber();
        if (number) this.#load(number, this.formationId());
    }

    protected onPeriodChange(formationId: string): void {
        const number = this.formationNumber();
        if (!number) return;
        // 保存していない変更があれば、離れる前の確認（ガード）が働く
        notifyNavigationFailure(
            this.#router
                .navigate([
                    'records',
                    'formation',
                    'edit',
                    { formation_number: number, formation_id: formationId },
                ])
                .then((ok) => {
                    // 取り消されたら、選択の表示を今の期間に戻す
                    if (!ok) {
                        const select = this.periodSelect();
                        if (select) {
                            select.value = this.selected()?.formationId ?? null;
                        }
                    }
                    return ok;
                }),
            this.#notification,
        );
    }

    protected openAdd(): void {
        if (this.saving()) return;
        this.form.set({ mode: 'add' });
    }

    protected openEdit(key: string): void {
        if (this.saving()) return;
        this.form.set({ mode: 'edit', key });
    }

    protected closeForm(): void {
        this.form.set(null);
    }

    protected remove(key: string): void {
        if (this.saving()) return;
        this.#store.setEditRows(
            this.#store.editRows().filter((r) => r.key !== key),
        );
        const form = this.form();
        if (form?.mode === 'edit' && form.key === key) this.form.set(null);
    }

    protected applyForm(draft: ModificationDraft): void {
        if (this.saving()) return;
        const form = this.form();
        if (!form) return;
        const rows = this.#store.editRows();
        if (form.mode === 'edit') {
            const index = rows.findIndex((r) => r.key === form.key);
            if (index >= 0) {
                const next = [...rows];
                if (rows[index].modifiedOn === draft.modifiedOn) {
                    next[index] = { ...draft, key: form.key };
                    this.#store.setEditRows(next);
                } else {
                    next.splice(index, 1);
                    this.#store.setEditRows(
                        this.#insertSorted(next, { ...draft, key: form.key }),
                    );
                }
            }
        } else {
            this.#store.setEditRows(
                this.#insertSorted(rows, {
                    ...draft,
                    key: this.#store.nextRowKey(),
                }),
            );
        }
        this.form.set(null);
    }

    /** 段 1 の改造の経歴と同じ並び（日付の新しい順、新製時が最後）の位置に入れる。同じ日付なら後ろ */
    #insertSorted(rows: EditRow[], row: EditRow): EditRow[] {
        const at = (r: EditRow): string => r.modifiedOn ?? '';
        let index = 0;
        while (index < rows.length && at(rows[index]) >= at(row)) index++;
        return [...rows.slice(0, index), row, ...rows.slice(index)];
    }

    protected save(): void {
        if (this.saving()) return;
        this.#service.save().subscribe({
            next: (saved) => {
                if (saved) {
                    this.form.set(null);
                    this.#notification.open('改造の記録を保存しました', 'OK');
                }
            },
            error: (error: unknown) => {
                console.error(error);
                this.#notification.open(saveErrorMessage(error), 'OK');
            },
        });
    }
}
