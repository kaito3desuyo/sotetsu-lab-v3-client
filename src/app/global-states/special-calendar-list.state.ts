import { inject } from '@angular/core';
import {
    patchState,
    signalStore,
    type,
    withComputed,
    withMethods,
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
    withComputed(({ entities }) => ({
        /** 取得した順の臨時ダイヤ */
        specials: entities,
    })),
    withMethods((store) => {
        const calendarService = inject(CalendarService);

        return {
            fetch(): Observable<void> {
                return calendarService.findManySpecial().pipe(
                    tap((data) => {
                        patchState(store, setAllEntities(data, specialConfig));
                    }),
                    map(() => undefined),
                );
            },
        };
    }),
    withAppDevtools('SpecialCalendarListState'),
);
