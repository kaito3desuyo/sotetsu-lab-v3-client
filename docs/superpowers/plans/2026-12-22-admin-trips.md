# 管理の「列車」ページ（client）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin/trips` に、ダイヤと向きで列車を一覧し、列車番号で絞り、行から編集・コピー・グループ・削除に進めるページを作る。

**Architecture:** libs/trip-block に api の 2 つの口（`trip-summaries`）を読む query を足す。ページは CLAUDE.md の標準ページ構成（store・service・component）で作り、書き込みは今の `TripBlockService` の `addTripToTripBlock`・`deleteTripFromTripBlock` を使う。編集・コピー・追加は今の編集画面へ飛ぶだけ。

**Tech Stack:** Angular 22・NgRx SignalStore・Angular Material・Tailwind（`tw-`）・Jest

**Spec:** `docs/superpowers/specs/2026-12-22-admin-trips-design.md`。api の計画は api リポの `docs/superpowers/plans/2026-12-22-admin-trips.md`（api を先に出す）。

## Global Constraints

- 新しいページは CLAUDE.md の「標準ページ構成パターン」に従う（`signalStore({ providedIn: 'root' })`・OnPush・standalone・`inject()`・`#` の private）。
- Tailwind は `tw-` を付ける。border は `tw-border-solid` を添える。余白は 4px 単位。部品は Material を優先する。
- ページ名の大見出しは置かない。中身は隣の管理のページと同じ `tw-rounded-card` のカードに入れる。
- 画面の文言は `docs/style-profile.md` の文体。新しい文言は natural-japanese で書き、yomiyasu で推敲する。
- 権限とサイドナビの出し分けは「列車の追加」と同じ（`canEditTimetable()`・ルートは `ADMIN_ROUTES` の子なので `editorGuard` が掛かる）。
- このページはサーバーで描かない（`admin/**` は `RenderMode.Client` 済み）。
- jest は関係する spec だけを流す（全体は流さない）。TZ なしと `TZ=UTC` の両方。`npx jest --testPathPatterns=<paths>`。
- コミットは Conventional Commits＋絵文字・日本語・GPG 署名・`-F`。

## Review Focus

- 列車番号の絞り込みで英小文字を入れた（`b22`）: 大文字小文字を区別せずに当たる。Task 3 の util の spec に入れる。
- 親が 2 つある臨時ダイヤ: 欄に 2 回出さない（最初の親の下だけに出す）。Task 3 の util の spec に入れる。
- 時刻の無い列車（始発・終着が null）: 行は出し、始発・終着の欄は「—」にする。Task 4 の component の spec に入れる。
- 削除・グループの書き込みが失敗した: エラーを通知し、一覧はそのまま残す。Task 5 の spec に入れる。
- 定期ダイヤを選んで、運休日つきのダイヤの列車を編集: `operation_calendar_id` に開いた定期ダイヤが付く。Task 2 の util の spec に入れる。

## Rulings（spec からの変更）

- 編集の行き先は全線時刻表と関数を共有しない。新しい口は臨時の列車を返さないので、「選んだダイヤが定期で、列車のダイヤが選んだダイヤと違う」なら運休日つきと決まる。運用の範囲（`fetchOperationScope`）は取らない。誤りなら、臨時ダイヤの列車に定期の運用が付く（ただし口が臨時を返さない限り起きない）。
- 種別の名前と色は api が返す（client に種別の一覧の global state が無いため）。

---

### Task 1: libs に要約の取得を足す

**Files:**
- Create: `src/app/libs/trip-block/infrastructure/models/trip-summary.model.ts`
- Create: `src/app/libs/trip-block/usecase/dtos/trip-summary.dto.ts`
- Modify: `src/app/libs/trip-block/infrastructure/queries/trip-block.query.ts`（＋ spec）
- Modify: `src/app/libs/trip-block/usecase/trip-block.service.ts`（＋ spec）

**Interfaces:**
- Produces:
  ```ts
  export interface TripSummaryDto {
      tripId: string; tripNumber: string; tripBlockId: string;
      calendarId: string | null; tripDirection: number;
      tripClassId: string; tripClassName: string; tripClassColor: string;
      firstStationId: string | null; firstDays: number | null; firstTime: string | null;
      lastStationId: string | null; lastDays: number | null; lastTime: string | null;
      groupSize: number;
  }
  TripBlockService.findTripSummaries(params: { calendarId: string; tripDirection: number; forceReload?: boolean }): Observable<TripSummaryDto[]>
  TripBlockService.findTripSummariesByTripBlockId(tripBlockId: string, opts?: { forceReload?: boolean }): Observable<TripSummaryDto[]>
  ```
  - 口は `GET /v3/trip-blocks/trip-summaries?calendarId=&tripDirection=` と `GET /v3/trip-blocks/:id/trip-summaries`。api の項目名と同じなので builder は素通し（id の付け替えは無い）。

