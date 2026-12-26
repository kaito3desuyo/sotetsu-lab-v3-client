# 時刻表・ダイヤグラム・列車位置情報で臨時ダイヤを選ぶ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 全線時刻表・駅別時刻表・ダイヤグラム（ダイヤで選ぶ）・列車位置情報（時刻指定）と 2 つの検索の欄で臨時ダイヤ S を選べるようにし、選んだら S の日に走る列車の全部を出す。

**Architecture:** 運用表の仕組み（ADR-0030 の `shared/calendar-selection/`、URL の `calendar_id=<親>;special_id=<S>`）をそのまま 4 つのページに広げる。列車は親を `includeSpecials: true` で取り、`shared/special-day/` の関数で S の日に走らない列車（S が置き換える列車・S でない臨時の列車）を外す。運用は api の `asSpecial=<S>` で取る。api は変えない。

**Tech Stack:** Angular 22・NgRx SignalStore・Jest 30・Tailwind（`tw-` 接頭辞）・Angular Material

**Spec:** `docs/superpowers/specs/2026-12-26-special-day-selection-design.md`

## Global Constraints

- 選択肢は `buildCalendarOptions(calendars, specials)`、値は `encodeCalendarSelection`、URL は `calendarSelectionUrlParams`、読むのは `readCalendarSelectionParams`（すべて `src/app/shared/calendar-selection/calendar-selection.util.ts`）。新しく作らない。
- 臨時の行は名前を字下げして書く（`tw-pl-4`）。見本は `src/app/pages/operation/operation-table/components/operation-table-filter/`。
- 読めない URL（`special_id` だけある・UUID でない）は、そのページの今の「見つからない」表示にする。`special_id` の臨時が親の臨時の一覧に無いときも、取ってから同じ表示にする。
- S を選んだときは ◇ を出さない。S の列車に ◆ を付け、注記は S の 1 行だけにする。
- 要約の帯と題名は、親のダイヤ名のあとに S の名前を足す（運用表と同じ書き方。`operation-table` の要約の作り方を見本にする）。
- CDN のタグは `calendarCacheTag(親)` と `calendarCacheTag(S)` の両方。SSR の受け渡し（TransferState の鍵）は `specialId` も合うときだけ使う。圏外用の保存の条件に `specialId` を足す。
- 画面の文言は `docs/style-profile.md` の文体。
- コンポーネントは OnPush・standalone・`inject()`・private は `#`。store は CLAUDE.md の「標準ページ構成パターン」に従う。
- 試験は `npx jest --testPathPatterns=<file>` でファイルを絞って流す（全体は流さない）。端末の時刻帯と `TZ=UTC` の両方で流す。サンドボックスの外で流す。
- コミットは GPG 署名（`git commit -S -F <file>`）、Conventional Commits＋絵文字の日本語（例: `feat: :sparkles: 全線時刻表で臨時ダイヤを選べるようにする`）。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`。
- npm install・素の git stash・パイプでつないだ git コマンドはしない。

## Review Focus

1. 親が 2 つある臨時 S を、2 つ目の親の下から選んだとき。列車も運用も、選んだ親（URL の `calendar_id`）で取ること。
2. S を選んでから定期に戻したとき（`special_id` が URL から消える）。前の S の ◆・注記・題名・外した列車が残らないこと。
3. 臨時の一覧が取れなかったとき。定期の選択と表示は今のまま動き、`special_id` 付きの URL は「見つからない」にならず、取れた時点で正しく出ること（取れないままなら親の定期の姿で出してよい）。
4. replace の S で、親の列車に写した S の運用の行があるとき。運用番号は S の運用の行から引くこと（`asSpecial` の運用で範囲を作る）。
5. SSR の HTML が親だけの条件で作られたあと、ブラウザが S 付きの URL で開いたとき。受け渡しの中身を使わず取り直すこと。

---

### Task 1: S の日に走る列車を選ぶ関数と、S の日の運用の範囲

**Files:**
- Create: `src/app/shared/special-day/special-day-trips.util.ts`
- Test: `src/app/shared/special-day/special-day-trips.util.spec.ts`
- Modify: `src/app/shared/special-trip-note/special-trip-note.service.ts`（`fetchOperationScope`）
- Test: `src/app/shared/special-trip-note/special-trip-note.service.spec.ts`

**Interfaces:**
- Produces:
  - `interface SpecialDayFilter { specialId: string; specialCalendarIds: ReadonlySet<string>; replacedTripIds: ReadonlySet<string> }`
  - `specialDayFilterOf(context: SpecialTripContext | null, specialId: string | null): SpecialDayFilter | null` — `specialId` が null、`context` が null、または `context.specials` に `specialId` が無ければ null。`specialCalendarIds` は `context.specials` の全部の id、`replacedTripIds` は S の `replacedTripIds`。
  - `isTripOnSpecialDay(trip: { tripId: string; calendarId?: string | null }, filter: SpecialDayFilter | null): boolean` — filter が null なら true。S が置き換える列車は false。`calendarId` が `specialCalendarIds` にあって S でない列車は false。ほかは true（親の列車と、S が置き換えない運休日つきの列車は残す）。
  - `filterTripBlocksForSpecialDay<T extends { tripId: string; calendarId?: string | null }, B extends { trips: readonly T[] }>(blocks: readonly B[], filter: SpecialDayFilter | null): B[]` — 各ブロックの `trips` を絞り、列車が 0 本になったブロックを外す。filter が null なら同じ配列を返す。ブロックは `{ ...block, trips }` で作り直す（元を変えない）。
  - `narrowContextToSpecial(context: SpecialTripContext | null, specialId: string | null): SpecialTripContext | null` — `specialId` が null なら `context` のまま。S があれば `{ openCalendarId, specials: [S], cancelDates: null }`。S が無ければ null。
  - `SpecialTripNoteService.fetchOperationScope(openCalendarId: string, context$: Observable<SpecialTripContext | null>, specialId: string | null = null): Observable<CalendarOperationScope>` — `specialId` が null なら今のまま。あれば `findManyByCalendarId({ calendarId: openCalendarId, asSpecial: specialId })` の 1 回だけを取り、`openCalendarId` と `specialId` の両方をその運用に結ぶ（ほかの臨時の運用は取らない）。取れなければ空。

- [ ] **Step 1: 試験を書く**（`special-day-trips.util.spec.ts`）

列車 4 本の組で、S = `s1`（replacedTripIds `['r1']`）、別の臨時 `s2`、親 `p`、運休日つき `c`:

```ts
const trips = [
  { tripId: 'a', calendarId: 'p' },   // 親の列車 → 残る
  { tripId: 'r1', calendarId: 'c' },  // S が置き換える → 外す
  { tripId: 'r2', calendarId: 'c' },  // 別の臨時が置き換える運休日つき → 残る
  { tripId: 'x', calendarId: 's1' },  // S の列車 → 残る
  { tripId: 'y', calendarId: 's2' },  // 別の臨時の列車 → 外す
];
```

- `isTripOnSpecialDay` が上のとおりに true/false を返す。filter が null ならすべて true。
- `specialDayFilterOf(context, 's1')` が `specialCalendarIds` = {s1, s2}・`replacedTripIds` = {r1}。`'zz'`（一覧に無い）と null では null。
- `filterTripBlocksForSpecialDay`: `[{ trips: [r1] }, { trips: [a, y] }]` → `[{ trips: [a] }]`。元の配列とブロックを変えない。
- `narrowContextToSpecial(context, 's1')` の `specials` が s1 だけで `cancelDates` が null。`'zz'` で null。null を渡すと `context` そのもの。
- `buildSpecialTripMarks(narrowContextToSpecial(context, 's1'), [a, r2, x], 'p')` で、x だけが `'special'`、r2 に印が付かない（既存の関数との組み合わせの確認）。

`special-trip-note.service.spec.ts` に足す:
- `specialId` を渡すと、`OperationService.findManyByCalendarId` が `{ calendarId: 'p', asSpecial: 's1' }` で 1 回だけ呼ばれ、範囲の `idsByCalendarId` の `p` と `s1` が同じ運用の集合になる。
- `specialId` を渡さないときは今の試験のまま通る。

- [ ] **Step 2: 流して落ちるのを見る**

Run: `npx jest --testPathPatterns='src/app/shared/(special-day|special-trip-note)/'`
Expected: FAIL（`special-day-trips.util` が無い、`asSpecial` で呼ばれない）

- [ ] **Step 3: 実装する**（上の Interfaces のとおり）

- [ ] **Step 4: 流して通るのを見る**（同じ命令を `TZ=UTC` でも）

Expected: PASS

- [ ] **Step 5: コミット** `feat: :sparkles: 臨時ダイヤの日に走る列車と運用を選ぶ関数を足す`

---

### Task 2: 2 つの検索の欄に臨時ダイヤを並べる

**Files:**
- Modify: `src/app/shared/timetable-search-card/timetable-search-card.component.{ts,html}`・spec
- Modify: `src/app/shared/operation-search-card/operation-search-card.component.{ts,html}`・spec
- Modify: 検索の欄を置くページの route（トップは `src/app/pages/dashboard/` の route。全線・駅別時刻表は Task 3・4 で足すので、ここではトップだけ）に `specialCalendars: specialCalendarListResolver`
- Modify: 2 つの欄を置くページのテンプレート（`dashboard-collapsible-cards`・全線・駅別時刻表の操作帯）で、今の `[calendarId]` の隣に `[specialId]` を渡す（全線・駅別は Task 3・4 で store に `specialId` ができてから渡す。ここでは入力を足すだけ）

**Interfaces:**
- Consumes: `buildCalendarOptions`・`encodeCalendarSelection`・`decodeCalendarSelection`・`calendarSelectionUrlParams`、`SpecialCalendarListState.specials`
- Produces: 2 つの部品に `readonly specialId = input<string | null>(null)`。時刻表の欄の `calendarId` フォームの値は `encodeCalendarSelection` の文字列になる。

挙動:
- 選択肢は `buildCalendarOptions(CalendarListState.calendars(), SpecialCalendarListState.specials())`。臨時の行は `tw-pl-4`。閉じた欄には臨時の名前だけを出す（運用表の欄と同じ）。
- 初期値は、`calendarId` 入力があれば `{ calendarId, specialId }`、無ければ今と同じ今日の定期ダイヤ（`TodaysCalendarListState.todaysCalendarId()`・`specialId` は null）。
- 時刻表の欄で臨時を選んで検索したら、全線・駅別時刻表へ `calendarSelectionUrlParams` の値を付けて移る。運用の欄は、運用表・行路図へ同じく付けて移る（行路図は今の `operation_id` の扱いのまま。運用の一覧は `findManyByCalendarId({ calendarId, asSpecial })` で取る）。

- [ ] **Step 1: 試験を書く**（2 つの spec に）
  - 臨時 S（親 P）が一覧にあると、選択肢に `P` と `P:S` が並び、`P:S` の行に `tw-pl-4` が付く。
  - `P:S` を選んで検索すると、`router.navigate` が `calendar_id: P, special_id: S` を付けて呼ばれる。`P` なら `special_id` が付かない。
  - `calendarId` に P、`specialId` に S を渡すと、`P:S` が選ばれている。
  - 運用の欄で `P:S` を選ぶと、運用の一覧を `asSpecial: S` で取る。
- [ ] **Step 2: 流して落ちるのを見る** — Run: `npx jest --testPathPatterns='src/app/shared/(timetable|operation)-search-card/'` / Expected: FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも。dashboard の spec も流す: `--testPathPatterns='src/app/pages/dashboard/'`）
- [ ] **Step 5: コミット** `feat: :sparkles: 検索の欄で臨時ダイヤを選べるようにする`

---

### Task 3: 全線時刻表で臨時ダイヤを選ぶ

**Files:**
- Modify: `src/app/pages/timetable/timetable-all-line/timetable-all-line.component.{ts,html}`・`timetable-all-line.route.ts`・`stores/timetable-all-line.store.ts`・`services/timetable-all-line.service.ts`・`utils/timetable-all-line-summary.util.ts`・それぞれの spec
- 全線時刻表のダイヤの欄（操作帯の `timetable-search-card` に `[specialId]` を渡す）

**Interfaces:**
- Consumes: Task 1 の 5 つ、Task 2 の `specialId` 入力
- Produces: store に `specialId: string | null`（初期値 null）と `setCalendarSelection(selection: CalendarSelection | null)`（calendarId と specialId を一度に書く）

挙動:
- URL は `readCalendarSelectionParams` で読む。`invalid` は今の `#markNotFound()`。
- URL にダイヤが無いときは今のまま今日の定期ダイヤで開く（`todaysSelection()` は使わない。設計書「URL にダイヤが無いとき」）。定期を開いたときの表（臨時を混ぜて ◆・◇ と注記）も今のまま。
- 列車は今と同じ `findManyByFilter({ includeSpecials: true, ... })`。表に出す列車は `filterTripBlocksForSpecialDay(blocks, specialDayFilterOf(specialTripContext(), specialId))` で絞る。絞る場所は store の computed（`sortedBlocks` の元）にし、取得の結果はそのまま持つ（S を替えても取り直さない）。
- 臨時の文脈は今のまま親で取る。印と注記には `narrowContextToSpecial(context, specialId)` を渡す。文脈が届いて S が一覧に無ければ「見つからない」表示。文脈が取れなかった（null）ときは親の定期の姿で出す。
- 運用の範囲は `fetchOperationScope(calendarId, context$, specialId)`。
- 要約の帯・題名・meta にSの名前を足す。CDN のタグに S を足す。`AllLinePayload` に `specialId` を足し、合わなければ使わない。圏外用の保存の条件に `specialId`。
- ダイヤを替える処理（`onCalendarChange`）は encode した値を受け、`calendarSelectionUrlParams` で移る。今日のボタンには `specialId` を渡さない（今と同じく今日の定期へ移る）。
- route の resolve に `specialCalendars: specialCalendarListResolver`。

