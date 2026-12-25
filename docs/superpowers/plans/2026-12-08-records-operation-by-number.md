# 運用の記録を運用番号で束ねる 手直しの計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 「ダイヤ × 運用番号」で作った運用の記録のページと api の絞り込みを、運用番号 1 つで束ねる形に直す。

**Architecture:** api は期間の目撃の取得の引数を `operationId` から `operationNumber` に替える（PR #234 の同じブランチ）。client は URL からダイヤを外し、月の各日のダイヤを client で決めて、その日のダイヤにその番号があるかで薄くする日を決める。行路のカードは、月に出てくるダイヤごとに 1 行ずつ並べる。

**Tech Stack:** api: NestJS 12・TypeORM 1.x・class-validator・Vitest。client: Angular 22（standalone・OnPush・signals）・NgRx SignalStore・Jest・Tailwind（`tw-` 接頭辞）。

**Spec:** `docs/superpowers/specs/2026-12-08-records-operation-design.md`（改訂版。2026-12-08 承認）。元の計画 `docs/superpowers/plans/2026-12-08-records-operation.md` で作った実装の上に積む。

## Global Constraints

- URL は `/records/operation;operation_number=70;month=2026-12`。`calendar_id` は使わない（来ても無視する）
- 運用番号 100 は候補から外す
- 日付の境目は 4 時（`toRailwayDateKey`・`railwayDateKey` を使う）
- 各日のダイヤの判定は api の `resolveCalendarIdBySpecificDate` と同じ規則（施行期間の中で、曜日の真偽値が合い type 2 の除外が無い、または type 1 の追加がある）。同じ日に 2 つ以上当たったら、type 1 の追加で当たったダイヤを先にする（それでも 2 つ以上なら `CalendarListState` の並び順で先のもの）
- 画面の文言は次のとおり使う
  - 操作帯の要約: `${operationNumber}運 ${year}年${Number(month)}月`。番号が無いとき「運用番号を選んでください」
  - 番号が月のどのダイヤにも無いとき: 「この月に ${operationNumber}運はありません」
  - 薄いマスの読み上げ: 「運行しない日」（今のまま）
  - 行路の各行の先頭: `formatCalendarLabel(calendar)`（「2026年3月14日改正 平日ダイヤ」の形）
- 形式は「系」を付けずに出す（今のまま）
- 編成の記録のページ（`pages/records/records-formation/`）の振る舞いは変えない
- client の jest は関係する spec だけを流す（`npx jest --no-cache --testPathPatterns=…`）。既定の TZ と `TZ=UTC` の両方で流す。全体は流さない
- api のテストはサンドボックスの外で `npx vitest run <path>`
- コミットは署名付き（サンドボックスの外）。メッセージは `.context/commit-msg.txt` に Write で書き、`git -C <worktree> commit -F` で入れる

## Review Focus

- 改正の境目の月（2026-03）: 3/13 までは前の改正、3/14 からは今の改正のダイヤで判定され、どちらの日にも 70運のマスが出て、行路に 4 行（新しい改正が先）が並ぶ → Task 3 の util の spec と Task 6 のページの spec
- 臨時ダイヤの日（type 1 の追加で臨時ダイヤ、type 2 の除外で平日ダイヤ）: その日のダイヤは臨時ダイヤになり、臨時ダイヤにその番号が無ければ薄くなる → Task 3
- 土休日ダイヤに無い番号（例 99）: 平日のマスは出て、土日・祝日は薄く、形式の日数は平日だけを数える → Task 3・Task 6
- 運用番号を替えたあと、前の番号の目撃・行路・要約が一瞬でも出ない → Task 6
- 今日のダイヤにその番号が無いとき、要約は「最後の目撃」に切り替わり、今日の番号の取得（time-cross-section）を呼ばない → Task 6

---

### Task 1: api の絞り込みを運用番号に替える

**Files（wt-api-records-op）:**
- Modify: `src/libs/operation-sighting/presentation/params/operation-sighting-period.query.ts`
- Modify: `src/libs/operation-sighting/presentation/operation-sighting.v3.controller.ts`（とその spec）
- Modify: `src/libs/operation-sighting/infrastructure/queries/operation-sighting.query.ts`（とその spec）
- Modify: `src/libs/operation-sighting/usecase/operation-sighting.v3.list.service.ts`（とその spec）

