import { computed, inject } from '@angular/core';
import {
    patchState,
    signalStore,
    withComputed,
    withFeature,
    withHooks,
    withMethods,
    withState,
} from '@ngrx/signals';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { withOfflineSnapshots } from 'src/app/core/store-features/with-offline-snapshots';
import { withSettingsStorage } from 'src/app/core/store-features/with-settings-storage';
import { generateOperationSortNumber } from 'src/app/core/utils/generate-operation-sort-number';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationItineraryLinkDto } from 'src/app/libs/operation/usecase/dtos/operation-itinerary-link.dto';
import { OperationTripsDto } from 'src/app/libs/operation/usecase/dtos/operation-trips.dto';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { CalendarSelection } from 'src/app/shared/calendar-selection/calendar-selection.util';
import { normalizeGroupNames } from 'src/app/shared/operation-group.util';

type StoreProps = {
    calendarId: string | null;
    specialId: string | null;
    calendar: CalendarDetailsDto | null;
    special: SpecialCalendarDetailsDto | null;
    operationTrips: OperationTripsDto[];
    itineraryLinks: OperationItineraryLinkDto[];
    tripClasses: TripClassDetailsDto[];
    selectedGroupNames: string[];
    hasFetchedOperationTrips: boolean;
    loadingQueue: boolean[];
    /**
     * `operationTrips` が、サーバーが描いた分だけ（5 枚目からの運用の列車は削ってある）か。
     * 全量が届く（setOperationTrips・restoreSnapshot）と false に戻る。
     */
    isPartial: boolean;
};

/**
 * 圏外のために端末に保存する中身。条件（calendarId・specialId）と画面の設定（運用群）は入れない。
 */
export type OperationTableSnapshot = Pick<
    StoreProps,
    'calendar' | 'special' | 'operationTrips' | 'itineraryLinks' | 'tripClasses'
>;

const initialState: StoreProps = {
    calendarId: null,
    specialId: null,
    calendar: null,
    special: null,
    operationTrips: [],
    itineraryLinks: [],
    tripClasses: [],
    selectedGroupNames: [],
    hasFetchedOperationTrips: false,
    loadingQueue: [],
    isPartial: false,
};

