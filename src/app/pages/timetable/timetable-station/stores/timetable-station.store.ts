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
import { format, parse } from 'date-fns';
import { minBy } from 'es-toolkit/compat';
import { RouteStationListState } from 'src/app/global-states/route-station-list.state';
import { withAppDevtools } from 'src/app/core/store-features/with-app-devtools';
import { withOfflineSnapshots } from 'src/app/core/store-features/with-offline-snapshots';
import { toServiceSeconds } from 'src/app/core/utils/railway-day';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { OperationSightingTimeCrossSectionDto } from 'src/app/libs/operation-sighting/usecase/dtos/operation-sighting-time-cross-section.dto';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { StationDetailsDto } from 'src/app/libs/station/usecase/dtos/station-details.dto';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { TripBlockWithTripsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripWithTimesDto } from 'src/app/libs/trip/usecase/dtos/trip-details.dto';
import {
    CalendarOperationScope,
    pickCalendarModeOperationList,
} from 'src/app/shared/pick-trip-operation-list.util';
import { CalendarSelection } from 'src/app/shared/calendar-selection/calendar-selection.util';
import {
    filterTripBlocksForSpecialDay,
    isTripOnSpecialDay,
    specialDayFilterOf,
} from 'src/app/shared/special-day/special-day-trips.util';
import { SpecialTripContext } from 'src/app/shared/special-trip-note/special-trip-note.util';

type StoreProps = {
    calendarId: CalendarDetailsDto['calendarId'] | null;
    /** 選んでいる臨時ダイヤ（定期なら null）。S を選ぶと、S の日の姿で列車を絞る。保存には入れない */
    specialId: string | null;
    /** 開いた定期ダイヤに結んだ臨時の運転日（◆ と、S の日に走る列車の絞り込みの元）。取れていないときは null。保存には入れない */
    specialTripContext: SpecialTripContext | null;
    stationId: StationDetailsDto['stationId'] | null;
    tripDirection: ETripDirection | null;
    calendar: CalendarDetailsDto | null;
    trips: TripWithTimesDto[];
    tripBlocks: TripBlockWithTripsDto[];
    tripClasses: TripClassDetailsDto[];
    operations: OperationDetailsDto[];
    /** 列車ごとに運用の行を選ぶ範囲（開いたダイヤと、結んだ臨時ダイヤの運用）。取れていないときは null。保存には入れない */
    operationScope: CalendarOperationScope | null;
    /**
     * G1（充当編成「不明」バグ修正）: operation-real-time と同じキー付け方に統一する。
     * 配列で保持し expectedSighting.operation.operationNumber に一致するものを
     * 都度スキャンして探す旧実装は、その nested プロパティが API レスポンスで
     * 常に requestした operationNumber と一致する保証がなく「不明」の主因だった。
     * リクエストに使った operationNumber をそのままキーにした Record にすることで
     * 取得結果と紐付けを一致させる（operation-real-time.store.ts と同一パターン）。
     */
    operationSightingTimeCrossSections: Record<
        string,
        OperationSightingTimeCrossSectionDto
    >;
    hasFetchedTimetable: boolean;
    /** 画面は出せたが、一部の取得（目撃の時刻断面）に失敗したか。知らせの帯を出す。保存には入れない */
    partialFailure: boolean;
    loadingQueue: boolean[];
};

/**
 * 圏外のために端末に保存する中身。充当編成（operationSightingTimeCrossSections）は
 * 「今日」で変わるので入れない。
 */
export type TimetableStationSnapshot = Pick<
    StoreProps,
    'calendar' | 'trips' | 'tripBlocks' | 'tripClasses' | 'operations'
>;

/** 圏外のために端末に保存する充当編成（時刻表とは別に、日付つきで保存する） */
export type TimetableStationSightingsSnapshot =
    StoreProps['operationSightingTimeCrossSections'];

const initialState: StoreProps = {
    calendarId: null,
    specialId: null,
    specialTripContext: null,
    stationId: null,
    tripDirection: null,
    calendar: null,
    trips: [],
    tripBlocks: [],
    tripClasses: [],
    operations: [],
    operationScope: null,
    operationSightingTimeCrossSections: {},
    hasFetchedTimetable: false,
    partialFailure: false,
    loadingQueue: [],
};