**Interfaces:**
- Produces: `GET /v3/operation-sightings/from/:start/to/:end?operationNumber=70`。`operationId` の引数は無くす

- [ ] **Step 1: spec を書き換える（先に落ちるのを見る）**
  - controller: `operationNumber=70` が service に `operationNumber: '70'` で渡る。`operationNumber=`（空）は 422
  - query: `operationNumber` を渡すと `operation.operationNumber = :operationNumber` で絞り、`formationNumber` と同時なら両方で絞る
  - list service: 推定の写しを、その日のダイヤの運用の一覧から引いた番号で絞る。材料は絞らない。別の番号の写しは落ちる
  - 今までの `operationId` の spec は消す
- [ ] **Step 2:** `npx vitest run src/libs/operation-sighting`（サンドボックスの外）で落ちるのを確かめる
- [ ] **Step 3: 実装**
  - 引数: `@IsOptional() @IsString() @IsNotEmpty() operationNumber?: string`
  - query: 今の `operationId` の分岐を `operation.operationNumber = :operationNumber` に替える（join はすでにある）
  - list service: 写しの番号は `dayContext.get(day)?.operations.find((p) => p.operationId === o.operationId)?.operationNumber` で引く。`orderOf` と同じ引き方なので、小さな関数にまとめて両方で使う
- [ ] **Step 4:** 同じテストが通る。`npx tsc --noEmit -p tsconfig.json`、`npx eslint <変えたファイル>` も通る
- [ ] **Step 5: コミット** `refactor: :recycle: 期間の目撃の絞り込みを運用の id から運用番号に替える`

### Task 2: client の取得の引数を運用番号に替える

**Files:**
- Modify: `src/app/libs/operation-sighting/infrastructure/queries/operation-sighting.query.ts`（とその spec）、同じ引数を受け渡している usecase の service（とその spec）

**Interfaces:**
- Produces: 期間の目撃の取得の引数 `operationNumber?: string`（HttpParams の名前も `operationNumber`）。キャッシュの鍵に入れる

- [ ] **Step 1:** spec の `operationId` を `operationNumber` に替える（クエリに付く、値が違えば別のキャッシュ）。落ちるのを見る
- [ ] **Step 2:** 実装を替え、spec が通る（既定・`TZ=UTC`）
- [ ] **Step 3: コミット** `refactor: :recycle: 期間の目撃の取得を運用番号で絞る形に替える`

### Task 3: 日ごとのダイヤと番号の util

**Files:**
- Create: `src/app/pages/records/records-operation/utils/number-calendar.util.ts`（と spec）

**Interfaces:**
- Consumes: `isServiceDay`（`utils/operation-calendar.util.ts`）、`toOperationSelectOptions`（`src/app/shared/operation-select-options.util.ts`）
- Produces:
  - `resolveDayCalendars(params: { month: string; calendars: readonly CalendarDetailsDto[]; calendarDates: readonly CalendarDateDetailsDto[] }): Record<string, string>` — 月の各日（'YYYY-MM-DD'）→ その日のダイヤの id。当たらない日は入れない
  - `buildNumberDays(params: { dayCalendars: Record<string, string>; operationsByCalendar: Readonly<Record<string, readonly OperationDetailsDto[]>>; operationNumber: string }): Record<string, boolean>` — その日のダイヤにその番号があれば true。運用の一覧をまだ持っていないダイヤの日は入れない
  - `numberMonthBounds(calendars: readonly CalendarDetailsDto[], todayKey: string): { min: string; max: string }` — min は一番古い `startDate` の月、max は今日の月。ダイヤが無ければ min = max = 今日の月
  - `currentRevisionCalendars(calendars: readonly CalendarDetailsDto[], todayKey: string): CalendarDetailsDto[]` — 今日の時点で施行中のダイヤのうち、一番新しい `startDate` と同じ改正のもの（臨時ダイヤを含む）。`buildCalendarChoices` が改正を束ねている規則を使い回す
  - `buildNumberChoices(operations: readonly OperationDetailsDto[]): OperationDetailsDto[]` — 番号が同じものは 1 つにまとめ、100 を外す。並べ方は `toOperationSelectOptions` にそろえる
  - `buildRouteRows(params: { dayCalendars: Record<string, string>; calendars: readonly CalendarDetailsDto[]; operationsByCalendar: …; operationNumber: string }): { calendar: CalendarDetailsDto; operation: OperationDetailsDto }[]` — 月に出てくるダイヤのうち、その番号があるもの。並びは `startDate` の新しい順、同じ改正の中は `calendars` の並び順