- [ ] **Step 1: spec を書く。** query は `QueryCache` を通し、`cache: QueryInvalidator.requestCache('timetable')` を渡し、tag `'timetable'` で捨てられることを、既存の `findManyByFilter` の spec と同じ書き方で確かめる。`forceReload: true` でキーを作り直す。
- [ ] **Step 2: 流して落ちるのを見る。**
- [ ] **Step 3: 実装する。**
- [ ] **Step 4: 流して通るのを見る。**（TZ なし・`TZ=UTC`）
- [ ] **Step 5: コミット。** `feat: :sparkles: 列車の始発と終着だけの一覧を取る`

### Task 2: 行き先を決める util

**Files:**
- Create: `src/app/pages/admin/admin-trips/utils/admin-trips-navigation.util.ts`（＋ spec）

**Interfaces:**
- Produces:
  ```ts
  editTripCommands(trip: { calendarId: string | null; tripBlockId: string }, selected: { calendarId: string; isSpecial: boolean }): unknown[]
  // → ['/admin/timetable', 'update', { calendar_id: trip.calendarId, trip_block_id, operation_calendar_id? }]
  copyTripCommands(tripBlockId: string, targetCalendarId: string): unknown[]
  // → ['/admin/timetable', 'copy', { calendar_id: targetCalendarId, trip_block_id }]
  addTripCommands(calendarId: string, tripDirection: number): unknown[]
  // → ['/admin/timetable', 'add', { calendar_id, trip_direction }]
  ```

- [ ] **Step 1: spec を書く。**
  - 定期ダイヤ R を選び、列車のダイヤが R → `operation_calendar_id` が無い。
  - 定期ダイヤ R を選び、列車のダイヤが C（R と違う）→ `operation_calendar_id: R`。
  - 臨時ダイヤ S を選び、列車のダイヤが S → `operation_calendar_id` が無い。
  - コピー・追加の配列が上の形になる。
- [ ] **Step 2〜4:** 落ちる → 実装 → 通る。
- [ ] **Step 5: コミット。** `feat: :sparkles: 管理の列車のページから編集画面への行き先を決める`

### Task 3: ストアと一覧の util

**Files:**
- Create: `src/app/pages/admin/admin-trips/stores/admin-trips.store.ts`（＋ spec）
- Create: `src/app/pages/admin/admin-trips/utils/admin-trips-list.util.ts`（＋ spec）

**Interfaces:**
- Produces:
  ```ts
  interface AdminTripsCalendarOption { calendarId: string; label: string; isSpecial: boolean }
  buildAdminTripsCalendarOptions(calendars: CalendarDetailsDto[], specials: SpecialCalendarDetailsDto[]): AdminTripsCalendarOption[]
  // 定期を CalendarListState の順に、各定期の直後にそれを最初の親に持つ臨時を startDate 昇順（同じなら calendarName）で。臨時は 1 回だけ
  filterTripSummaries(trips: TripSummaryDto[], tripNumberQuery: string): TripSummaryDto[]
  // 前後の空白を除き、空なら全部。大文字小文字を区別せず「含む」で絞る。並びは変えない
  AdminTripsStore: state { calendarId: string | null; tripDirection: number; tripNumberQuery: string; trips: TripSummaryDto[]; loadingQueue: boolean[] }
  computed: filteredTrips, isLoading
  methods: setCondition({ calendarId, tripDirection, tripNumberQuery }), setTrips(trips), enableLoading(), disableLoading(), nextFetchSeq(), isLatestFetch(seq)
  ```
  - 設定の保存（`withSettingsStorage`）と圏外用の保存は付けない（条件は URL に持つ）。

- [ ] **Step 1: spec を書く。** 並び・親が 2 つの臨時が 1 回だけ・親が欄に無い臨時は出さない・絞り込み（空・空白だけ・`b22` が `B2216K` に当たる・当たらない）。
- [ ] **Step 2〜4:** 落ちる → 実装 → 通る。
- [ ] **Step 5: コミット。** `feat: :sparkles: 管理の列車のページの状態と一覧の絞り込みを作る`

### Task 4: ページ（一覧・条件・行のメニュー）

**Files:**
- Create: `src/app/pages/admin/admin-trips/admin-trips.route.ts`
- Create: `src/app/pages/admin/admin-trips/admin-trips.component.{ts,html}`（＋ spec）
- Create: `src/app/pages/admin/admin-trips/services/admin-trips.service.ts`（＋ spec）
- Modify: `src/app/pages/admin/admin.route.ts`（`path: 'trips'`）
- Modify: `src/app/layout/components/sidenav/sidenav.component.html`（「列車の追加」の直後に「列車」）
- Modify: `src/app/layout/page-help/page-help.ts`（`'/admin/trips'`）

**Interfaces:**
- Consumes: Task 1〜3
- URL: `/admin/trips;calendar_id=<id>;trip_direction=<0|1>;trip_number=<文字>`（`trip_number` は空なら付けない）。`calendar_id` が無ければ、欄の先頭（今日の定期ダイヤがあればそれ）を選んで URL を置き換える。読めない値（UUID でない・欄に無い）なら「見つからない」の表示（`app-not-found-content`）。
- ルートの `data.title` は「列車」、`description` は「列車を探して、編集・コピー・グループの変更・削除をします。」。