- [ ] **Step 1: 試験を書く**（component・store・summary の spec に）
  - URL `calendar_id=P;special_id=S;trip_direction=0` で開くと、S が置き換える列車が表に無く、S の列車に ◆、注記が S の 1 行だけ、◇ が無い。
  - `special_id` だけの URL と、文脈に S が無い URL で「見つからない」。
  - S → 定期へ移ると、外した列車が戻り、題名から S の名前が消える。
  - 要約の帯と題名に「親の名前 S の名前」が入る。
  - 受け渡しの鍵の `specialId` が URL と違うと使わない。
  - 運用の範囲を `asSpecial` で取る（service の spec）。
- [ ] **Step 2: 流して落ちるのを見る** — Run: `npx jest --testPathPatterns='src/app/pages/timetable/timetable-all-line/'` / Expected: FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも）
- [ ] **Step 5: コミット** `feat: :sparkles: 全線時刻表で臨時ダイヤを選べるようにする`

---

### Task 4: 駅別時刻表で臨時ダイヤを選ぶ

**Files:**
- Modify: `src/app/pages/timetable/timetable-station/` の component・route・store・service・`utils/timetable-station-summary.util.ts`・それぞれの spec

**Interfaces:**
- Consumes: Task 1、Task 2、Task 3 で決めた store の形（`specialId`・`setCalendarSelection`）
- Produces: なし

