# 管理の列車のページの探し方とグループの動線 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin/trips` を、列車番号・運用番号・種別・始発駅・終着駅・停車駅と時間帯・グループで絞れるようにし、行を押せば編集を開き、グループの窓につなぐ候補を出し、ほかのページの列車番号から編集を開けるようにする。

**Architecture:** 一覧はダイヤ・向き・停車駅で api から 1 回取り、ほかの条件はストアの computed で client が絞る。条件はすべて URL に持つ。運用番号は選んだダイヤ（臨時なら親も）の運用の一覧から引く。つなぐ候補は、停車駅で絞っていない同じダイヤ・向きの一覧から、純粋な関数で選ぶ。

**Tech Stack:** Angular 22・NgRx SignalStore・Angular Material・Tailwind（`tw-` 接頭辞）・Jest

**Spec:** docs/superpowers/specs/2026-12-23-admin-trips-search-design.md（前提: docs/superpowers/specs/2026-12-22-admin-trips-design.md）

## Global Constraints

- api（wt-api-regular feat/admin-trips）の口: `GET /v3/trip-blocks/trip-summaries?calendarId&tripDirection&stationId`。DTO に `operationIds: string[]`・`stationDays: number | null`・`stationTime: string | null`（'HH:mm:ss'）が足される。`/:id/trip-summaries` も `operationIds` を返す。
- URL の matrix の名前（空なら付けない）: `calendar_id`・`trip_direction`・`trip_number`・`operation_number`・`trip_class_names`（名前をカンマでつなぐ）・`first_station_id`・`last_station_id`・`stop_station_id`・`from_hour`・`to_hour`・`group`（`multi` か `single`）。
- 文字を打つ欄（列車番号・運用番号）は、打ち終えて 300ms 後に URL に書く。ダイヤか向きが変わったら待っている書き込みを捨てる（今の作りを両方の欄に広げる）。
- 絞り込み: 欄どうしは「かつ」。空は「すべて」。番号は前後の空白を除き、大文字小文字を区別せず部分一致。運用番号は列車の運用のどれか 1 つが当たればよい。種別は名前で当てる。
- 時間帯の時刻: 停車駅を選んでいれば `stationDays`・`stationTime`、無ければ `firstDays`・`firstTime`。時は `(days - 1) * 24 + HH`（`days` は 1 始まりで当日が 1・翌日の 0 時過ぎが 2。0 時過ぎは 24・25 時台。2026-12-23 に api の応答で実測）。時刻が null の列車は、時間帯を指定したときは出さない。`from_hour` だけなら以降、`to_hour` だけなら以前（両端を含む）。
- グループ: `multi` は `groupSize >= 2`、`single` は `groupSize === 1`。
- つなぐ候補: 同じダイヤ・同じ向きの、停車駅で絞っていない一覧から探す。前の候補は「相手の終着駅＝この列車の始発駅」かつ「この列車の始発の分 − 相手の終着の分」が 0〜5。後ろの候補は「相手の始発駅＝この列車の終着駅」かつ「相手の始発の分 − この列車の終着の分」が 0〜5。分は `(days - 1) * 1440 + HH*60 + mm`。時刻が null の列車は候補にしない。自分と、すでに同じグループの列車は除く。間の短い順、同じ間なら列車番号の順。
- ボタンの文言: 「前につなぐ」「後ろにつなぐ」。候補が無いときの文: 「<始発駅名>で 5 分以内に着く列車はありません」「<終着駅名>を 5 分以内に出る列車はありません」。見出し: 「つなぐ候補」。
- ほかのページの列車番号: 編集の権限（`UserState.canEditTimetable()`）がある人にだけ、押すとメニュー「全線時刻表で見る」「編集する」を出す。無い人は今のまま全線時刻表へのリンク。
- 画面の文言は docs/style-profile.md の文体で書き、yomiyasu で推敲する。
- 新しいページの決まり: 中身は `tw-rounded-card tw-bg-white` のカード、条件は `app-control-band`、ダイヤの表記は `yyyy/M/d改正 ダイヤ名`（今のまま）。
- jest は関係する spec だけ: `npx jest --ci --watchAll=false --testPathPatterns=<paths>` を TZ なしと `TZ=UTC` の両方で。全体は流さない。eslint・prettier（ファイル単位）・`npx tsc -p tsconfig.app.json --noEmit`。
- コミット: GPG 署名（サンドボックスの外）・`.context/` のファイルから `-F`・末尾に `Co-Authored-By`。stash・rebase -i・npm install は使わない。

