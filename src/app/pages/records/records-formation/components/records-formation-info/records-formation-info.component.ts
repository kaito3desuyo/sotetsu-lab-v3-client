import {
    ChangeDetectionStrategy,
    Component,
    afterNextRender,
    computed,
    inject,
    input,
    signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { UserState } from 'src/app/global-states/user.state';
import { FormationTrainComponent } from '../formation-train/formation-train.component';
import { formatPeriodRange } from '../../utils/formation-display.util';
import {
    buildModificationHistory,
    toModificationRow,
    VehicleModifications,
} from '../../../shared/modification-history.util';
import {
    changedCars,
    FormationPeriod,
    periodAt,
} from '../../utils/formation-periods.util';

/**
 * 編成の情報のカード。今見ている月の組成（車両の絵）、組み換えの履歴（期間が 2 つ以上のときのみ）、
 * 改造の経歴（記録があるときのみ）を出す。
 */
@Component({
    selector: 'app-records-formation-info',
    templateUrl: './records-formation-info.component.html',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [FormationTrainComponent, RouterLink],
    host: { class: 'tw-block' },
})
export class RecordsFormationInfoComponent {
    /** 新しい期間から順 */
    readonly periods = input.required<readonly FormationPeriod[]>();
    readonly modifications = input<VehicleModifications>({});
    /** 組成を決める日（今見ている月の最終日。今の月なら今日）。'YYYY-MM-DD' */
    readonly referenceDate = input.required<string>();

    /** 編成番号。改造の記録を編集するリンクの行き先に使う */
    readonly formationNumber = input<string | null>(null);

    readonly #userState = inject(UserState);

    /**
     * 編集のリンクを出すか。サーバーでは利用者が分からないので、ハイドレーションの後に
     * ブラウザで決める（サーバーとブラウザの最初の DOM を同じにする）。
     * その後はログイン・ログアウトに追随する。
     */
    readonly #hydrated = signal(false);
    protected readonly canEdit = computed(
        () => this.#hydrated() && this.#userState.isManager(),
    );

    constructor() {
        afterNextRender(() => this.#hydrated.set(true));
    }

    protected readonly current = computed(() =>
        periodAt([...this.periods()], this.referenceDate()),
    );

    /** 編集ページへのリンク。今の期間の id が分かれば、その期間を開く */
    protected readonly editLink = computed(() => {
        const number = this.formationNumber();
        if (!number) return null;
        const formationId = this.current()?.formationId;
        return [
            '/records',
            'formation',
            'edit',
            formationId
                ? { formation_number: number, formation_id: formationId }
                : { formation_number: number },
        ];
    });

    protected readonly history = computed(() => {
        const periods = [...this.periods()];
        if (periods.length < 2) return [];
        return periods.map((period, index) => ({
            range: formatPeriodRange(period),
            carCount: period.cars.length,
            cars: period.cars,
            changed: changedCars(periods, index),
        }));
    });

    protected readonly modificationRows = computed(() => {
        const current = this.current();
        return current
            ? buildModificationHistory(current.cars, this.modifications()).map(
                  toModificationRow,
              )
            : [];
    });
}
