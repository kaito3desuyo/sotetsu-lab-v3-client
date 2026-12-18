import {
    ChangeDetectionStrategy,
    Component,
    computed,
    input,
    linkedSignal,
    output,
} from '@angular/core';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { AppButtonComponent } from 'src/app/shared/app-button/app-button.component';
import { LIVERY_LABELS, toLivery } from 'src/app/pages/records/shared/livery';
import { MODIFICATION_KIND_LABELS } from 'src/app/pages/records/shared/modification-history.util';
import {
    EditCar,
    EditRow,
    liveryCandidates,
} from '../../utils/modification-edit.util';

export type ModificationDraft = Omit<EditRow, 'key'>;

/** 記録 1 行を足す・直すフォーム。画面の中の変更だけで、送るのは親の保存。 */
@Component({
    selector: 'app-modification-row-form',
    templateUrl: './modification-row-form.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        MatCheckboxModule,
        MatFormFieldModule,
        MatInputModule,
        MatSelectModule,
        AppButtonComponent,
    ],
})
export class ModificationRowFormComponent {
    /** 直す行。足すときは null */
    readonly row = input<EditRow | null>(null);
    readonly cars = input.required<EditCar[]>();
    readonly vehicleType = input.required<string>();
    /** 保存の最中は変えられない */
    readonly disabled = input<boolean>(false);

    readonly confirmed = output<ModificationDraft>();
    readonly cancelled = output<void>();

    protected readonly kindOptions = Object.entries(MODIFICATION_KIND_LABELS);

    // 入力中の値。row が変わったら、その行の値に戻る
    readonly #modifiedOn = linkedSignal<string | null>(
        () => this.row()?.modifiedOn ?? null,
    );
    readonly #kind = linkedSignal<string>(() => this.row()?.kind ?? 'livery');
    readonly #value = linkedSignal<string | null>(
        () => this.row()?.value ?? null,
    );
    readonly #description = linkedSignal<string>(
        () => this.row()?.description ?? '',
    );
    readonly #initialSelected = computed((): ReadonlySet<string> => {
        const row = this.row();
        const all = this.cars().map((c) => c.vehicleNumber);
        return new Set(!row || row.vehicles === 'all' ? all : row.vehicles);
    });
    readonly #selected = linkedSignal<ReadonlySet<string>>(() =>
        this.#initialSelected(),
    );
    /** 日付が年月日そろわない入力途中か。row が変わったら戻る */
    readonly #dateIncomplete = linkedSignal<boolean>(() => {
        this.row();
        return false;
    });

    protected readonly modifiedOn = this.#modifiedOn.asReadonly();
    protected readonly kind = this.#kind.asReadonly();
    protected readonly value = this.#value.asReadonly();
    protected readonly description = this.#description.asReadonly();

    protected readonly isLivery = computed(() => this.#kind() === 'livery');
    protected readonly liveryOptions = computed(() => {
        const candidates = liveryCandidates(this.vehicleType());
        const current = this.#value();
        const values =
            current && !candidates.includes(current)
                ? [current, ...candidates]
                : candidates;
        return values.map((v) => {
            const livery = toLivery(v);
            return { value: v, label: livery ? LIVERY_LABELS[livery] : v };
        });
    });
    protected readonly allSelected = computed(
        () => this.#selected().size === this.cars().length,
    );
    protected readonly noneSelected = computed(
        () => this.#selected().size === 0,
    );
    protected readonly canConfirm = computed(
        () =>
            !this.disabled() &&
            !this.#dateIncomplete() &&
            !this.noneSelected() &&
            (!this.isLivery() || (this.#value() ?? '') !== ''),
    );

    /** 開いた時点の値から、入力が変わっているか（親の離れる前の確認が見る） */
    readonly isModified = computed(() => {
        const row = this.row();
        const initial = this.#initialSelected();
        const selected = this.#selected();
        return (
            this.#dateIncomplete() ||
            this.#modifiedOn() !== (row?.modifiedOn ?? null) ||
            this.#kind() !== (row?.kind ?? 'livery') ||
            this.#value() !== (row?.value ?? null) ||
            this.#description() !== (row?.description ?? '') ||
            selected.size !== initial.size ||
            [...selected].some((n) => !initial.has(n))
        );
    });

    protected isChecked(vehicleNumber: string): boolean {
        return this.#selected().has(vehicleNumber);
    }

    protected onDate(event: Event): void {
        const target = event.target as HTMLInputElement;
        // 年月日がそろわないと value は '' になる。空欄（新製時）とは区別する
        this.#dateIncomplete.set(target.validity.badInput);
        const value = target.value;
        this.#modifiedOn.set(value === '' ? null : value);
    }

    protected onKind(kind: string): void {
        this.#kind.set(kind);
    }

    protected onValue(value: string): void {
        this.#value.set(value);
    }

    protected onDescription(event: Event): void {
        this.#description.set((event.target as HTMLInputElement).value);
    }

    protected onAll(checked: boolean): void {
        this.#selected.set(
            new Set(checked ? this.cars().map((c) => c.vehicleNumber) : []),
        );
    }

    protected onCar(vehicleNumber: string, checked: boolean): void {
        const next = new Set(this.#selected());
        if (checked) next.add(vehicleNumber);
        else next.delete(vehicleNumber);
        this.#selected.set(next);
    }

    protected confirm(): void {
        if (!this.canConfirm()) return;
        const kind = this.#kind();
        const description = this.#description().trim();
        const initial = this.row();
        this.confirmed.emit({
            modifiedOn: this.#modifiedOn(),
            kind,
            // 塗装以外の値は欄に出さない。種類を変えていなければ、元の値をそのまま残す
            value:
                kind === 'livery'
                    ? this.#value()
                    : initial?.kind === kind
                      ? initial.value
                      : null,
            description: description === '' ? null : description,
            vehicles: this.allSelected()
                ? 'all'
                : this.cars()
                      .map((c) => c.vehicleNumber)
                      .filter((n) => this.#selected().has(n)),
        });
    }
}
