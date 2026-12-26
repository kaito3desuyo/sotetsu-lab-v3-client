import { inject, Injectable } from '@angular/core';
import { forkJoin, Observable, of, Subject, throwError } from 'rxjs';
import { map, switchMap, tap } from 'rxjs/operators';
import { generateOperationSortNumber } from 'src/app/core/utils/generate-operation-sort-number';
import { AgencyListState } from 'src/app/global-states/agency-list.state';
import { ServiceListState } from 'src/app/global-states/service-list.state';
import { CalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/calendar-details.dto';
import { SpecialCalendarDetailsDto } from 'src/app/libs/calendar/usecase/dtos/special-calendar-details.dto';
import { CalendarService } from 'src/app/libs/calendar/usecase/calendar.service';
import { OperationDetailsDto } from 'src/app/libs/operation/usecase/dtos/operation-details.dto';
import { OperationService } from 'src/app/libs/operation/usecase/operation.service';
import { RouteDetailsDto } from 'src/app/libs/route/usecase/dtos/route-details.dto';
import { ServiceService } from 'src/app/libs/service/usecase/service.service';
import { CreateTripBlockDto } from 'src/app/libs/trip-block/usecase/dtos/create-trip-block.dto';
import { ReplaceTripBlockDto } from 'src/app/libs/trip-block/usecase/dtos/replace-trip-block.dto';
import { TripBlockDetailsDto } from 'src/app/libs/trip-block/usecase/dtos/trip-block-details.dto';
import { TripBlockService } from 'src/app/libs/trip-block/usecase/trip-block.service';
import { TripClassDetailsDto } from 'src/app/libs/trip-class/usecase/dtos/trip-class-details.dto';
import { TripClassService } from 'src/app/libs/trip-class/usecase/trip-class.service';
import { ETripDirection } from 'src/app/libs/trip/usecase/enums/trip.enum';
import { CreateTripDto } from 'src/app/libs/trip/usecase/dtos/create-trip.dto';
import { ReplaceTripDto } from 'src/app/libs/trip/usecase/dtos/replace-trip.dto';
import {
    draftMatchesContext,
    AdminTimetableEditFormDraft,
    AdminTimetableEditFormDraftStore,
} from '../stores/admin-timetable-edit-form-draft.store';
import { AdminTimetableEditFormStore } from '../stores/admin-timetable-edit-form.store';
import { OperationOptionGroup } from '../utils/operation-option-groups.util';
import { routeIdsTraversedBy } from '../utils/admin-timetable-edit-form-route.util';
import { ownAgencyRouteIds } from 'src/app/shared/own-agency-route-ids.util';
import { TripBlockFields } from 'src/app/libs/trip-block/usecase/trip-block-fields';

/** コピー元の候補一覧（列番・種別・始発/終着駅・始発時刻）に使う項目 */
const COPY_SOURCE_CANDIDATE_FIELDS: TripBlockFields = {
    trip: ['tripNumber', 'tripClassId'],
    time: ['stationId', 'stopSequence', 'arrivalTime', 'departureTime'],
};

/** 臨時の最初の運転日（無ければ空文字） */
function firstDateOf(special: SpecialCalendarDetailsDto): string {
    return [...special.operatingDates].sort()[0] ?? '';
}

/** 運用を取る前のまとまり */
interface OperationGroupSource {
    calendarId: string;
    label: string;
    kind: 'regular' | 'special';
    operatingDates: string[];
}

/** `GET /v3/calendars/:id` の応答から、臨時の項目を読む（kind が special のときだけ） */
function toSpecialCalendar(
    data: CalendarDetailsDto,
): SpecialCalendarDetailsDto | null {
    if (data.kind !== 'special') return null;

    return {
        calendarId: data.calendarId,
        serviceId: data.serviceId,
        calendarName: data.calendarName,
        startDate: data.startDate,
        endDate: data.endDate ?? null,
        parentCalendarIds: data.parentCalendarIds ?? [],
        operationMode: data.operationMode ?? 'none',
        operatingDates: data.operatingDates ?? [],
        replacedTripIds: data.replacedTripIds ?? [],
    };
}

@Injectable()
export class AdminTimetableEditFormService {
    readonly #serviceService = inject(ServiceService);
    readonly #calendarService = inject(CalendarService);
    readonly #operationService = inject(OperationService);
    readonly #tripClassService = inject(TripClassService);
    readonly #tripBlockService = inject(TripBlockService);
    readonly #serviceListState = inject(ServiceListState);
    readonly #agencyListState = inject(AgencyListState);
    readonly #store = inject(AdminTimetableEditFormStore);
    readonly #draftStore = inject(AdminTimetableEditFormDraftStore);

    #submittedEvent$ = new Subject<void>();

    /**
     * ダイヤを取ってストアへ入れる。api は無い ID に 404 でなく 200 と空の本文（null）を返すので、
     * 取れたか（無いと分かったら false）を返す。失敗（5xx・通信の失敗）はエラーのまま流す。
     */
    fetchCalendar(): Observable<boolean> {
        const calendarId = this.#store.calendarId();

        // calendar 未指定では /v3/calendars/null を叩かない。
        if (!calendarId) {
            return of(true);
        }

        // 臨時のときだけ、同じ応答に臨時の項目（親・持ち方）が付く。1 回の取得で定期の項目も読む
        return this.#calendarService.findOne({ calendarId }).pipe(
            switchMap((data) => {
                if (!data) return of(false);
                this.#store.setCalendar(data);

                const special = toSpecialCalendar(data);
                if (!special) {
                    this.#store.setSpecialCalendar(null, []);
                    return of(true);
                }
                if (special.parentCalendarIds.length === 0) {
                    this.#store.setSpecialCalendar(special, []);
                    return of(true);
                }

                return forkJoin(
                    special.parentCalendarIds.map((parentId) =>
                        this.#calendarService.findOne({ calendarId: parentId }),
                    ),
                ).pipe(
                    tap((parents) => {
                        this.#store.setSpecialCalendar(
                            special,
                            parents.filter(
                                (o): o is CalendarDetailsDto => o !== null,
                            ),
                        );
                    }),
                    map(() => true),
                );
            }),
        );
    }

    fetchStations(): Observable<void> {
        const serviceId = this.#serviceListState.serviceId();

        return this.#serviceService.findOneWithStations({ serviceId }).pipe(
            tap((data) => {
                this.#store.setStations(data.stations);
            }),
            map(() => undefined),
        );
    }

    /**
     * B8-1 → P8-4: 路線チップの選択肢。初回取得時の既定選択は「全路線」ではなく
     * 自社（相鉄）路線のみに絞る（初期視界を占有しないため）。全路線は引き続き
     * 折り畳みパネル内でユーザーが選択可能（情報削減はしない）。
     */
    fetchRoutes(): Observable<void> {
        const serviceId = this.#serviceListState.serviceId();

        return this.#serviceService.findOneWithRoutes({ serviceId }).pipe(
            tap((data) => {
                const routes = (data?.routes ?? []) as RouteDetailsDto[];
                this.#store.setRoutes(routes);
                this.#store.setSelectedRouteIds(
                    ownAgencyRouteIds(routes, this.#agencyListState.agencies()),
                );
            }),
            map(() => undefined),
        );
    }

    /**
     * 運用の選択肢。開いたダイヤから、ダイヤごとの見出しのまとまり（OperationOptionGroup）を組む。
     * - 定期: その定期、続けて親がその定期の臨時（運用を持つもの）を最初の運転日の順に
     * - 運休日つき: 親ごとに、定期とその親の臨時。自身のまとまりは作らない
     * - 臨時: 臨時自身、置き換えでなければ続けて親の定期
     * 同じ運用が 2 つのまとまりに出ないよう、先に出たほうに残す。
     * ダイヤの取得は fetchCalendar と同じ応答（使い回される）なので、同時に呼べる
     */
    fetchOperations(): Observable<void> {
        const calendarId = this.#store.calendarId();

        const calendar$ = calendarId
            ? this.#calendarService.findOne({ calendarId })
            : of(null);

        return calendar$.pipe(
            switchMap((calendar) => this.#buildSources(calendarId, calendar)),
            switchMap((sources) =>
                sources.length === 0
                    ? of([] as OperationOptionGroup[])
                    : forkJoin(
                          sources.map((source) =>
                              this.#operationService
                                  .findManyByCalendarId({
                                      calendarId: source.calendarId,
                                  })
                                  .pipe(
                                      map((operations) => ({
                                          ...source,
                                          operations,
                                      })),
                                  ),
                          ),
                      ),
            ),
            map((fetched) => {
                const seen = new Set<string>();
                const groups: OperationOptionGroup[] = [];
                for (const source of fetched) {
                    const operations = source.operations
                        .filter(
                            (o) =>
                                o.operationNumber !== '100' &&
                                !seen.has(o.operationId),
                        )
                        // リアルタイム運用情報と同じ順（数字 → G → K）
                        .sort(
                            (a, b) =>
                                Number(
                                    generateOperationSortNumber(
                                        a.operationNumber,
                                    ),
                                ) -
                                Number(
                                    generateOperationSortNumber(
                                        b.operationNumber,
                                    ),
                                ),
                        );
                    if (operations.length === 0) continue;
                    for (const o of operations) seen.add(o.operationId);
                    groups.push({
                        calendarId: source.calendarId,
                        label: source.label,
                        kind: source.kind,
                        operatingDates: source.operatingDates,
                        operations,
                    });
                }
                this.#store.setOperationGroups(groups);
            }),
        );
    }

    /** まとまりの元（ダイヤ・見出し・種別）を、出す順に組む。運用はまだ取らない */
    #buildSources(
        calendarId: string | null,
        calendar: CalendarDetailsDto | null,
    ): Observable<OperationGroupSource[]> {
        // ダイヤが取れないとき（未指定・無い）は、指定のダイヤの運用だけを定期として出す
        if (!calendar) {
            return of(
                calendarId
                    ? [
                          {
                              calendarId,
                              label: '',
                              kind: 'regular' as const,
                              operatingDates: [],
                          },
                      ]
                    : [],
            );
        }

        const toSpecialSource = (
            special: SpecialCalendarDetailsDto,
        ): OperationGroupSource => ({
            calendarId: special.calendarId,
            label: `${special.calendarName}の日`,
            kind: 'special',
            operatingDates: [...special.operatingDates].sort(),
        });
        const regularSource = (
            c: CalendarDetailsDto,
        ): OperationGroupSource => ({
            calendarId: c.calendarId,
            label: c.calendarName,
            kind: 'regular',
            operatingDates: [],
        });
        /** 親の定期のまとまりと、その親を持つ臨時のまとまり */
        const parentWithSpecials = (
            parent: CalendarDetailsDto,
        ): Observable<OperationGroupSource[]> =>
            this.#calendarService
                .findManySpecial({ parentCalendarId: parent.calendarId })
                .pipe(
                    map((specials) => [
                        regularSource(parent),
                        ...specials
                            .filter((o) => o.operationMode !== 'none')
                            .sort((a, b) =>
                                firstDateOf(a).localeCompare(firstDateOf(b)),
                            )
                            .map(toSpecialSource),
                    ]),
                );

        if (calendar.kind === 'special') {
            const special = toSpecialCalendar(calendar);
            if (!special) return of([]);
            const parentIds =
                special.operationMode === 'replace'
                    ? []
                    : special.parentCalendarIds;
            return forkJoin([
                of([toSpecialSource(special)]),
                ...parentIds.map((id) =>
                    this.#calendarService
                        .findOne({ calendarId: id })
                        .pipe(
                            map((parent) =>
                                parent ? [regularSource(parent)] : [],
                            ),
                        ),
                ),
            ]).pipe(map((lists) => lists.flat()));
        }

        if (calendar.kind === 'cancellable') {
            const parentIds = calendar.parentCalendarIds ?? [];
            // forkJoin([]) は値を出さずに終わり、lastValueFrom が EmptyError になる
            if (parentIds.length === 0) return of([]);
            return forkJoin(
                parentIds.map((id) =>
                    this.#calendarService
                        .findOne({ calendarId: id })
                        .pipe(
                            switchMap((parent) =>
                                parent ? parentWithSpecials(parent) : of([]),
                            ),
                        ),
                ),
            ).pipe(map((lists) => lists.flat()));
        }

        return parentWithSpecials(calendar);
    }

    fetchTripClasses(): Observable<void> {
        return this.#tripClassService.findMany({}).pipe(
            // 届く種別一覧は並んでいないことがあるので sequence で並べる（相鉄→直通先→回送・不明）
            map((tripClasses) =>
                [...tripClasses].sort(
                    (a, b) =>
                        (a.sequence ?? Number.MAX_SAFE_INTEGER) -
                        (b.sequence ?? Number.MAX_SAFE_INTEGER),
                ),
            ),
            tap((tripClasses: TripClassDetailsDto[]) => {
                this.#store.setTripClasses(tripClasses);
            }),
            map(() => undefined),
        );
    }

    /**
     * UPDATE・COPY モード: 編集対象の trip-block を固定 ID で取得する。
     * api は無い ID に 200 と空の本文（null）を返すので、取れたか（無いと分かったら false）を返す。
     * 失敗（5xx・通信の失敗）はエラーのまま流す。ID が無いときは今までどおり空にして true。
     */
    fetchTargetTripBlock(): Observable<boolean> {
        const tripBlockId = this.#store.tripBlockId();

        if (!tripBlockId) {
            this.#store.setTargetTripBlock(null);
            return of(true);
        }

        return this.#tripBlockService.findOneById({ id: tripBlockId }).pipe(
            tap((tripBlock: TripBlockDetailsDto | null) => {
                if (!tripBlock) return;
                const firstTrip = tripBlock.trips?.[0];
                if (firstTrip?.tripDirection !== undefined) {
                    this.#store.setTripDirection(
                        firstTrip.tripDirection as ETripDirection,
                    );
                }
                this.#store.setTargetTripBlock(tripBlock);
                this.#selectRoutesOf(tripBlock);
            }),
            map((tripBlock) => tripBlock !== null && tripBlock !== undefined),
        );
    }

    /** COPY モード: D-5 trip-block 単位のコピー元候補一覧（同一ダイヤ・同一方向）。 */
    fetchCopySourceCandidates(): Observable<void> {
        // 臨時のダイヤは、親の定期ダイヤの列車から写す
        const calendarId = this.#store.specialCalendar()
            ? this.#store.copySourceCalendarId()
            : this.#store.calendarId();
        const tripDirection = this.#store.tripDirection();

        // 向きが無いまま取りに行くと tripDirection=null で 422 になる
        if (!calendarId || tripDirection === null) {
            this.#store.setCopySourceCandidates([]);
            return of(undefined);
        }

        // 一覧（buildCopySourceGroups）に使う項目だけを取る。全項目は平日 1 方向で
        // 約 6.1MB になり、Lambda の応答上限 6MB を超えて本番で 502 になる（2026-10-12）。
        // 項目が欠けるので、フォームに入れるコピー元は候補ではなく ID で取る（fetchTargetTripBlock・selectCopySource）。
        return this.#tripBlockService
            .findManyByFilter({
                calendarId,
                tripDirection,
                fields: COPY_SOURCE_CANDIDATE_FIELDS,
            })
            .pipe(
                tap((tripBlocks: TripBlockDetailsDto[]) => {
                    this.#store.setCopySourceCandidates(tripBlocks);
                }),
                map(() => undefined),
            );
    }

    /** 臨時のダイヤで、コピー元の候補を引く親のダイヤを選び直したとき */
    selectCopySourceCalendar(calendarId: string): Observable<void> {
        this.#store.setCopySourceCalendarId(calendarId);
        // 前の親の列車が、選び直したあともフォームに残らないようにする
        this.#store.setTripBlockId(null);
        this.#store.setTargetTripBlock(null);
        return this.fetchCopySourceCandidates();
    }

    /** COPY モード: コピー元 trip-block をユーザーが選び直したとき */
    selectCopySource(tripBlockId: string | null): Observable<void> {
        this.#store.setTripBlockId(tripBlockId);

        if (!tripBlockId) {
            this.#store.setTargetTripBlock(null);
            return of(undefined);
        }

        return this.#tripBlockService.findOneById({ id: tripBlockId }).pipe(
            tap((tripBlock: TripBlockDetailsDto | null) => {
                if (!tripBlock) {
                    return;
                }
                this.#store.setTargetTripBlock(tripBlock);
                this.#selectRoutesOf(tripBlock);
            }),
            map(() => undefined),
        );
    }

    /**
     * 列車（通る駅 id の並び）が 2 駅以上を通る路線を、路線の絞り込みに足す（外さない）。
     * 絞り込みの外の駅は格子に出ないので、読み込んだ列車の時刻が見えなくなるのを防ぐ。
     */
    selectRoutesTraversedBy(stationIdsPerTrip: string[][]): void {
        this.#store.addSelectedRouteIds(
            routeIdsTraversedBy(stationIdsPerTrip, this.#store.stations()),
        );
    }

    #selectRoutesOf(tripBlock: TripBlockDetailsDto): void {
        this.selectRoutesTraversedBy(
            (tripBlock.trips ?? []).map((trip) =>
                (trip.times ?? []).map((time) => time.stationId),
            ),
        );
    }

    createTripBlocks(trips: CreateTripDto[]): Observable<void> {
        const isSaveTripsIndividually = this.#store.isSaveTripsIndividually();

        const tripBlocks: CreateTripBlockDto[] = isSaveTripsIndividually
            ? trips.map((trip) => ({ trips: [trip] }))
            : [{ trips }];

        return this.#tripBlockService
            .createMany(tripBlocks)
            .pipe(map(() => undefined));
    }

    replaceTripBlock(trips: ReplaceTripDto[]): Observable<void> {
        const tripBlockId = this.#store.tripBlockId();

        // URL に trip_block_id が無いまま保存すると PUT /trip-blocks/null になる
        if (!tripBlockId) {
            return throwError(
                () => new Error('編集する列車が決まっていません'),
            );
        }

        const tripBlock: ReplaceTripBlockDto = {
            tripBlockId,
            trips,
        };

        return this.#tripBlockService
            .replaceOne(tripBlockId, tripBlock)
            .pipe(map(() => undefined));
    }

    receiveSubmittedEvent(): Observable<void> {
        return this.#submittedEvent$.asObservable();
    }

    emitSubmittedEvent(): void {
        this.#submittedEvent$.next();
    }

    /** D-11: 下書きは独自 localStorage 直叩きをせず withSettingsStorage 経由で保存する。 */
    saveDraft(trips: unknown[]): void {
        this.#draftStore.saveDraft(
            {
                mode: this.#store.mode(),
                calendarId: this.#store.calendarId(),
                tripDirection: this.#store.tripDirection(),
                tripBlockId: this.#store.tripBlockId(),
            },
            trips,
        );
    }

    clearDraft(): void {
        this.#draftStore.clearDraft();
    }

    /** 現在の閲覧コンテキストに一致する下書きがあれば返す（再訪時の復元提案に使う） */
    getMatchingDraft(): AdminTimetableEditFormDraft | null {
        const draft = this.#draftStore.draft();
        const context = {
            mode: this.#store.mode(),
            calendarId: this.#store.calendarId(),
            tripDirection: this.#store.tripDirection(),
            tripBlockId: this.#store.tripBlockId(),
        };

        return draftMatchesContext(draft, context) ? draft : null;
    }
}
