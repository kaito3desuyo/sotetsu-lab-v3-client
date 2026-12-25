import { computed, inject } from '@angular/core';
import {
    patchState,
    signalStore,
    type,
    withComputed,
    withMethods,
    withState,
} from '@ngrx/signals';
import {
    entityConfig,
    setAllEntities,
    withEntities,
} from '@ngrx/signals/entities';
import { Observable } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { withAppDevtools } from '../core/store-features/with-app-devtools';
import { railwayDateKey } from 'src/app/core/utils/railway-day';
import { CalendarService } from '../libs/calendar/usecase/calendar.service';
import { pickTodaysSelection } from '../shared/calendar-selection/calendar-selection.util';
import { ActiveCalendarDto } from '../libs/calendar/usecase/dtos/active-calendar.dto';

const calendarConfig = entityConfig({
    entity: type<ActiveCalendarDto>(),
    selectId: (calendar) => calendar.calendarId,
});

export const TodaysCalendarListState = signalStore(
    { providedIn: 'root' },
    withEntities(calendarConfig),
    /** 取ったときの営業日（yyyy-MM-dd）。4 時をまたいで古くなったかの判定に使う */
    withState({
        fetchedDate: null as string | null,
        /** その日に有効な全ダイヤ（定期・臨時・運休日つき）の id。昇順 */
        activeCalendarIds: [] as string[],
        /** 今日運転日がある臨時ダイヤ */
        todaysSpecials: [] as ActiveCalendarDto[],
    }),
    withComputed(({ entities, todaysSpecials }) => ({
        todaysCalendarId: () => entities().at(0)?.calendarId,
        /**
         * 「今日有効なダイヤ集合」の calendarId 一覧（B7: 過去ダイヤ判定に使用）。
         * 定期ダイヤだけを格納する（臨時・運休日つきを含む組は activeCalendarIds）。
         */
        todaysCalendarIds: () =>
            entities().map((calendar) => calendar.calendarId),
        /** 今日運転日がある臨時ダイヤの id（列車に ◆ を付けるかの判定に使う） */
        todaysSpecialCalendarIds: computed(
            () =>
                new Set(
                    todaysSpecials().map((calendar) => calendar.calendarId),
                ),
        ),
        /** URL にダイヤが無いときに選ぶ組（今日の臨時がちょうど 1 つならその臨時） */
        todaysSelection: () =>
            pickTodaysSelection(
                entities().map((calendar) => calendar.calendarId),
                todaysSpecials(),
            ),
    })),
    withMethods((store) => {
        const calendarService = inject(CalendarService);

        return {
            /** 取ってある一覧が now の営業日のものか。まだ取っていなければ古いとは言わない */
            isForToday(now: Date = new Date()): boolean {
                const fetchedDate = store.fetchedDate();
                return (
                    fetchedDate === null || fetchedDate === railwayDateKey(now)
                );
            },
            /** now の営業日の一覧を取り終えたと記録する（取り直しが全部成功したあとに呼ぶ） */
            markFetched(now: Date = new Date()): void {
                patchState(store, {
                    fetchedDate: railwayDateKey(now),
                });
            },
            /**
             * recordDate: false のときは営業日を記録しない（operation・formation も取る取り直しで、
             * 全部成功してから markFetched するため）
             */
            fetch(options: { recordDate?: boolean } = {}): Observable<void> {
                const date = railwayDateKey();
                return calendarService.findManyActive({ date }).pipe(
                    tap((data) => {
                        const regulars = data.filter(
                            (calendar) => calendar.kind === 'regular',
                        );
                        patchState(
                            store,
                            setAllEntities(regulars, calendarConfig),
                            {
                                activeCalendarIds: data
                                    .map((calendar) => calendar.calendarId)
                                    .sort(),
                                todaysSpecials: data.filter(
                                    (calendar) => calendar.kind === 'special',
                                ),
                            },
                            options.recordDate === false
                                ? {}
                                : { fetchedDate: date },
                        );
                    }),
                    map(() => undefined),
                );
            },
        };
    }),
    withAppDevtools('TodaysCalendarListState'),
);