function sortTrips(
    trips: TripWithTimesDto[],
    tripBlocks: TripBlockWithTripsDto[],
    stationId: StationDetailsDto['stationId'] | null,
): TripWithTimesDto[] {
    return trips
        .map((o) => ({
            ...o,
            tripBlock: tripBlocks.find(
                ({ tripBlockId }) => o.tripBlockId === tripBlockId,
            ),
        }))
        .map((o) => ({
            ...o,
            tripBlock: {
                ...(o.tripBlock ?? { tripBlockId: o.tripBlockId }),
                trips: (o.tripBlock?.trips ?? []).sort((a, b) => {
                    const aTime = minBy(a.times, (o2) => o2.stopSequence);
                    const bTime = minBy(b.times, (o2) => o2.stopSequence);
                    if (!aTime || !bTime) return 0;
                    return (
                        toServiceSeconds(
                            aTime.departureDays,
                            aTime.departureTime,
                        ) -
                        toServiceSeconds(
                            bTime.departureDays,
                            bTime.departureTime,
                        )
                    );
                }),
            },
        }))
        .sort((a, b) => {
            const aStationTime = a.times.find((t) => t.stationId === stationId);
            const bStationTime = b.times.find((t) => t.stationId === stationId);
            const aDay =
                aStationTime?.departureDays ??
                aStationTime?.arrivalDays ??
                null;
            const aTime =
                aStationTime?.departureTime ??
                aStationTime?.arrivalTime ??
                null;
            const bDay =
                bStationTime?.departureDays ??
                bStationTime?.arrivalDays ??
                null;
            const bTime =
                bStationTime?.departureTime ??
                bStationTime?.arrivalTime ??
                null;

            return (
                toServiceSeconds(aDay, aTime) - toServiceSeconds(bDay, bTime)
            );
        });
}

function extractOperationIds(
    trips: TripWithTimesDto[],
    scope: CalendarOperationScope | null,
): string[] {
    return Array.from(
        new Set(
            trips
                .filter((trip) => trip.tripOperationLists?.length)
                .flatMap((trip) => {
                    const operationId = pickCalendarModeOperationList(
                        trip,
                        scope,
                    )?.operationId;
                    return operationId === undefined ? [] : [operationId];
                }),
        ),
    );
}

function generateTableData(
    trips: TripWithTimesDto[],
    stationId: StationDetailsDto['stationId'] | null,
): {
    day: number | null;
    hour: string | null;
    trips: TripWithTimesDto[];
}[] {
    const data: {
        day: number | null;
        hour: string | null;
        trips: TripWithTimesDto[];
    }[] = [];

    for (const trip of trips) {
        const stationTime = trip.times.find((t) => t.stationId === stationId);
        const day =
            stationTime?.departureDays ?? stationTime?.arrivalDays ?? null;
        const time =
            stationTime?.departureTime ?? stationTime?.arrivalTime ?? null;
        const hour = time
            ? format(parse(time, 'HH:mm:ss', new Date()), 'H')
            : null;

        const index = data.findIndex((o) => o.day === day && o.hour === hour);

        if (day && time && index !== -1) {
            data[index].trips.push(trip);
        } else if (day && time) {
            data.push({
                day,
                hour,
                trips: [trip],
            });
        } else {
            data.push({
                day: null,
                hour: '？',
                trips: [trip],
            });
        }
    }

    return data;
}

