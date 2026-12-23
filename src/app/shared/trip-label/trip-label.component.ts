import {
    ChangeDetectionStrategy,
    Component,
    afterNextRender,
    computed,
    effect,
    inject,
    input,
    output,
    signal,
} from '@angular/core';
import { MatMenuModule } from '@angular/material/menu';
import { RouterLink } from '@angular/router';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { UserState } from 'src/app/global-states/user.state';
import { editTripCommands } from '../trip-edit/trip-edit-commands';
import { toAccessibleNumber } from '../accessible-number.util';
import { omitNullishParams } from '../url-params/url-param';
import { TripClassChipComponent } from '../trip-class-chip/trip-class-chip.component';

interface TripLabelEdit {
    trip: { calendarId: string | null; tripBlockId: string };
    selected: { calendarId: string; isSpecial: boolean };
}

/** ホストが毎回新しいオブジェクトを渡しても、中身が同じなら等しいとみなす */
function isSameTripLabelEdit(
    a: TripLabelEdit | null | undefined,
    b: TripLabelEdit | null | undefined,
): boolean {
    if (!a || !b) return a === b;
    return (
        a.trip.calendarId === b.trip.calendarId &&
        a.trip.tripBlockId === b.trip.tripBlockId &&
        a.selected.calendarId === b.selected.calendarId &&
        a.selected.isSpecial === b.selected.isSpecial
    );
}

/**
 * 「種別 列車番号」の共通部品（ユーザー指示 2026-10-05）。
 *
 * 種別は塗りチップ、列車番号はチップの外（2026-08-22 の決まり）。
 * **列車番号だけが全線時刻表（その列車の運行を選んだ状態）へのリンク**で、下線を引いて
 * リンクだと分かるようにする。種別チップはリンクにしない。link が無いときは下線の無い文字。
 * 列車番号の字の大きさ・太さ・色は置き場所に合わせるので、ホストに付けたクラスを引き継ぐ。
 */
@Component({
    selector: 'app-trip-label',
    template: `
        <app-trip-class-chip
            [size]="chipSize()"
            [label]="tripClassName()"
            [color]="tripClassColor()"
        ></app-trip-class-chip>
        @if (safeLink(); as link) {
            @if (editLink(); as editTo) {
                <button
                    type="button"
                    data-trip-number
                    class="app-hit-area tw-cursor-pointer tw-tabular-nums tw-underline tw-underline-offset-2 [background:none] [border:0] [color:inherit] [font:inherit] [padding:0]"
                    [attr.aria-label]="accessibleName()"
                    [matMenuTriggerFor]="menu"
                >
                    {{ tripNumber() }}
                </button>
                <mat-menu #menu="matMenu">
                    <a
                        mat-menu-item
                        [routerLink]="link"
                        (click)="linkClicked.emit()"
                        >全線時刻表で見る</a
                    >
                    <a
                        mat-menu-item
                        [routerLink]="editTo"
                        (click)="linkClicked.emit()"
                        >編集する</a
                    >
                </mat-menu>
            } @else {
                <a
                    data-trip-number
                    class="app-hit-area tw-tabular-nums tw-underline tw-underline-offset-2 [color:inherit]"
                    [routerLink]="link"
                    [attr.aria-label]="accessibleName()"
                    (click)="linkClicked.emit()"
                    >{{ tripNumber() }}</a
                >
            }
        } @else {
            <span data-trip-number class="tw-tabular-nums">{{
                tripNumber()
            }}</span>
        }
    `,
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [MatMenuModule, RouterLink, TripClassChipComponent],
    host: {
        class: 'tw-inline-flex tw-items-center tw-gap-1 tw-whitespace-nowrap',
    },
})
export class TripLabelComponent {
    readonly tripClassName = input<string | null | undefined>();
    readonly tripClassColor = input<string | null | undefined>();
    readonly tripNumber = input<string | null | undefined>();
    /** 全線時刻表への routerLink（例 ['/timetable/all-line', { calendar_id, trip_direction, trip_block_id }]） */
    readonly link = input<readonly unknown[] | null | undefined>();
    /** undefined の値は "undefined" と書かれ 404 になるので、落としてから渡す */
    protected readonly safeLink = computed(() => {
        const link = this.link();
        return link ? omitNullishParams(link) : null;
    });
    protected readonly accessibleName = computed(() =>
        toAccessibleNumber('列車', this.tripNumber() ?? ''),
    );
    /**
     * 編集の権限がある人にだけ、列車番号を押すとメニュー（全線時刻表で見る・編集する）を出す。
     * 渡さなければ（権限が無くても）今のリンクのまま。
     */
    readonly edit = input<TripLabelEdit | null | undefined>();
    /**
     * edit の中身が同じなら等しいとみなす。ホストがテンプレートで毎回新しいオブジェクトを渡しても、
     * effect と editLink（routerLink）を組み直さない（input には equal を付けられないので computed で挟む）
     */
    readonly #editValue = computed(() => this.edit(), {
        equal: isSameTripLabelEdit,
    });
    readonly #canEdit = inject(UserState).canEditTimetable;
    readonly #specialList = inject(SpecialCalendarListState);
    /** 臨時ダイヤの id。一覧が届いていない間は null（臨時か判定できないので、メニューを出さずリンクのままにする） */
    readonly #specialIds = computed<ReadonlySet<string> | null>(() =>
        this.#specialList.loaded()
            ? new Set(this.#specialList.specials().map((s) => s.calendarId))
            : null,
    );
    protected readonly editLink = computed(() => {
        const edit = this.#editValue();
        const specialIds = this.#specialIds();
        return edit && this.#hydrated() && this.#canEdit() && specialIds
            ? editTripCommands(edit.trip, edit.selected, specialIds)
            : null; // 列車のダイヤが null のときも null（今の <a> のまま）
    });

    /**
     * ハイドレーションが終わったか。サーバーは権限が無いので `<a>` を描く。ブラウザの編集者が
     * 最初の描画からボタンにすると、サーバーの HTML と食い違うので、最初の描画は必ず `<a>` にする
     */
    readonly #hydrated = signal(false);

    constructor() {
        afterNextRender(() => this.#hydrated.set(true));
        // 編集できる人で、edit が渡されたときだけ臨時ダイヤの一覧を取る（ゲストと SSR では取らない）
        effect(() => {
            if (this.#canEdit() && this.#editValue()) {
                this.#specialList.ensureLoaded();
            }
        });
    }
    readonly chipSize = input<'sm' | 'md'>('md');

    /** 列車番号のリンクを押したとき（情報パネルを閉じる等、親で処理を挟む用） */
    readonly linkClicked = output<void>();
}