- [ ] **Step 1: spec を書く**（Review Focus の 1〜3 をここで押さえる）
  - 2026-03: 平日ダイヤ（2025-03-15 改正）と平日ダイヤ（2026-03-14 改正）で、3/13 は前の改正、3/16 は今の改正の id になる
  - type 1 で臨時ダイヤ・type 2 で平日ダイヤの日は、臨時ダイヤの id になる
  - 土休日ダイヤに 99 が無いとき、`buildNumberDays` は土曜が false、平日が true
  - `buildRouteRows` は 2026-03 で 4 行、先頭が 2026-03-14 改正の平日ダイヤ
  - `buildNumberChoices` は重複をまとめ、100 を外す
  - `numberMonthBounds` は一番古い施行日の月と今日の月を返す
- [ ] **Step 2:** 落ちるのを見る
- [ ] **Step 3:** 実装する
- [ ] **Step 4:** 通る（既定・`TZ=UTC`）
- [ ] **Step 5: コミット** `feat: :sparkles: 運用の記録で日ごとのダイヤと運用番号を決める関数を足す`

### Task 4: ストアとサービスを運用番号の形にする

**Files:**
- Modify: `stores/records-operation.store.ts`・`services/records-operation.service.ts`（と spec）

**Interfaces:**
- Produces（ストア）:
  - 消す: `calendarId`・`operationId`・`operations`・`operationsFor`・`operationsError`
  - 足す: `operationNumber: string | null`、`operationsByCalendar: Record<string, OperationDetailsDto[]>`、`operationsErrorCalendars: string[]`、`tripsByOperation: Record<string, OperationTripsDto>`
  - 替える: `sightingsFor: { operationNumber: string; month: string } | null`、`summaryFor: string | null`（運用番号）。`tripsFor`・`trips` は消す
  - `startMonth(params: { operationNumber: string; month: string })`
- Produces（サービス）:
  - `fetchOperations(calendarId: string): Observable<void>` — すでに持っているダイヤは取り直さない。失敗したら `operationsErrorCalendars` に足す
  - `fetchMonth(params: { operationNumber: string; month: string; force?: boolean })`
  - `fetchCalendarDates(params: { month: string })`（今のまま）
  - `fetchSummary(operationNumber: string)`
  - `fetchTrips(operationId: string): Observable<void>` — すでに持っている運用は取り直さない
- 古いデータを読まない守り（`*For` と URL の値を突き合わせる形）は今のまま続ける

- [ ] **Step 1:** spec を書き換える（落ちるのを見る）。`fetchOperations` と `fetchTrips` は同じ id で 2 回呼んでも 1 回しか取らない。`fetchMonth` は `operationNumber` で取得の関数を呼ぶ
- [ ] **Step 2:** 実装し、通る（既定・`TZ=UTC`）
- [ ] **Step 3: コミット** `refactor: :recycle: 運用の記録のストアとサービスを運用番号の形にする`

この時点ではページ本体が古い形のままで、tsc の app が落ちてよい。Task 6 まで続けて直す（ページの spec も Task 6 で直す）。

### Task 5: 操作帯・要約・行路の部品を運用番号の形にする

**Files:**
- Modify: `components/records-operation-controls/*`・`components/records-operation-summary/*`・`components/records-operation-route/*`

**Interfaces:**
- controls: 入力は `operations: readonly OperationDetailsDto[]`（`buildNumberChoices` の結果）と `operationNumber: string | null`、出力は `operationNumberChange`。ダイヤの選択（`calendars`・`calendarId`・`calendarChange`）は消す
- summary: `calendarLabel` と `calendarId` を消す。見出しは大きな `app-operation-number-tag` だけ。今日の目撃も最後の目撃も無いときは「この月の目撃はありません」だけを出し、時刻表へのリンクは出さない（どの日の時刻表か決まらないため）
- route: 入力を `rows: readonly { calendarLabel: string; calendarId: string; trips: OperationTripsDto }[]` と `operationNumber`・`stations` にする。行ごとに先頭へダイヤの名前、続けて始発駅と出庫・終着駅と入庫、右に「運用別時刻表で見る」（`['/timetable', 'operation', { operation_number, calendar_id }]`）。カードの見出し「行路」は 1 つ

