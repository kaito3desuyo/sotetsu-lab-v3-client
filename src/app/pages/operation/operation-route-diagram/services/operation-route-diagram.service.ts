import { inject, Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { map, tap } from 'rxjs/operators';
import { ServiceListState } from 'src/app/global-states/service-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { ServiceService } from 'src/app/libs/service/usecase/service.service';
import { isSameCalendarSelection } from 'src/app/shared/calendar-selection/calendar-selection.util';
import { OperationRouteDiagramStore } from '../stores/operation-route-diagram.store';
import { curateRouteDiagramStationsWithAliases } from '../utils/operation-route-diagram-curate-stations.util';

@Injectable()
export class OperationRouteDiagramService {
    readonly #serviceService = inject(ServiceService);
    readonly #operationService = inject(OperationService);
    readonly #calendarService = inject(CalendarService);
    readonly #serviceListState = inject(ServiceListState);
    readonly #store = inject(OperationRouteDiagramStore);

    /**
     * 運用の行路を取ってストアへ入れる。api は無い ID に 404 でなく 200 と空の本文（null）を返すので、
     * 取れたか（無いと分かったら false）を返す。失敗（5xx・通信の失敗）はエラーのまま流す。
     */
    fetchOperationTrips(): Observable<boolean> {
        const operationId = this.#store.operationId();
        if (operationId === null) {
            return of(false);
        }

        const selection = this.#store.selection();
        const asSpecial = selection?.specialId ?? undefined;

        return this.#operationService
            .findOneWithTrips({ operationId, asSpecial })
            .pipe(
                tap((operationTrips) => {
                    // 取っている間に運用や組が替わったら、前の組の結果で上書きしない
                    if (
                        operationId !== this.#store.operationId() ||
                        !isSameCalendarSelection(
                            selection,
                            this.#store.selection(),
                        )
                    ) {
                        return;
                    }
                    this.#store.setOperationTrips(operationTrips);
                }),
                map((operationTrips) => !!operationTrips),
            );
    }

    /** 運用のダイヤが分かってから呼ぶ（fetchOperationTrips のあと）。取れなければ前後の運用を出さないだけ */
    fetchItineraryLinks(): Observable<void> {
        const calendarId = this.#store.linkCalendarId();
        const selection = this.#store.selection();
        const operationId = this.#store.operationId();
        const asSpecial = selection?.specialId ?? undefined;

        if (!calendarId) {
            return of(undefined);
        }

        return this.#operationService
            .findManyItineraryLinks({ calendarId, asSpecial })
            .pipe(
                tap((links) => {
                    // 取っている間に運用や組が替わったら、前の組の結果で上書きしない
                    if (
                        operationId !== this.#store.operationId() ||
                        !isSameCalendarSelection(
                            selection,
                            this.#store.selection(),
                        )
                    ) {
                        return;
                    }
                    this.#store.setItineraryLinks(links);
                }),
                map(() => undefined),
            );
    }

    /**
     * 選んだ臨時ダイヤを取ってストアへ入れる。臨時を選んでいなければ special を null にして true。
     * 臨時が無い、または URL の calendar_id がその親でなければ false（api も 422 を返す組）。
     */
    fetchSpecial(): Observable<boolean> {
        const selection = this.#store.selection();
        if (!selection?.specialId) {
            this.#store.setSpecial(null);
            return of(true);
        }
        const { calendarId, specialId } = selection;

        return this.#calendarService
            .findOneSpecial({ calendarId: specialId })
            .pipe(
                map((special) => {
                    // 取っている間に選択が替わったら、古い臨時で上書きしない
                    if (
                        !isSameCalendarSelection(
                            selection,
                            this.#store.selection(),
                        )
                    ) {
                        return true;
                    }
                    const valid =
                        !!special &&
                        (special.calendarId === calendarId ||
                            special.parentCalendarIds.includes(calendarId));
                    this.#store.setSpecial(valid ? special : null);
                    return valid;
                }),
            );
    }

    fetchStations(): Observable<void> {
        const serviceId = this.#serviceListState.serviceId();

        return this.#serviceService.findOneWithStations({ serviceId }).pipe(
            tap((data) => {
                const { stations, aliases } =
                    curateRouteDiagramStationsWithAliases(data.stations);
                this.#store.setStations(stations);
                this.#store.setStationAliases(aliases);
            }),
            map(() => undefined),
        );
    }
}