挙動は Task 3 と同じ。駅別時刻表は URL に `calendar_id` が無いと今日のダイヤへ URL を移す（`replaceUrl`）。移る先は今のまま今日の定期ダイヤ（`special_id` を付けない）。前後の駅・向きを替えるリンク（今 `calendar_id: this.calendarId()` を付けている所）は、`special_id` も引き継ぐ。

- [ ] **Step 1: 試験を書く** — Task 3 の Step 1 と同じ 6 つを駅別時刻表で。加えて、向きを替えるリンクが `special_id` を引き継ぐ。
- [ ] **Step 2: 流して落ちるのを見る** — Run: `npx jest --testPathPatterns='src/app/pages/timetable/timetable-station/'` / Expected: FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも）
- [ ] **Step 5: コミット** `feat: :sparkles: 駅別時刻表で臨時ダイヤを選べるようにする`

---

### Task 5: ダイヤグラムの「ダイヤで選ぶ」で臨時ダイヤを選ぶ

**Files:**
- Modify: `src/app/pages/train-diagram/` の component・route・store・service・`components/train-diagram-controller/`・`utils/train-diagram-url.util.ts`・`utils/train-diagram-summary.util.ts`・それぞれの spec

**Interfaces:**
- Consumes: Task 1（`SpecialDayFilter` 系）
- Produces: store に `specialId`