- [ ] **Step 1:** 各部品の spec を書き換える（落ちるのを見る）。route は 2 行のとき 2 つのリンクがそれぞれのダイヤの id を持つ
- [ ] **Step 2:** 実装し、通る（既定・`TZ=UTC`）
- [ ] **Step 3: コミット** `refactor: :recycle: 運用の記録の操作帯・要約・行路を運用番号の形にする`

### Task 6: ページ本体と周りをつなぎ直す

**Files:**
- Modify: `records-operation.component.{ts,html,spec.ts}`、`utils/operation-page.util.ts`（と spec）、`utils/operation-calendar.util.ts`（と spec）
- Modify: `src/app/pages/timetable/timetable-operation/components/timetable-operation-header/*`
- Modify: `src/app/layout/page-help/page-help.ts`（と spec）

**Interfaces:**
- Consumes: Task 3〜5 の全部

- [ ] **Step 1: ページの spec を書き換える（落ちるのを見る）。** 少なくとも次を確かめる
  - `operation_number` が無いときは「運用番号を選んでください」、`calendar_id` だけ来ても同じ
  - 2026-03 で 3/13 と 3/16 の両方に 70運のマスが出て、行路が 4 行並ぶ
  - 土休日ダイヤに無い番号では土日が薄く、形式の日数は平日だけを数える
  - 月のどのダイヤにも番号が無いと「この月に 99運はありません」
  - 番号を替えたとき、前の番号の目撃・行路・要約を出さない（ストアに前の番号の分を入れておいて確かめる）
  - 今日のダイヤにその番号が無いと、`fetchSummary` を呼ばず「最後の目撃」を出す
  - 月送りで骨組みに戻らない（今の spec を番号の形に直す）
- [ ] **Step 2: ページを直す**
  - URL から `calendar_id` を読まない。今日のダイヤを既定にする置き換え（`replaceUrl`）も消す
  - 取る順: ダイヤの一覧（`CalendarListState`）→ 月のダイヤの日 → `resolveDayCalendars` → 月に出てくるダイヤと今の改正のダイヤの運用一覧（`fetchOperations`）→ `buildRouteRows` の各運用の行路（`fetchTrips`）。目撃（`fetchMonth`）と、今日のダイヤにその番号があるときの要約（`fetchSummary`）は並べて取る
  - 骨組みは、その番号を開いて最初の月で、ダイヤの日・月のダイヤの運用一覧・行路・（要るなら）要約が揃うまで。同じ番号で月を移る間は戻さない（今の `#settledOperationId` の考えを番号で持つ）
  - 薄くする日は `buildNumberDays`、形式の日数と要約の最後の目撃もその日だけで数える
  - 月の範囲は `numberMonthBounds`
  - 境目のリンク（`findAdjacentCalendar`・`findBoundary`・`buildBoundaryLink`）と、ダイヤの選択肢・月の範囲の古い関数（`buildCalendarChoices`・`operationMonthBounds`）は、使う所が無くなるので spec ごと消す
  - 操作帯の要約と空の状態の文言は Global Constraints のとおり
- [ ] **Step 3: 運用別時刻表の見出しのリンク**を `['/records', 'operation', { operation_number, ...(month ? { month } : {}) }]` にする。番号があれば出す（`calendarId` は要らない）。spec を直す
- [ ] **Step 4: page-help の 3 行**を次に替える（spec の文字の確かめも合わせる）
  - 「1 つの運用番号に、1 か月の各日にどの編成が入ったかを、カレンダーに並べたページです。平日ダイヤと土休日ダイヤの日が同じカレンダーに並びます。」
  - 「上部の帯で運用番号を選びます。目撃のある日のマスを選択すると、その日の運用別時刻表へ移動します。」
  - 「「?」付きの編成番号は、同じ日の引き継ぎから推定したものです。薄いマスは、その日のダイヤにこの運用番号が無い日です。」
- [ ] **Step 5: 確かめる。** records-operation 配下・運用別時刻表の見出し・page-help の spec（既定・`TZ=UTC`）、`npx tsc --noEmit -p tsconfig.app.json`、`-p tsconfig.spec.json`、`npx ng lint`、決まりのテスト（`--testPathPatterns='src/app/[^/]+\.spec\.ts$'`）
- [ ] **Step 6: コミット** `feat: :sparkles: 運用の記録を運用番号で束ねて出す`