## Review Focus

- 1 本の列車に運用が 2 つ（区間ごと）→ 行に「51K・52K」、どちらの番号でも当たる。
- 臨時ダイヤを選び、列車の運用が親の定期ダイヤにある（2023年1月の臨時ダイヤに 7 区間）→ 番号が引けて出る。
- 停車駅で絞った状態でグループの窓を開く → 候補は停車駅で絞っていない一覧から出る。
- 0 時過ぎの列車（`days = 2`）を 24 時台で絞れる。当日（`days = 1`）の 23 時台は 23。時刻が null の列車は時間帯の指定で消え、指定が無ければ残る。
- URL を直接開いた（全部の条件つき）→ 欄にその値が入り、要約の行に並ぶ。「解除」でダイヤと向き以外が空になる。

---

### Task 1: libs に新しい項目と stationId を通す

**Files:**
- Modify: `src/app/libs/trip-block/usecase/dtos/trip-summary.dto.ts`（と infrastructure の model・builder があればそこも）
- Modify: `src/app/libs/trip-block/usecase/trip-block.service.ts`・infrastructure の query
- Test: その query／service の spec

**Interfaces:**
- Produces: `TripSummaryDto` に `operationIds: string[]`・`stationDays: number | null`・`stationTime: string | null`。`TripBlockService.findTripSummaries(params: { calendarId: string; tripDirection: number; stationId?: string; forceReload?: boolean })`（`stationId` があれば HttpParams に `stationId` を足す。QueryCache のキーも分かれる）。

- [ ] Step 1: 失敗する spec（`stationId` ありで URL に `stationId=s5` が付く・無しで付かない。応答の新しい項目がそのまま DTO に出る）
- [ ] Step 2: 落ちるのを確かめる
- [ ] Step 3: 実装
- [ ] Step 4: 通るのを確かめる（TZ なし・UTC）
- [ ] Step 5: コミット `feat: :sparkles: 列車の一覧の取得に運用と停車駅を足す`

### Task 2: 絞り込みと候補の純粋な関数

**Files:**
- Create: `src/app/pages/admin/admin-trips/utils/admin-trips-filter.util.ts` と spec
- Create: `src/app/pages/admin/admin-trips/utils/admin-trips-group-candidates.util.ts` と spec
- Modify: `src/app/pages/admin/admin-trips/utils/admin-trips-list.util.ts`（`filterTripSummaries` は新しい関数に置き換え、使っている所を直す）

**Interfaces:**
- Produces:
  - `export interface AdminTripsFilter { tripNumber: string; operationNumber: string; tripClassNames: string[]; firstStationId: string | null; lastStationId: string | null; stopStationId: string | null; fromHour: number | null; toHour: number | null; group: 'multi' | 'single' | null }`
  - `export const EMPTY_ADMIN_TRIPS_FILTER: AdminTripsFilter`
  - `filterAdminTrips(trips: TripSummaryDto[], filter: AdminTripsFilter, operationNumbers: ReadonlyMap<string, string>): TripSummaryDto[]`（`operationNumbers` は運用の id → 番号。並びは変えない）
  - `tripHour(days: number | null, time: string | null): number | null`
  - `operationNumbersOf(trip: TripSummaryDto, operationNumbers: ReadonlyMap<string, string>): string[]`（引けない id は飛ばす。`operationIds` の順）
  - `tripClassNameOptions(trips: TripSummaryDto[]): string[]`（重複なし・一覧に出た順）
  - `stationIdOptions(trips: TripSummaryDto[], edge: 'first' | 'last'): string[]`（重複なし・null を除く）
  - `isAdminTripsFilterActive(filter: AdminTripsFilter): boolean`
  - `findGroupCandidates(self: TripSummaryDto, trips: TripSummaryDto[], memberTripIds: ReadonlySet<string>): { before: GroupCandidate[]; after: GroupCandidate[] }`、`export interface GroupCandidate { trip: TripSummaryDto; gapMinutes: number }`