挙動:
- 操作の欄の「ダイヤで選ぶ」の選択肢を `buildCalendarOptions` にする。「日付で選ぶ」と引数なし（今日の日付）は今のまま。
- URL は `calendar_id=P;special_id=S`（`train-diagram-url.util.ts` の組み立てと読み取りに `special_id` を足す。`date` と `special_id` は一緒に使わない。`special_id` と `date` が両方あれば「見つからない」）。
- S のときは、列車を `findManyByCalendarId({ calendarId: P, includeSpecials: true })` で取り、S の一覧（`SpecialCalendarListState` から S を引く。一覧に無ければ「見つからない」）から `SpecialDayFilter` を作って絞る。`specialCalendarIds` は一覧のうち親に P を持つ臨時の id。
- 運用とつながりは `findManyByCalendarId({ calendarId: P, asSpecial: S })` と `findManyItineraryLinks({ calendarId: P, asSpecial: S })`。
- S の列車は、日付で開いたときと同じく破線で描く（今の「その日の臨時ダイヤ」の集合に S を入れる）。
- 要約に S の名前。CDN のタグに S。route の resolve に `specialCalendarListResolver`。

- [ ] **Step 1: 試験を書く**
  - URL 読み書き: `calendar_id=P;special_id=S` を読めて書ける。`special_id` だけ・`date` と一緒は invalid。
  - S で開くと、S が置き換える列車と別の臨時の列車の線が無く、S の列車が破線。
  - 運用とつながりを `asSpecial: S` で取る。
  - 操作の欄に臨時の行が字下げで並び、選ぶと URL が `special_id` 付きになる。