- [ ] **Step 1: spec を書く。**
  - 条件の帯: ダイヤの `mat-select`（臨時は `tw-pl-4` で字下げ）・上り下りの `mat-button-toggle-group`・列車番号の `input`（入力で URL の `trip_number` を `replaceUrl` で更新）・「列車を追加」ボタン（Task 2 の `addTripCommands`）。
  - 一覧: 行ごとに列車番号・種別のチップ（`app-trip-class-chip` を使う。名前と色は DTO から）・始発「駅名 HH:MM」・終着「駅名 HH:MM」・「N 本」。駅名は `RouteStationListState` から引く。時刻は 24 時を超える表記を全線時刻表と同じ方法で出す。時刻が null なら「—」。
  - 件数の表示「下り 912 本」（絞り込み中は「912 本中 3 本」）。0 本なら `app-empty-state`。
  - 行の `mat-menu`: 編集（Task 2 の `editTripCommands` で `router.navigate`）・コピー（`CalendarSelectDialogService.open()` の結果で `copyTripCommands`）・グループ（Task 5 の窓を開く）・削除。
  - 削除: `ConfirmDialogService` を全線時刻表と同じ文言で開き、`deleteTripFromTripBlock({ tripBlockId, tripId, holdAsAnotherTripBlock: false })` → 成功で「削除しました」を通知して一覧を `forceReload` で取り直す。失敗で `ErrorHandlerService` と通知、一覧は残す。
  - 取得中の古い応答は `isLatestFetch(seq)` で捨てる。
- [ ] **Step 2〜4:** 落ちる → 実装 → 通る。360px では行をカードに畳む（列車番号と種別を 1 段目、始発→終着を 2 段目）。
- [ ] **Step 5: 実物で見る。** 手元（api は Task 1〜2 済みの版）で `ng serve` し、平日ダイヤ下り・臨時ダイヤ「埼玉スタジアム臨2026　平日19:00用」を開いて、全線時刻表と同じ列車が出ること、編集・コピー・追加の行き先が全線時刻表のボタンと同じ URL になることを確かめる。1280px と 360px のスクショを撮る。
- [ ] **Step 6: コミット。** `feat: :sparkles: 管理に列車を探して直すページを足す`

### Task 5: グループの窓

**Files:**
- Create: `src/app/pages/admin/admin-trips/components/admin-trips-group-dialog/admin-trips-group-dialog.component.{ts,html}`（＋ spec）

**Interfaces:**
- Consumes: Task 1 の `findTripSummariesByTripBlockId`、`TripBlockService.addTripToTripBlock`・`deleteTripFromTripBlock`
- `MatDialog` の data: `{ trip: TripSummaryDto; candidates: TripSummaryDto[] }`（candidates はページの一覧＝同じダイヤ・向き）。閉じるときに `{ changed: boolean }` を返し、true ならページが一覧を取り直す。

- [ ] **Step 1: spec を書く。**
  - 開くとブロックの列車を取り、開いた列車を先頭に「この列車」と出す。ほかの行に「グループから外す」。
  - 外す: 全線時刻表の「グループから除外する」と同じ確認の文言 → `deleteTripFromTripBlock({ tripBlockId: trip.tripBlockId, tripId, holdAsAnotherTripBlock: true })` → 取り直す。
  - 足す欄: `mat-autocomplete` で candidates を列車番号で絞る（Task 3 の `filterTripSummaries`）。すでに同じブロックの列車は候補から除く。選んで「グループに足す」→ 全線時刻表の「グループに追加する」と同じ確認の文言 → `addTripToTripBlock({ tripBlockId: trip.tripBlockId, tripId })` → 取り直す。
  - 書き込みが失敗したら通知し、窓の一覧はそのまま。
- [ ] **Step 2〜4:** 落ちる → 実装 → 通る。
- [ ] **Step 5: 実物で見る。** 手元の DB で、グループを 1 本足して外し、全線時刻表でも同じグループになっていることを見る。最後に元に戻す。
- [ ] **Step 6: コミット。** `feat: :sparkles: 管理の列車のページでグループを組み替える`

### Task 6: ほかのページからのリンクと ADR

**Files:**
- Modify: `src/app/pages/admin/admin-regular-timetable-detail/admin-regular-timetable-detail.component.html`（「列車」へのリンク: `/admin/trips;calendar_id=<id>`）
- Modify: `src/app/pages/admin/admin-special-timetable/admin-special-timetable.component.html`（行のメニューに「列車」: 同じ形）
- Create: `docs/adr/0031-admin-trips.md`

- [ ] **Step 1:** 2 つのリンクの spec を足し、実装する。
- [ ] **Step 2:** ADR を書く（背景・決定・退けた案・Rulings）。natural-japanese で書き、yomiyasu で推敲する。
- [ ] **Step 3: コミット。** `feat: :sparkles: 定期ダイヤと臨時ダイヤから列車のページへ移れるようにする` と `docs: :memo: 管理の列車のページの ADR を足す` の 2 本。