- [ ] Step 1: 失敗する spec。Global Constraints と Review Focus の各行を 1 つずつテストにする（運用 2 つ・0 時過ぎ・null の時刻・from だけ／to だけ・種別の同名まとめ・グループの multi/single・候補の 0 分と 5 分は入り 6 分は入らない・向きが違う／自分／同じグループは除く・並び）
- [ ] Step 2: 落ちるのを確かめる
- [ ] Step 3: 実装
- [ ] Step 4: 通るのを確かめる（TZ なし・UTC）
- [ ] Step 5: コミット `feat: :sparkles: 管理の列車の絞り込みとつなぐ候補の関数を足す`

### Task 3: ストア・URL・取得

**Files:**
- Modify: `stores/admin-trips.store.ts`・`services/admin-trips.service.ts`・`admin-trips.component.ts`（URL の読み書き・取得）と spec

**Interfaces:**
- Consumes: Task 1・2
- Produces: ストアは `calendarId`・`tripDirection`・`filter: AdminTripsFilter`・`trips`・`operationNumbers: Record<string, string>` を持ち、computed `filteredTrips`（`filterAdminTrips`）を出す。`setCondition({ calendarId, tripDirection, filter })`・`setOperationNumbers(map)`。サービスは `fetch(calendarId, tripDirection, stopStationId, forceReload)` と `fetchOperationNumbers(calendarIds: string[])`（`OperationService.findManyByCalendarId` を ids ごとに呼んで `operationId → operationNumber` にまとめる）。

- [ ] Step 1: 失敗する spec
  - URL の全部の名前を読んでストアに入る。欠けた名前は空。`from_hour` などの数でない値は無視する。
  - 臨時ダイヤを選ぶと、その臨時と親（`SpecialCalendarListState` の `parentCalendarIds`、今の欄の作りと同じ出どころ）の運用を取る。定期ダイヤなら選んだダイヤだけ。
  - `stop_station_id` が変わったら一覧を取り直す（`stationId` 付き）。ほかの条件の変化では取り直さない。
  - 列車番号・運用番号の 300ms の遅れと、ダイヤ／向きの変化で捨てる動き（今の spec を両方の欄に広げる）。
- [ ] Step 2〜4: 落ちる → 実装 → 通る（TZ なし・UTC）
- [ ] Step 5: コミット `feat: :sparkles: 管理の列車のページの条件を URL とストアに持つ`

### Task 4: 操作の帯と要約の行

**Files:**
- Modify: `admin-trips.component.{ts,html}` と spec

**Interfaces:**
- Consumes: Task 3 のストア、`RouteStationListState.stations()`（駅名）、Task 2 の options の関数

- [ ] Step 1: 失敗する spec
  - 帯の中の 3 段（spec の図）。種別のチップは全線時刻表で使っている共有のチップ部品（`app-filter-chips` などの実物を探して使う）。
  - 帯を開いたら列車番号の欄に focus（`ControlBandComponent` の公開 signal `open` を `viewChild` で読み、開き終えたら `focus()`）。
  - 時間帯は「何時台」の 2 つの選択欄（選択肢は 4〜25）。グループは「すべて／2 本以上／1 本だけ」。
  - 要約の行に、使っている条件を並べる（例「絞り込み中：各停・二俣川 7〜8時台」）。言い方は運用表の要約の作り（`formatCalendarSummaryPart` と同じファイルの関数群）に合わせる。「解除」でダイヤと向き以外が空。
- [ ] Step 2〜4: 落ちる → 実装 → 通る
- [ ] Step 5: 新しい文言を yomiyasu で推敲し、`page-help.ts` のこのページの説明があれば書き足す
- [ ] Step 6: コミット `feat: :sparkles: 管理の列車のページを種別・駅・時間帯・グループで絞れるようにする`

### Task 5: 一覧の行

**Files:**
- Modify: `admin-trips.component.{ts,html}` と spec