- [ ] **Step 2: 流して落ちるのを見る** — Run: `npx jest --testPathPatterns='src/app/pages/train-diagram/'` / Expected: FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも）
- [ ] **Step 5: コミット** `feat: :sparkles: ダイヤグラムで臨時ダイヤを選べるようにする`

---

### Task 6: 列車位置情報の時刻指定で臨時ダイヤを選ぶ

**Files:**
- Modify: `src/app/pages/train-location/` の component・route・store・service・`components/train-location-controller/`・`utils/train-location-summary.util.ts`・それぞれの spec

**Interfaces:**
- Consumes: Task 1
- Produces: store に `specialId`

挙動:
- 時刻指定の欄の選択肢を `buildCalendarOptions` にする。「今の時刻」は今のまま（その日のダイヤの組で取る）。
- URL は `calendar_id=P;special_id=S`。時刻指定でない（今の時刻）ときは `special_id` を読まない。`special_id` だけは「見つからない」。
- S のとき、列車は `findManyByCalendarId({ calendarId: P, includeSpecials: true })` を `SpecialDayFilter`（Task 5 と同じ作り方）で絞る。運用は `findManyByCalendarId({ calendarId: P, asSpecial: S })`、つながりは `findManyItineraryLinks({ calendarId: P, asSpecial: S })`。
- S の列車の札に ◆（今の時刻のときに臨時の列車へ付けている印と同じ判定 `isSpecialCalendarTrip` に S の id を入れる）。
- 要約に S の名前。圏外用の保存や端末の設定（`train-location-storage.util.ts`）に `calendarId` を保存していれば `specialId` も一緒に保存する。route の resolve に `specialCalendarListResolver`。

- [ ] **Step 1: 試験を書く**
  - 時刻指定で S を選ぶと、S が置き換える列車の札が出ず、S の列車の札に ◆。
  - 運用とつながりを `asSpecial: S` で取る。
  - 今の時刻のときは `special_id` があっても今の取り方のまま。
  - 欄に臨時の行が並び、選ぶと URL が `special_id` 付きになる。
