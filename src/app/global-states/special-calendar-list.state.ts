import { inject } from '@angular/core';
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
import { CalendarService } from '../libs/calendar/usecase/calendar.service';
import { SpecialCalendarDetailsDto } from '../libs/calendar/usecase/dtos/special-calendar-details.dto';

const specialConfig = entityConfig({
    entity: type<SpecialCalendarDetailsDto>(),
    selectId: (calendar) => calendar.calendarId,
});

/** ダイヤを選ぶ欄に並べる臨時ダイヤの一覧（運用表と行路図が使う） */
export const SpecialCalendarListState = signalStore(
    { providedIn: 'root' },
    withEntities(specialConfig),
    withState({ loaded: false }),
    withComputed(({ entities }) => ({
        /** 取得した順の臨時ダイヤ */
        specials: entities,
    })),
    withMethods((store) => {
        const calendarService = inject(CalendarService);

        let requested = false;
        const fetch = (): Observable<void> =>
            calendarService.findManySpecial().pipe(
                tap((data) => {
                    patchState(store, setAllEntities(data, specialConfig), {
                        loaded: true,
                    });
                }),
                map(() => undefined),
            );
        return {
            fetch,
            /**
             * まだ取っていなければ 1 回だけ取る（列車番号の部品が何個あっても通信は 1 回）。
             * 取れなかったときは loaded が false のまま
             */
            ensureLoaded(): void {
                if (requested || store.loaded()) return;
                requested = true;
                fetch().subscribe({
                    error: () => {
                        // 取れない間は臨時か判定できないので、利用側はリンクのままにする
                    },
                });
            },
        };
    }),
    withAppDevtools('SpecialCalendarListState'),
);
