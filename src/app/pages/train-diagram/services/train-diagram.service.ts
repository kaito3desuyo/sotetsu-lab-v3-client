import { inject, Injectable } from '@angular/core';
import { lastValueFrom, Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { calendarCacheTag } from 'src/app/core/ssr/cache-control';
import { SsrResponse } from 'src/app/core/ssr/ssr-response';
import { SpecialCalendarListState } from 'src/app/global-states/special-calendar-list.state';
import { ServiceListState } from 'src/app/global-states/service-list.state';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { OperationSightingService } from 'src/app/libs/operation-sighting/usecase/operation-sighting.service';
import { ServiceService } from 'src/app/libs/service/usecase/service.service';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import {
    TRIP_BLOCK_TIMELINE_FIELDS,
    TripBlockFields,
} from 'src/app/libs/trip-block/usecase/trip-block-fields';
import { TripBlockDetailsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import {
    filterTripBlocksForSpecialDay,
    findSpecialOfCalendar,
    SpecialDayFilter,
    specialDayFilterFromList,
} from 'src/app/shared/special-day/special-day-trips.util';
import { attachTripClasses } from 'src/app/shared/attach-trip-classes.util';
import { TrainDiagramStore } from '../stores/train-diagram.store';

/**
 * 日付モードで取る項目。列車の calendarId（臨時の列車を見分ける）を足す。
 * ダイヤで開くときは TRIP_BLOCK_TIMELINE_FIELDS のまま
 */
const DATE_MODE_TRIP_BLOCK_FIELDS: TripBlockFields = {
    ...TRIP_BLOCK_TIMELINE_FIELDS,
    trip: [...TRIP_BLOCK_TIMELINE_FIELDS['trip'], 'calendarId'],
};

/** 取った運行ブロックを、キーが tripDirection の組にする（日付モードの取得は上下をまとめて返す） */
function groupBlocksByDirection(
    blocks: TripBlockDetailsDto[],
): Record<number, TripBlockDetailsDto[]> {
    const grouped: Record<number, TripBlockDetailsDto[]> = { 0: [], 1: [] };
    for (const block of blocks) {
        const direction = block.trips?.[0]?.tripDirection;
        if (direction === undefined) continue;
        (grouped[direction] ??= []).push(block);
    }
    return grouped;
}

export interface TrainDiagramFetchFlags {
    /** 列車を取り直すか（ダイヤが変わった・初回・骨組みのまま） */
    refetchTripBlocks: boolean;
    /** この訪問での初回の取得か（種別と路線網の駅を取る） */
    firstLoad: boolean;
    /** 取得がすべて成功したあと（骨組みを消す前）に呼ぶ */
    onLoaded: () => void;
    /** 取得を始めたダイヤが無いと分かったとき（古い取得の結果では呼ばない） */
    onCalendarMissing: () => void;
}

@Injectable()
export class TrainDiagramService {
    readonly #store = inject(TrainDiagramStore);
    readonly #serviceService = inject(ServiceService);
    readonly #serviceListState = inject(ServiceListState);
    readonly #tripClassService = inject(TripClassService);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #calendarService = inject(CalendarService);
    readonly #operationService = inject(OperationService);
    readonly #operationSightingService = inject(OperationSightingService);
    readonly #ssrResponse = inject(SsrResponse);
    readonly #specialCalendarListState = inject(SpecialCalendarListState);

    /**
     * 臨時 S を選んでいるときの、S の日に走る列車の絞り込み。
     * 臨時の一覧が取れていないとき、S が一覧に無いときは null（親の定期の姿で描く。無いことは fetchCalendar が知らせる）
     */
    #specialDayFilter(): SpecialDayFilter | null {
        const calendarId = this.#store.calendarId();
        const specialId = this.#store.specialId();
        if (!calendarId || !specialId) return null;
        if (!this.#specialCalendarListState.loaded()) return null;
        return specialDayFilterFromList(
            this.#specialCalendarListState.specials(),
            calendarId,
            specialId,
        );
    }

    fetchTripClasses(): Observable<void> {
        return this.#tripClassService.findMany({}).pipe(
            tap((data) => {
                this.#store.setTripClasses(data);
            }),
            map(() => undefined),
        );
    }

    /**
     * ダイヤがあるかを確かめる（URL の calendar_id が実在するか）。api は無い ID に 404 でなく
     * 200 と空の本文（null）を返すので、無いと分かったら false を返す。失敗（5xx・通信の失敗）はエラーのまま流す。
     */
    fetchCalendar(): Observable<boolean> {
        const calendarId = this.#store.calendarId();
        const specialId = this.#store.specialId();

        // 日付モードは、ダイヤが無いのではなく、その日に有効なダイヤが無いだけ（空の図を出す）
        if (!calendarId) {
            return of(true);
        }

        // 臨時の一覧が取れているのに S が無い（親に calendar_id も無い）ときは、無いダイヤとして扱う
        const specialMissing =
            !!specialId &&
            this.#specialCalendarListState.loaded() &&
            !findSpecialOfCalendar(
                this.#specialCalendarListState.specials(),
                calendarId,
                specialId,
            );

        return this.#calendarService
            .findOne({ calendarId })
            .pipe(
                map(
                    (calendar) =>
                        calendar !== null &&
                        calendar !== undefined &&
                        !specialMissing,
                ),
            );
    }

    /** seq は、この取得を始めたときの世代（古い応答でストアを書き換えないために日付モードが使う） */
    fetchTripBlocks(
        seq: number = this.#store.currentFetchSeq(),
    ): Observable<void> {
        const calendarId = this.#store.calendarId();
        const date = this.#store.date();

        if (!calendarId && date) {
            return this.#fetchTripBlocksByDate(date, seq);
        }

        if (!calendarId) {
            this.#store.setTripBlocksByDirection({});
            return of(undefined);
        }

        // 臨時 S を選んだときだけ、臨時込みで取って S の日の列車に絞る（列車の calendarId で見分ける）
        const filter = this.#specialDayFilter();
        return this.#tripBlockService
            .findManyByCalendarId(
                filter
                    ? {
                          calendarId,
                          fields: DATE_MODE_TRIP_BLOCK_FIELDS,
                          includeSpecials: true,
                      }
                    : { calendarId, fields: TRIP_BLOCK_TIMELINE_FIELDS },
            )
            .pipe(
                tap((data) => {
                    const filtered = filter
                        ? Object.fromEntries(
                              Object.entries(data).map(
                                  ([direction, blocks]) => [
                                      direction,
                                      filterTripBlocksForSpecialDay(
                                          blocks,
                                          filter,
                                      ),
                                  ],
                              ),
                          )
                        : data;
                    this.#store.setTripBlocksByDirection(
                        attachTripClasses(filtered, this.#store.tripClasses()),
                    );
                }),
                map(() => undefined),
            );
    }

    /**
     * 日付モード。その日に有効なダイヤ（定期・運休日つき・臨時）を全部取り、その列車をまとめて取る。
     * CDN のタグは、その日に有効なダイヤ全部の calendar:<id>（どれが書き換わってもページを捨てる）
     */
    #fetchTripBlocksByDate(date: string, seq: number): Observable<void> {
        return this.#calendarService.findManyActive({ date }).pipe(
            switchMap((calendars) =>
                this.#tripBlockService
                    .findManyByCalendarIds({
                        calendarIds: calendars.map(
                            (calendar) => calendar.calendarId,
                        ),
                        fields: DATE_MODE_TRIP_BLOCK_FIELDS,
                    })
                    .pipe(map((blocks) => ({ calendars, blocks }))),
            ),
            // 両方そろってから一緒に書く。日付を素早く変えたとき、古い応答で新しい図を上書きせず、
            // ダイヤと列車が別の日のものにならないようにする
            tap(({ calendars, blocks }) => {
                if (!this.#store.isLatestFetch(seq)) return;
                this.#store.setActiveCalendars(calendars);
                this.#store.setTripBlocksByDirection(
                    attachTripClasses(
                        groupBlocksByDirection(blocks),
                        this.#store.tripClasses(),
                    ),
                );
                this.#ssrResponse.addCacheTags(
                    calendars.map((calendar) =>
                        calendarCacheTag(calendar.calendarId),
                    ),
                );
            }),
            map(() => undefined),
        );
    }

    /**
     * 車両の前後の運用（運用表・行路図と同じ口）を取る。
     * 入出庫の端を □ で描くためだけに使うので、取れなくても空として扱い（今の △○ のまま）、図は止めない。
     * 取れなかったことは failed で返す（呼び出し側が、劣化した中身を圏外用に保存しないため）。
     */
    fetchItineraryLinks(
        seq: number = this.#store.currentFetchSeq(),
    ): Observable<{ failed: boolean }> {
        const calendarId = this.#store.calendarId();
        const date = this.#store.date();

        const specialId = this.#store.specialId();
        const query = calendarId
            ? { calendarId, ...(specialId ? { asSpecial: specialId } : {}) }
            : date
              ? { date }
              : null;
        if (!query) {
            this.#store.setItineraryLinks([]);
            return of({ failed: false });
        }

        return this.#operationService.findManyItineraryLinks(query).pipe(
            tap((links) => {
                // 日付を素早く変えたとき、古い日の応答で新しい日のつながりを上書きしない
                if (!this.#store.isLatestFetch(seq)) return;
                this.#store.setItineraryLinks(links);
            }),
            map(() => ({ failed: false })),
            catchError(() => {
                if (this.#store.isLatestFetch(seq)) {
                    this.#store.setItineraryLinks([]);
                }
                return of({ failed: true });
            }),
        );
    }

    /**
     * 列車の運用の行を選ぶ範囲（見ているダイヤの運用の id）を取る。
     * ダイヤで開いたときはそのダイヤの運用、日付モードはその日に有効な運用。
     * 取れなくても空として扱い（先頭の行を使う）、図は止めない。
     */
    fetchOperationIds(
        seq: number = this.#store.currentFetchSeq(),
    ): Observable<void> {
        const calendarId = this.#store.calendarId();
        const date = this.#store.date();

        const specialId = this.#store.specialId();
        const operations$ = calendarId
            ? this.#operationService.findManyByCalendarId({
                  calendarId,
                  ...(specialId ? { asSpecial: specialId } : {}),
              })
            : date
              ? this.#operationService.findManyActive({ date })
              : null;
        if (!operations$) {
            this.#store.setOperationIds([]);
            return of(undefined);
        }

        return operations$.pipe(
            tap((operations) => {
                if (!this.#store.isLatestFetch(seq)) return;
                this.#store.setOperationIds(
                    operations.map((o) => o.operationId),
                );
            }),
            map(() => undefined),
            catchError(() => {
                if (this.#store.isLatestFetch(seq)) {
                    this.#store.setOperationIds([]);
                }
                return of(undefined);
            }),
        );
    }

    /**
     * 網羅駅（全線時刻表と同一の並び順）を取得する。
     * 単一路線ではなくサービス全体の駅を取得するため、serviceId は変わらず
     * ダイヤ・路線絞り込みが変わっても再取得は不要（初回のみ呼び出せばよい）。
     * 駅軸（stationAxis）自体は store 側で選択路線・取得済み tripBlocks から導出される。
     */
    fetchNetworkStations(): Observable<void> {
        const serviceId = this.#serviceListState.serviceId();

        return this.#serviceService.findOneWithStations({ serviceId }).pipe(
            tap((data) => {
                this.#store.setNetworkStations(data.stations);
            }),
            map(() => undefined),
        );
    }

    /**
     * タップで選択された列車の充当編成（目撃クロスセクション由来）を取得する。
     * 今日有効なダイヤ表示時のみ呼び出し側（コンポーネント）が呼ぶ。
     */
    fetchOperationSightingTimeCrossSection(
        operationNumber: string,
    ): Observable<void> {
        return this.#operationSightingService
            .findOneTimeCrossSectionByOperationNumber({ operationNumber })
            .pipe(
                tap((data) => {
                    if (!data) {
                        return;
                    }
                    this.#store.setOperationSightingTimeCrossSection(
                        operationNumber,
                        data,
                    );
                }),
                map(() => undefined),
            );
    }

    /**
     * 列車・ダイヤ・路線網の駅を順に取り、ストアへ入れる。失敗したら圏外用に保存した中身を戻す。
     * 初回かどうか（firstLoad）と、取れたあと・ダイヤが無いと分かったときの後始末は、
     * 訪問ごとの状態を持つ component が渡す。
     */
    async fetchData(flags: TrainDiagramFetchFlags): Promise<void> {
        // 路線・方向だけの取得は世代を進めず、骨組みにも触らない（図を出したまま）
        const seq = flags.refetchTripBlocks
            ? this.#store.nextFetchSeq()
            : this.#store.currentFetchSeq();
        const date = this.#store.date();
        const conditions = {
            calendarId: this.#store.calendarId(),
            // 日付モードだけ日付を足す（ダイヤで開くときの保存の鍵は今までどおり）
            ...(this.#store.calendarId() || !date ? {} : { date }),
            // 臨時を選んだときだけ足す（定期の保存の鍵は今までどおり）
            ...(this.#store.specialId()
                ? { specialId: this.#store.specialId() }
                : {}),
            routeIds: [...this.#store.selectedRouteIds()].sort().join(','),
        };
        this.#store.enableLoading();
        if (flags.refetchTripBlocks) {
            this.#store.setHasFetchedTrainDiagram(false);
        }

        // フェッチ失敗（reject）時にも loadingQueue を必ず戻す
        // （finally が無いと isLoading が true のまま回復不能になる）
        try {
            // 運行は種別を貼り付けるので種別の後。路線網の駅はどちらにも依存しないので並行に取る
            const firstLoad = flags.firstLoad;
            let hasFetchedItineraryLinks = true;
            // api は無いダイヤに 404 でなく 200 と空の本文（null）を返す。取れて「無い」と分かったときだけ true
            let calendarMissing = false;
            const fetchTripBlocks = async (): Promise<void> => {
                if (firstLoad) {
                    await lastValueFrom(this.fetchTripClasses());
                }
                if (flags.refetchTripBlocks) {
                    // 失敗を決める前に両方の終わりを待つ（遅れて届いた成功が、戻した中身を上書きしないように）
                    const results = await Promise.allSettled([
                        lastValueFrom(this.fetchTripBlocks(seq)),
                        // □ の判定用。取れなくても空として扱うので図は止めない
                        lastValueFrom(this.fetchItineraryLinks(seq)),
                        // ダイヤの存在の確認。失敗は図の失敗にせず、無いと分かったときだけ使う
                        lastValueFrom(this.fetchCalendar()),
                        // 列車の運用の行を選ぶ範囲。取れなくても先頭の行を使うので、失敗は無視する
                        lastValueFrom(this.fetchOperationIds(seq)),
                    ]);
                    const calendarResult = results[2];
                    calendarMissing =
                        calendarResult.status === 'fulfilled' &&
                        calendarResult.value === false;
                    const rejected = results
                        .slice(0, 2)
                        .find(
                            (result): result is PromiseRejectedResult =>
                                result.status === 'rejected',
                        );
                    if (rejected) {
                        throw rejected.reason;
                    }
                    // 前後の運用が取れなかった中身は、圏外用に保存しない（良い保存を空のつながりで上書きしない）
                    const linksResult = results[1];
                    hasFetchedItineraryLinks = !(
                        linksResult.status === 'fulfilled' &&
                        linksResult.value?.failed
                    );
                    // 古い取得の結果で、新しい取得の知らせを消したり出したりしない
                    if (this.#store.isLatestFetch(seq)) {
                        this.#store.setPartialFailure(
                            !hasFetchedItineraryLinks,
                        );
                    }
                }
            };
            const results = await Promise.allSettled([
                fetchTripBlocks(),
                firstLoad
                    ? lastValueFrom(this.fetchNetworkStations())
                    : undefined,
            ]);
            const failure = results.find(
                (result): result is PromiseRejectedResult =>
                    result.status === 'rejected',
            );
            if (failure) {
                // 通信できないときは、同じ条件で保存した中身を出す。列車を取り直す取得だけが対象で、
                // 古い取得の失敗では戻さない。戻す処理が壊れていても、取得の失敗をそのまま投げる
                // （読み込み中は finally で解く）。戻したときは初回扱いのまま（次に通信できたら取り直す）
                if (flags.refetchTripBlocks && this.#store.isLatestFetch(seq)) {
                    try {
                        await this.#store.restoreOfflineSnapshot(
                            'main',
                            conditions,
                        );
                    } catch {
                        // 保存した中身が壊れていても、取得の失敗を優先する
                    }
                }
                throw failure.reason;
            }
            // 取得がすべて成功した中身を、次に圏外のときのために保存する
            if (
                flags.refetchTripBlocks &&
                !calendarMissing &&
                hasFetchedItineraryLinks &&
                this.#store.isLatestFetch(seq)
            ) {
                void this.#store.saveOfflineSnapshot('main', conditions);
            }
            flags.onLoaded();
            // 取得を始めたときのダイヤで決める。古い取得の結果では見つからない表示にしない
            if (calendarMissing && this.#store.isLatestFetch(seq)) {
                flags.onCalendarMissing();
            }
        } finally {
            this.#store.disableLoading();
            // 列車を取り直した取得のうち、いちばん新しいものだけが骨組みを消す
            if (flags.refetchTripBlocks && this.#store.isLatestFetch(seq)) {
                this.#store.setHasFetchedTrainDiagram(true);
            }
        }
    }
}