export const OperationTableStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(({ operationTrips, selectedGroupNames, loadingQueue }) => ({
        /** 運用番号の順に並べた運用（state の operationTrips は取得した順のまま） */
        sortedOperationTrips: computed(() =>
            [...operationTrips()].sort(
                (a, b) =>
                    Number(
                        generateOperationSortNumber(
                            a.operation.operationNumber,
                        ),
                    ) -
                    Number(
                        generateOperationSortNumber(
                            b.operation.operationNumber,
                        ),
                    ),
            ),
        ),
        // 2026-10-06 より前に保存した群名（「3G群」など）は今の名前に置き換える
        normalizedSelectedGroupNames: computed(() =>
            normalizeGroupNames(selectedGroupNames()),
        ),
        isLoading: computed(() => loadingQueue().length > 0),
        /** 全駅（マスターデータ。RouteStationListState から読む） */
        stations: inject(RouteStationListState).stations,
    })),
    withMethods((store) => {
        // 取得の世代番号。ページを離れてすぐ戻ったとき、前のインスタンスの取得が
        // 後から終わって新しい骨組みを消さないよう、コンポーネントでなくストアで数える
        let fetchSeq = 0;

        return {
            nextFetchSeq(): number {
                return ++fetchSeq;
            },
            isLatestFetch(seq: number): boolean {
                return seq === fetchSeq;
            },
            setCalendarId(calendarId: string | null): void {
                patchState(store, { calendarId, specialId: null });
            },
            /** 組を替えるときは、前の臨時を題名や要約に残さないよう special を null にする */
            setCalendarSelection(selection: CalendarSelection | null): void {
                const calendarId = selection?.calendarId ?? null;
                const specialId = selection?.specialId ?? null;
                patchState(store, (state) =>
                    state.calendarId === calendarId &&
                    state.specialId === specialId
                        ? { calendarId, specialId }
                        : { calendarId, specialId, special: null },
                );
            },
            setSpecial(special: SpecialCalendarDetailsDto | null): void {
                patchState(store, { special });
            },
            setCalendar(calendar: CalendarDetailsDto | null): void {
                patchState(store, { calendar });
            },
            /** 全量を入れる。削った配列で描いていた状態も終わる */
            setOperationTrips(operationTrips: OperationTripsDto[]): void {
                patchState(store, { operationTrips, isPartial: false });
            },
            /** サーバーが描いた分だけ（5 枚目からの列車は削ってある）を入れる。全量が届くまで isPartial が true */
            setPartialOperationTrips(
                operationTrips: OperationTripsDto[],
            ): void {
                patchState(store, { operationTrips, isPartial: true });
            },
            setItineraryLinks(
                itineraryLinks: OperationItineraryLinkDto[],
            ): void {
                patchState(store, { itineraryLinks });
            },
            setTripClasses(tripClasses: TripClassDetailsDto[]): void {
                patchState(store, { tripClasses });
            },
            setSelectedGroupNames(groupNames: string[]): void {
                patchState(store, { selectedGroupNames: groupNames });
            },
            /** いまの calendar_id の取得が終わったか（失敗しても true）。取る前は一覧の代わりに骨組みを出す */
            setHasFetchedOperationTrips(value: boolean): void {
                patchState(store, { hasFetchedOperationTrips: value });
            },
            enableLoading(): void {
                patchState(store, (state) => ({
                    loadingQueue: state.loadingQueue.concat(true),
                }));
            },
            disableLoading(): void {
                patchState(store, (state) => ({
                    loadingQueue: state.loadingQueue.slice(1),
                }));
            },
            resetLoading(): void {
                patchState(store, { loadingQueue: [] });
            },
            /** 圏外のために保存する中身を取り出す */
            snapshot(): OperationTableSnapshot {
                return {
                    calendar: store.calendar(),
                    special: store.special(),
                    operationTrips: store.operationTrips(),
                    itineraryLinks: store.itineraryLinks(),
                    tripClasses: store.tripClasses(),
                };
            },
            /** 保存した中身を戻す（条件の calendarId・specialId と運用群は今のまま） */
            restoreSnapshot(data: OperationTableSnapshot): void {
                patchState(store, {
                    calendar: data.calendar,
                    // 臨時を持たない古い保存でも null にして戻す
                    special: data.special ?? null,
                    operationTrips: data.operationTrips,
                    isPartial: false,
                    // つながりを持たない古い保存でも空にして戻す
                    itineraryLinks: data.itineraryLinks ?? [],
                    tripClasses: data.tripClasses,
                });
            },
        };
    }),
    // B4: リアルタイム運用情報ページ（OperationRealTimeStore）とは独立した永続化キー。
    // 保存するのは運用群の選択だけ（全部保存すると列車データ（数 MB）まで書き、前のダイヤへ戻ってしまう）。
    // ページの中身は取得に失敗したときだけ OfflineSnapshots から戻す
    withSettingsStorage<StoreProps>({
        key: 'OperationTableStore',
        fields: ['selectedGroupNames'],
    }),
    withFeature((store) =>
        withOfflineSnapshots({
            main: {
                key: 'OperationTable',
                select: () => store.snapshot(),
                apply: (data: OperationTableSnapshot) =>
                    store.restoreSnapshot(data),
            },
        }),
    ),
    withAppDevtools('OperationTableStore'),
    withHooks({
        onInit(store) {
            // 旧版のファイル先頭の resetLoading() を引き継いだもの。fields 以外は戻さないので、今は空の loadingQueue を空にするだけ
            store.resetLoading();
        },
    }),
);
