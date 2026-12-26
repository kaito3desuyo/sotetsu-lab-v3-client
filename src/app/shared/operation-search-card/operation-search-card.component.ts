import {
    ChangeDetectionStrategy,
    Component,
    computed,
    inject,
    input,
    linkedSignal,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatListModule } from '@angular/material/list';
import { MatSelectModule } from '@angular/material/select';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { EMPTY, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { DateFnsPipe } from 'src/app/core/pipes/dateFns.pipe';
import { NotificationService } from 'src/app/core/services/notification.service';
import { notifyNavigationFailure } from 'src/app/core/utils/notify-navigation-failure';
import { CalendarListState } from 'src/app/global-states/calendar-list.state';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { TodaysCalendarListState } from 'src/app/global-states/todays-calendar-list.state';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import {
    buildCalendarOptions,
    CalendarSelection,
    calendarSelectionUrlParams,
    decodeCalendarSelection,
    encodeCalendarSelection,
} from '../calendar-selection/calendar-selection.util';
import { AppButtonComponent } from '../app-button/app-button.component';
import { PanelCardComponent } from '../panel-card/panel-card.component';
import { toOperationSelectOptions } from '../operation-select-options.util';
import { LazyOptionsDirective } from 'src/app/shared/lazy-options/lazy-options.directive';

@Component({
    selector: 'app-operation-search-card',
    templateUrl: './operation-search-card.component.html',
    styleUrl: './operation-search-card.component.scss',
    changeDetection: ChangeDetectionStrategy.OnPush,
    imports: [
        RouterLink,
        RouterLinkActive,
        MatFormFieldModule,
        MatSelectModule,
        MatIconModule,
        MatListModule,
        AppButtonComponent,
        PanelCardComponent,
        NgTemplateOutlet,
        DateFnsPipe,
        LazyOptionsDirective,
    ],
})
export class OperationSearchCardComponent {
    readonly #router = inject(Router);
    readonly #notificationService = inject(NotificationService);
    readonly #operationService = inject(OperationService);

    /** 表示中のダイヤ。渡さなければ今日のダイヤ。 */
    readonly calendarId = input<CalendarDetailsDto['calendarId'] | null>(null);
    /** 表示中の臨時ダイヤ。渡せば calendarId の組として臨時を選んだ状態で始める。 */
    readonly specialId = input<string | null>(null);
    /** 表示中の運用。渡せば運用番号を選んだ状態で始める。 */
    readonly operationId = input<OperationDetailsDto['operationId'] | null>(
        null,
    );

    readonly calendars = inject(CalendarListState).calendars;
    readonly #specials = inject(SpecialCalendarListState).specials;
    readonly #todaysCalendarId = inject(TodaysCalendarListState)
        .todaysCalendarId;

    /** 今日の定期ダイヤ（今日の臨時があっても、臨時でなく定期で開く） */
    readonly #todaysSelection = computed(() => {
        const calendarId = this.#todaysCalendarId();
        return calendarId ? { calendarId, specialId: null } : null;
    });

    /** 欄の並び。`mat-select` の値は `encodeCalendarSelection` の文字列 */
    readonly options = computed(() =>
        buildCalendarOptions(this.calendars(), this.#specials()),
    );

    readonly selection = linkedSignal<CalendarSelection | null>(() => {
        const calendarId = this.calendarId();
        return calendarId
            ? { calendarId, specialId: this.specialId() }
            : this.#todaysSelection();
    });
    readonly selectedCalendarId = computed(
        () => this.selection()?.calendarId ?? null,
    );
    readonly selectedValue = computed(() => {
        const selection = this.selection();
        return selection ? encodeCalendarSelection(selection) : null;
    });
    readonly selectedOperationId = linkedSignal(() => this.operationId());

    /** 選んでいるダイヤ。選択肢を作る前（lazy-options）の select の表示に使う。 */
    readonly selectedOption = computed(() =>
        this.options().find((option) => option.value === this.selectedValue()),
    );

    /** 選んだダイヤの運用（休車の 100 を除き、番号順）。 */
    readonly operations = toSignal(
        toObservable(this.selection).pipe(
            switchMap((selection) =>
                selection
                    ? this.#operationService
                          .findManyByCalendarId({
                              calendarId: selection.calendarId,
                              asSpecial: selection.specialId ?? undefined,
                          })
                          .pipe(catchError(() => EMPTY))
                    : of([]),
            ),
            map(toOperationSelectOptions),
        ),
        { initialValue: [] },
    );

    /** 値は `encodeCalendarSelection` の文字列（定期は calendarId のまま） */
    selectCalendar(value: string): void {
        const selection = decodeCalendarSelection(value);
        if (!selection) return;
        this.selection.set(selection);
        this.selectedOperationId.set(null);
    }

    selectOperation(operationId: OperationDetailsDto['operationId']): void {
        this.selectedOperationId.set(operationId);
    }

    /** 運用番号まで選んでいれば運用行路図、ダイヤだけなら運用表へ移る。 */
    submit(): void {
        const operationId = this.selectedOperationId();
        const selection = this.selection();
        if (!selection) return;
        const calendarParams = calendarSelectionUrlParams(selection);
        // 行路図は運用でダイヤが決まるので、臨時のときだけ組を付ける（定期は運用だけ）
        const navigation = operationId
            ? this.#router.navigate([
                  '/operation/route-diagram',
                  selection.specialId
                      ? { operation_id: operationId, ...calendarParams }
                      : { operation_id: operationId },
              ])
            : this.#router.navigate(['/operation/table', calendarParams]);
        notifyNavigationFailure(navigation, this.#notificationService);
    }
}