- [ ] **Step 2: 流して落ちるのを見る** — Run: `npx jest --testPathPatterns='src/app/pages/train-location/'` / Expected: FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも）
- [ ] **Step 5: コミット** `feat: :sparkles: 列車位置情報の時刻指定で臨時ダイヤを選べるようにする`

---

### Task 7: 運用別時刻表をダイヤで開いたときに臨時ダイヤを選ぶ

2026-12-26 にユーザーが足すと決めた（「入れて」）。列車位置情報などの運用番号の札は、臨時を選んでいれば `calendar_id=P;special_id=S` を付けて運用別時刻表へ飛ぶ（Task 6）。今の運用別時刻表は `special_id` を読まない。

**Files:**
- Modify: `src/app/pages/timetable/timetable-operation/` の component・route・store・service・`components/timetable-operation-controls/`・`components/timetable-operation-header/`（題名・要約）・それぞれの spec

**Interfaces:**
- Consumes: `buildCalendarOptions`・`readCalendarSelectionParams`・`calendarSelectionUrlParams`、Task 5 の `findSpecialOfCalendar`
- Produces: store に `specialId`

挙動:
- `date` で開いたとき・URL に何も無いとき（今日の日付へ移る）は今のまま。`special_id` は `date` が無く `calendar_id` があるときだけ読む。`special_id` だけ・UUID でないは「見つからない」。
- ダイヤの欄（controls の `calendar-select`）を `buildCalendarOptions` にする。臨時の行は `tw-pl-4`、値は encode した文字列。選ぶと URL に `special_id` が付き外れる。
- S のとき: 運用の一覧は `findManyByCalendarId({ calendarId: P, asSpecial: S })`、列車は `findOneWithTrips({ operationId, asSpecial: S })`、つながりは `findManyItineraryLinks({ calendarId: P, asSpecial: S })`、時刻は P と S のダイヤの分を取る。運用番号が S の日の運用に無ければ、今の「運用が無い」表示。
- 臨時の一覧が取れていて `findSpecialOfCalendar` が null（S が無い・親に P が無い）なら「見つからない」。一覧が取れていないときは `asSpecial` を付けたまま取る（api が組を確かめ、合わなければ 422）。
- S の列車に ◆（今の `specialCalendarIds` の判定に S を入れる）。題名と要約に S の名前。CDN のタグに S。圏外用の保存の条件に、S のときだけ `specialId`。route の resolve に `specialCalendarListResolver`。

- [ ] **Step 1: 試験を書く**
  - URL `operation_number=16K;calendar_id=P;special_id=S` で、運用の一覧・列車・つながりを `asSpecial: S` で取る。
  - `special_id` だけ・親子でない組で「見つからない」。`date` があると `special_id` を読まない。
  - 欄に臨時の行が字下げで並び、選ぶと URL に `special_id` が付く。定期へ戻すと外れる。
  - 題名に S の名前が入る。圏外用の保存の条件に S のときだけ `specialId`。
- [ ] **Step 2: 流して落ちるのを見る** — Run: `npx jest --testPathPatterns='src/app/pages/timetable/timetable-operation/'` / Expected: FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも）
- [ ] **Step 5: コミット** `feat: :sparkles: 運用別時刻表で臨時ダイヤを選べるようにする`

---

### Task 8: ADR と全体の確かめ

**Files:**
- Create: `docs/adr/0033-special-day-selection-on-timetables.md`（ADR-0030 と同じ形。決定・退けた案 B・結果）
- Modify: `docs/adr/0028-daily-calendar-set-reads.md` は変えない（新しい ADR から参照する）

- [ ] **Step 1:** ADR を書く。決定は設計書の「作り方」を写す。
- [ ] **Step 2:** 試験をまとめて流す: `npx jest --testPathPatterns='src/app/(shared|pages/(timetable|train-diagram|train-location|dashboard|operation))/'`（端末の時刻帯と `TZ=UTC`）。`design-*.spec` と `button-voice.spec` も流す。`npx tsc -p tsconfig.app.json --noEmit` と `npx tsc -p tsconfig.spec.json --noEmit` と `npx eslint` を、触ったファイルにかける。
Expected: すべて通る
- [ ] **Step 3: コミット** `docs: :memo: 時刻表などで臨時ダイヤを選ぶ ADR を書く`