export const TimetableStationStore = signalStore(
    { providedIn: 'root' },
    withState<StoreProps>(initialState),
    withComputed(
        ({
            trips,
            tripBlocks,
            stationId,
            loadingQueue,
            operationScope,
            specialId,
            specialTripContext,
        }) => {
            // 臨時 S の日に走る列車の絞り込み。定期のときは null のまま変わらない
            const specialDayFilter = computed(() =>
                specialDayFilterOf(specialTripContext(), specialId()),
            );
            // 取得の結果（trips・tripBlocks）はそのまま持ち、表に出す分だけ絞る（S を替えても取り直さない）
            const visibleTrips = computed(() => {
                const filter = specialDayFilter();
                return filter
                    ? trips().filter((trip) => isTripOnSpecialDay(trip, filter))
                    : trips();
            });
            const visibleTripBlocks = computed(() =>
                filterTripBlocksForSpecialDay(tripBlocks(), specialDayFilter()),
            );
            return {
                /** 全駅（マスターデータ。RouteStationListState から読む） */
                stations: inject(RouteStationListState).stations,
                isLoading: computed(() => loadingQueue().length > 0),
                /** 表に出す列車（臨時 S を選んだときは S の日に走るものだけ） */
                visibleTrips,
                operationIds: computed(() =>
                    extractOperationIds(visibleTrips(), operationScope()),
                ),
                timetableData: computed(() =>
                    generateTableData(
                        sortTrips(
                            visibleTrips(),
                            visibleTripBlocks(),
                            stationId(),
                        ),
                        stationId(),
                    ),
                ),
            };
        },
    ),
    withMethods((store) => {
        // 取得の世代番号。ページを離れてすぐ戻ったとき、前のインスタンスの取得が
        // 後から終わって新しい骨組みを消さないよう、コンポーネントでなくストアで数える
        let fetchSeq = 0;

        return {
            nextFetchSeq(): number {
                return ++fetchSeq;
            },
            /** 世代を進めずに、いまの番号を返す（取り直しの途中で新しい取得が始まったかを見るため） */
            currentFetchSeq(): number {
                return fetchSeq;
            },
            isLatestFetch(seq: number): boolean {
                return seq === fetchSeq;
            },
            /** 定期ダイヤだけを選ぶ（臨時は外す） */
            setCalendarId(
                calendarId: CalendarDetailsDto['calendarId'] | null,
            ): void {
                patchState(store, { calendarId, specialId: null });
            },
            /** 親の定期ダイヤと臨時ダイヤを一度に書く */
            setCalendarSelection(selection: CalendarSelection | null): void {
                patchState(store, {
                    calendarId: selection?.calendarId ?? null,
                    specialId: selection?.specialId ?? null,
                });
            },
            setSpecialTripContext(context: SpecialTripContext | null): void {
                patchState(store, { specialTripContext: context });
            },
            setStationId(
                stationId: StationDetailsDto['stationId'] | null,
            ): void {
                patchState(store, { stationId });
            },
            setTripDirection(tripDirection: ETripDirection | null): void {
                patchState(store, { tripDirection });
            },
            setCalendar(calendar: CalendarDetailsDto | null): void {
                patchState(store, { calendar });
            },
            setTrips(trips: TripWithTimesDto[]): void {
                patchState(store, { trips });
            },
            setTripBlocks(tripBlocks: TripBlockWithTripsDto[]): void {
                patchState(store, { tripBlocks });
            },
            setTripClasses(tripClasses: TripClassDetailsDto[]): void {
                patchState(store, { tripClasses });
            },
            setOperationScope(
                operationScope: CalendarOperationScope | null,
            ): void {
                patchState(store, { operationScope });
            },
            setOperations(operations: OperationDetailsDto[]): void {
                patchState(store, { operations });
            },
            setOperationSightingTimeCrossSection(
                operationNumber: string,
                timeCrossSection: OperationSightingTimeCrossSectionDto,
            ): void {
                patchState(store, (state) => ({
                    operationSightingTimeCrossSections: {
                        ...state.operationSightingTimeCrossSections,
                        [operationNumber]: timeCrossSection,
                    },
                }));
            },
            resetOperationSightingTimeCrossSections(): void {
                patchState(store, { operationSightingTimeCrossSections: {} });
            },
            /** 一部の取得に失敗したか。取れたら false に戻す */
            setPartialFailure(partialFailure: boolean): void {
                patchState(store, { partialFailure });
            },
            /** いまの駅・ダイヤ・方向の取得が終わったか（失敗しても true）。取る前は時刻表の代わりに骨組みを出す */
            setHasFetchedTimetable(value: boolean): void {
                patchState(store, { hasFetchedTimetable: value });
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
            snapshot(): TimetableStationSnapshot {
                return {
                    calendar: store.calendar(),
                    trips: store.trips(),
                    tripBlocks: store.tripBlocks(),
                    tripClasses: store.tripClasses(),
                    operations: store.operations(),
                };
            },
            /** 保存した中身を戻す（条件の calendarId・stationId・tripDirection は今のまま） */
            restoreSnapshot(data: TimetableStationSnapshot): void {
                patchState(store, {
                    calendar: data.calendar,
                    trips: data.trips,
                    tripBlocks: data.tripBlocks,
                    tripClasses: data.tripClasses,
                    operations: data.operations,
                });
            },

            /** 圏外のために保存する充当編成を取り出す */
            snapshotOperationSightingTimeCrossSections(): TimetableStationSightingsSnapshot {
                return store.operationSightingTimeCrossSections();
            },
            /** 保存した充当編成を戻す */
            restoreOperationSightingTimeCrossSections(
                data: TimetableStationSightingsSnapshot,
            ): void {
                patchState(store, { operationSightingTimeCrossSections: data });
            },
        };
    }),
    withFeature((store) =>
        withOfflineSnapshots({
            main: {
                key: 'TimetableStation',
                select: () => store.snapshot(),
                apply: (data: TimetableStationSnapshot) =>
                    store.restoreSnapshot(data),
            },
            sightings: {
                key: 'TimetableStationSightings',
                select: () =>
                    store.snapshotOperationSightingTimeCrossSections(),
                apply: (data: TimetableStationSightingsSnapshot) =>
                    store.restoreOperationSightingTimeCrossSections(data),
            },
        }),
    ),
    withAppDevtools('TimetableStationStore'),
    withHooks({
        onInit(store) {
            // 旧版のファイル先頭の resetLoading() を引き継いだもの。fields 以外は戻さないので、今は空の loadingQueue を空にするだけ
            store.resetLoading();
        },
    }),
);