- [ ] Step 1: 失敗する spec: 行に運用番号（「51K・52K」・無ければ空）、停車駅で絞っているときは「<駅名> HH:mm」、行を押すと編集（⋮ の「編集」と同じ URL）。⋮ を押しても行の編集は走らない。
- [ ] Step 2〜4: 落ちる → 実装 → 通る
- [ ] Step 5: 360px は 2 段（1 段目: 番号・種別、右に運用番号とグループの本数。2 段目: 始発 → 終着と停車駅の時刻）。1280px は 1 行で、運用番号・本数・⋮ の順に右に並べる。行は `button` でなく、キーボードでも開けるように `role="link"`／`tabindex="0"`／Enter の扱いを入れるか、`<a>` にする（既存の行のクリックの部品があればそれに合わせる）。
- [ ] Step 6: コミット `feat: :sparkles: 管理の列車の行に運用番号と停車駅の時刻を出し、押すと編集を開く`

### Task 6: グループの窓のつなぐ候補

**Files:**
- Modify: `components/admin-trips-group-dialog/*` と spec、窓を開く所（`openGroupDialog`）

**Interfaces:**
- Consumes: Task 2 の `findGroupCandidates`。窓は開くときに、同じダイヤ・向きで `stationId` 無しの一覧を `TripBlockService.findTripSummaries` で取る（QueryCache で共有される）。駅名は `RouteStationListState`。

- [ ] Step 1: 失敗する spec: 候補の見出しと行（番号・種別・「N 分前／N 分後」・始発 → 終着）、「前につなぐ」「後ろにつなぐ」を押すと、今の「グループに追加」と同じ確認の窓（同じ文言）と同じ書き込み、書いたあとに候補と一覧が取り直される。候補が無いときの文。今の番号を打つ欄と「グループから除外」はそのまま。
- [ ] Step 2〜4: 落ちる → 実装 → 通る
- [ ] Step 5: コミット `feat: :sparkles: グループの窓につなぐ候補を出す`

### Task 7: ほかのページの列車番号から編集を開く

**Files:**
- Create: `src/app/shared/trip-edit/trip-edit-commands.ts` と spec（`admin-trips-navigation.util.ts` の `editTripCommands` をここへ移し、admin-trips はこれを使う）
- Modify: `src/app/shared/trip-label/trip-label.component.ts` と spec
- Modify: `app-trip-label` を置いているページのうち、列車のダイヤの id と trip block の id を持っているもの（`grep -rl "<app-trip-label" src/app` の各ファイル。`train-picker` は列車を選ぶ部品なので対象外）

**Interfaces:**
- Produces: `editTripCommands(trip: { calendarId: string | null; tripBlockId: string }, selected: { calendarId: string; isSpecial: boolean }): unknown[]`（中身は今のまま）。`TripLabelComponent` に `readonly edit = input<{ trip: { calendarId: string | null; tripBlockId: string }; selected: { calendarId: string; isSpecial: boolean } } | null>()`。

- [ ] Step 1: 失敗する spec: 権限あり＋`edit` ありなら、列車番号を押すとメニュー（「全線時刻表で見る」は今の `link` へ、「編集する」は `editTripCommands` の URL へ）。権限なし、または `edit` が無ければ今のリンクのまま（DOM も同じ `<a>`）。`linkClicked` はどちらの項目を選んでも出す。
- [ ] Step 2〜4: 落ちる → 実装 → 通る
- [ ] Step 5: 各ページで `edit` を渡す。ページが持つ列車の DTO にダイヤの id と trip block の id があるものだけ渡し、無いものは渡さずに報告に書く（推測で作らない）。`selected` はそのページで選んでいるダイヤ（運用表・行路図で臨時を選んでいるなら `isSpecial: true` とその id）。
- [ ] Step 6: 触ったページの spec を流す（TZ なし・UTC）
- [ ] Step 7: コミット `feat: :sparkles: 列車番号から管理の編集を開けるようにする`

### Task 8: ADR

**Files:**
- Modify: `docs/adr/0031-admin-trips.md`

- [ ] Step 1: 「2026-12-23 の作り直し」の節を足す。書くこと: 4 つの探し方（ユーザーの言葉）、検索の欄をカードの頭に出す案を見本で退けた理由、運用番号を client で引く理由と本番 DB で確かめた事実、つなぐ候補の条件と手元の DB の数（1757 のうち 1756・5 分以内 1745・別グループ 301）、列車番号のメニューで権限のある人は 1 手増えること、api の ADR-0031 への参照。natural-japanese で書き、yomiyasu で推敲する。
- [ ] Step 2: コミット `docs: :memo: 管理の列車のページの探し方を作り直した決定を書く`
