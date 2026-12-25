# 臨時ダイヤの日の運用表と行路図（client） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 運用表と行路図のダイヤを選ぶ欄に臨時ダイヤを並べ、選んだ臨時を api の `asSpecial` に渡して、その日の運用を出す。

**Architecture:** 選んだダイヤを「親の定期ダイヤ＋臨時（無ければ null）」の組（`CalendarSelection`）で持つ。欄の並び・URL の読み書き・今日の臨時の選び方は、2 つのページで使う I/O の無い関数にまとめる。臨時ダイヤの一覧は新しい global state（`SpecialCalendarListState`）で持ち、今日の臨時は `TodaysCalendarListState` に足す。取得・SSR の受け渡し・圏外用の保存・CDN のタグは、`calendarId` と並べて `specialId` を持たせる。

**Tech Stack:** Angular 22・@ngrx/signals・SSR・Jest

**Spec:** `docs/superpowers/specs/2026-12-22-special-day-operations-design.md`（2026-12-22 にユーザーが承認）。api の口は api の同じ名前の spec と計画にある。

## 計画で決めたこと

1. **欄の値は文字列にまとめる。** `mat-select` の値は 1 つなので、定期は `<親>`、臨時は `<親>:<S>` の文字列にする（`encodeCalendarSelection`・`decodeCalendarSelection`）。親が 2 つある臨時は、親ごとに別の値になる。
2. **欄の並び。** 定期ダイヤの今の並び（`CalendarListState`）のあとに、その親を持つ臨時を `startDate` の昇順、同じなら `calendarName` の順で続ける。臨時の行の見た目（字下げ・名前の書き方）は Task 9 の画面の確認で決める。まず `calendarName` を `tw-pl-4` で字下げした形で作る。
3. **臨時ダイヤの一覧を取る場所。** 2 つのページの route の resolve で `SpecialCalendarListState.fetch()` を呼ぶ（サーバーでも呼ぶ。選んだ臨時の名前を SSR の欄に出すため）。`initialDataResolver` には入れない（ほかのページで取らない）。中身は `CalendarService.findManySpecial()`（`QueryCache` 付き）。
4. **今日の臨時。** `TodaysCalendarListState.fetch()` で、今は捨てている `kind === 'special'` の行を `todaysSpecials` に持つ。URL にダイヤが無いときに選ぶ組は `pickTodaysSelection(todaysRegularIds, todaysSpecials)` で決める。臨時がちょうど 1 つなら、その臨時の親のうち今日の定期ダイヤに入るもの（無ければ親の先頭）と S。それ以外は今日の定期ダイヤだけ（spec「URL」）。
5. **「今日」のボタン。** `TodayCalendarButtonComponent` に省略できる `specialId` 入力を足す。`specialId` を渡されたとき（運用表と行路図）は、今の選択が `pickTodaysSelection` の組と同じなら押せない。押したときに流す値は今と同じ親の id で、ページは `pickTodaysSelection` の組に移る。`specialId` を渡さないページ（時刻表 2 つ）は今と同じに動く。
6. **読めない URL。** `special_id` が UUID でない、`special_id` があるのに `calendar_id` が無い → `readUrlParam` の `invalid` と同じく見つからない表示。`special_id` の臨時が無い、または `calendar_id` が S でも S の親でもない → 取ってから見つからない表示（今の「ダイヤが無い」と同じ扱い。api も 422 を返す）。
7. **行路図のダイヤ。** URL に `special_id` があるときは、URL の `calendar_id` と `special_id` の組を選ぶ（運用のダイヤが S でも親を決められるように）。無いときは今と同じ（届いた運用のダイヤ、無ければ今日）。運用表のカードから行路図へ移るリンクと、行路図の運用番号の選択・前後の運用への移動は、選んでいる組を URL に引き継ぐ。
8. **圏外用の保存の条件。** 運用表は `{ calendarId, specialId }`、行路図は `{ operationId, specialId }` にする。前に保存した中身は条件が合わなくなり、1 回は戻せない。新しい取得が成功すれば保存し直されるので、移し替えはしない。
9. **全線時刻表へのリンク。** カードと行路図の列車番号から全線時刻表へのリンクは、今と同じ `calendar_id` だけにする（全線時刻表は spec の対象外）。

## Global Constraints

- 臨時を選んだら URL は `calendar_id=<親>;special_id=<S>`、定期なら今と同じ `calendar_id=<親>` だけ（spec「URL」）
- URL にダイヤが無いときは、今日（4 時区切り）に運転日がある臨時が 1 つだけならその臨時、2 つ以上か 0 なら今日の定期ダイヤ（spec「URL」）
- 運用なしの臨時も欄に出す。親が 2 つある臨時は両方の親の下に 1 回ずつ出す（spec「ダイヤを選ぶ欄」）
- 運用表と行路図で、同じ欄の並びを使う（spec「ダイヤを選ぶ欄」）
- `QueryCache` のキーに `asSpecial` を入れる。`'timetable'` の失効は今と同じく効く（spec「取得」）
- SSR の受け渡し（`OPERATION_TABLE_PAYLOAD_KEY`）と圏外用の保存は、`specialId` も比べる（spec「取得」）
- CDN のタグは親と S の両方（`calendarCacheTag`）（spec「取得」）
- 要約（`summaryParts`）と題名に臨時ダイヤの名前を出す（spec「表示」）
- 日付で選ぶ運用表、運用別時刻表・編成別時刻表・記録・リアルタイムの変更は作らない（spec「作らないもの」）
- 画面の文言は `docs/style-profile.md` の文体で書き、natural-japanese と yomiyasu で推敲する
- jest は関係する spec だけを `npx jest --testPathPatterns=<path>` で流し、`TZ=UTC` でも流す。全体は流さない
- Prettier は触ったファイルだけ。`ng lint` はエラー 0 件
- `npm install` はしない。`git stash` は使わない。push はしない
- コミットは Conventional Commits＋絵文字のテキスト形式で日本語。GPG で署名する（`git commit -S`）。メッセージは `.context/` の下のファイルに書いて `-F` で渡す。git commit はサンドボックスの外で流す。末尾に次の 2 行を付ける

  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt
  ```

## Review Focus

1. 臨時を選んだ運用表から別の定期ダイヤを選ぶと、URL から `special_id` が消え、`asSpecial` なしで取り直す（キャッシュの取り違えが無い）→ Task 6 の component spec
2. サーバーが今日の臨時で描いた運用表を、ブラウザが同じ組で受け取り、取り直さない（SSR の受け渡しと handoff の両方で `specialId` を比べる）→ Task 6 の service と component の spec
3. 臨時の日の行路図で、S 自身の運用（運用のダイヤが S）を開いても、欄は URL の親と S の組のままで、前後の運用は親の `calendarId` で取る → Task 7 の component spec
4. 臨時の名前が長いとき、360px で欄と要約があふれない → Task 9 の画面の確認
5. 今日の臨時が 2 つの日は、URL なしで開くと今日の定期ダイヤになり、「今日」のボタンは定期を見ている間は押せない → Task 3 の spec

---

### Task 1: 運用の取得に `asSpecial` を足す

**Files:**
- Modify: `src/app/libs/operation/infrastructure/queries/operation.query.ts`（`findManyByCalendarId`・`findManyWithTrips`・`findOneWithTrips`・`findManyItineraryLinks`）、`src/app/libs/operation/usecase/operation.service.ts`
- Test: `src/app/libs/operation/infrastructure/queries/operation.query.spec.ts`

**Interfaces:**
- Produces: 4 つのメソッドの引数に `asSpecial?: string` を足す。`findManyItineraryLinks` は `{ calendarId: string; asSpecial?: string } | { date: string }`。`asSpecial` は `QueryCache` の `params`（キー）と HTTP の `asSpecial` の両方に入れ、undefined のときはどちらにも入れない（今ある `omitBy` を使う）。`findManyByCalendarIdFresh` は変えない

- [ ] **Step 1: spec を書く** — 4 つそれぞれで、`asSpecial: 'S'` を渡すと要求の URL に `asSpecial=S` が付き、渡さないと付かない。同じ `calendarId` で `asSpecial` が違う 2 回の呼び出しは、別の要求になる（キャッシュを共有しない）
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/libs/operation`
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを見る**（`TZ=UTC` でも）
- [ ] **Step 5: コミット** — `feat: :sparkles: 運用の取得で臨時ダイヤの日を指定できるようにする`

### Task 2: ダイヤの選択の組と欄の並び

**Files:**
- Create: `src/app/shared/calendar-selection/calendar-selection.util.ts`
- Test: `src/app/shared/calendar-selection/calendar-selection.util.spec.ts`

**Interfaces:**
- Produces:
  - `export interface CalendarSelection { calendarId: string; specialId: string | null }`
  - `export function encodeCalendarSelection(selection: CalendarSelection): string`（`'P'` か `'P:S'`）、`export function decodeCalendarSelection(value: string): CalendarSelection | null`
  - `export function isSameCalendarSelection(a: CalendarSelection | null, b: CalendarSelection | null): boolean`
  - `export interface CalendarOption { value: string; selection: CalendarSelection; calendar: CalendarDetailsDto; special: SpecialCalendarDetailsDto | null }`
  - `export function buildCalendarOptions(calendars: readonly CalendarDetailsDto[], specials: readonly SpecialCalendarDetailsDto[]): CalendarOption[]`（決めたこと 2。親が欄に無い臨時は出さない）
  - `export function readCalendarSelectionParams(paramMap: ParamMap): { kind: 'ok'; value: CalendarSelection } | { kind: 'none' } | { kind: 'invalid' }`（`calendar_id` と `special_id` を `readUrlParam(…, parseUuid)` で読む。決めたこと 6 の前半）
  - `export function calendarSelectionUrlParams(selection: CalendarSelection): { calendar_id: string; special_id?: string }`
  - `export function pickTodaysSelection(todaysCalendarIds: readonly string[], todaysSpecials: readonly ActiveCalendarDto[]): CalendarSelection | null`（決めたこと 4。今日の定期ダイヤが無く臨時も 1 つでなければ null）

- [ ] **Step 1: spec を書く**
  - `buildCalendarOptions`: 定期 A・B、A を親に持つ臨時 S2（2026-12-30）・S1（2026-12-25）、A と B を親に持つ S3 → 値の並びは `['A', 'A:S1', 'A:S2', 'A:S3', 'B', 'B:S3']`。運用なしの臨時も出る。親が欄に無い臨時は出ない
  - `decodeCalendarSelection('A:S1')` → `{ calendarId: 'A', specialId: 'S1' }`、`'A'` → `specialId: null`、`''` → null
  - `readCalendarSelectionParams`: 両方 UUID → ok、`calendar_id` だけ → ok（`specialId: null`）、どちらも無い → none、`special_id=abc` → invalid、`special_id` だけ → invalid
  - `pickTodaysSelection`: 今日の定期 [A]・臨時 1 つ（親 B と A）→ `{ calendarId: 'A', specialId: S }`。臨時 2 つ → `{ calendarId: 'A', specialId: null }`。臨時 0 → 同じ。定期も臨時も無い → null
- [ ] **Step 2: 落ちるのを見る**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを見る**
- [ ] **Step 5: コミット** — `feat: :sparkles: 定期と臨時のダイヤの選び方をまとめる`

### Task 3: 臨時ダイヤの一覧と今日の臨時、「今日」のボタン

**Files:**
- Create: `src/app/global-states/special-calendar-list.state.ts`、`src/app/core/resolvers/special-calendar-list.resolver.ts`
- Modify: `src/app/global-states/todays-calendar-list.state.ts`、`src/app/global-states/testing/set-todays-calendars.ts`、`src/app/shared/today-calendar-button/today-calendar-button.component.ts`
- Test: `special-calendar-list.state.spec.ts`、`todays-calendar-list.state.spec.ts`、`today-calendar-button.component.spec.ts`（無ければ作る）

**Interfaces:**
- Consumes: Task 2 の `pickTodaysSelection`・`CalendarSelection`
- Produces:
  - `SpecialCalendarListState`（`signalStore({ providedIn: 'root' })`・`withEntities`・`selectId: calendarId`）: `specials()`、`fetch(): Observable<void>`（`calendarService.findManySpecial()`）
  - `specialCalendarListResolver: ResolveFn<boolean>`（`fetch()` を待つ。失敗しても true を返し、欄は定期だけになる）
  - `TodaysCalendarListState` に `todaysSpecials: ActiveCalendarDto[]`（state）と `todaysSelection: CalendarSelection | null`（computed。`pickTodaysSelection(todaysCalendarIds(), todaysSpecials())`）
  - `setTodaysCalendars(calendarIds, activeCalendarIds?, specials: ActiveCalendarDto[] = [])`
  - `TodayCalendarButtonComponent` に `specialId = input<string | null | undefined>()`（決めたこと 5）

- [ ] **Step 1: spec を書く**
  - `todays-calendar-list.state.spec`: `findManyActive` が定期 1・臨時 1・運休日つき 1 を返すと、`todaysSpecials` は臨時 1 つ、`todaysSelection` はその臨時の組
  - `today-calendar-button.component.spec`: `specialId` を渡さないときは今と同じ。今日の臨時が 1 つの日に `calendarId`＝親・`specialId`＝null を渡すと押せ、`specialId`＝S を渡すと押せない
  - `special-calendar-list.state.spec`: `fetch()` のあと `specials()` が届いた一覧
- [ ] **Step 2: 落ちるのを見る**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを見る** — `src/app/global-states` と `src/app/shared/today-calendar-button` と、`setTodaysCalendars` を使う spec（`grep -rl setTodaysCalendars src` で探す）
- [ ] **Step 5: コミット** — `feat: :sparkles: 臨時ダイヤの一覧と今日の臨時を持つ`

### Task 4: ダイヤを選ぶ欄に臨時を並べる（運用表のフィルター）

**Files:**
- Modify: `src/app/pages/operation/operation-table/components/operation-table-filter/operation-table-filter.component.{ts,html}`
- Test: `operation-table-filter.component.spec.ts`

**Interfaces:**
- Consumes: Task 2 の `buildCalendarOptions`・`encodeCalendarSelection`・`decodeCalendarSelection`、Task 3 の `SpecialCalendarListState`・ボタンの `specialId`
- Produces: 入力 `calendars` はそのまま、`specials = input<SpecialCalendarDetailsDto[]>([])` と `specialId = input<string | null>(null)` を足す。出力 `calendarChange` を `output<CalendarSelection>()` に替える。`mat-select [value]` は `encodeCalendarSelection({ calendarId, specialId })`。臨時の選択肢は決めたこと 2 の形。lazy-options の選ぶ前の表示（`selectedCalendar`）は、選んでいる臨時の名前まで出す

- [ ] **Step 1: spec を書く** — 臨時の選択肢が親の下に出る。臨時を選ぶと `{ calendarId: 親, specialId: S }` が流れる。`specialId` を渡すと、選ぶ前の表示に臨時の名前が出る
- [ ] **Step 2〜4:** 落ちるのを見る → 実装する → 通るのを見る
- [ ] **Step 5: コミット** — `feat: :sparkles: 運用表のダイヤの欄に臨時ダイヤを並べる`

### Task 5: 運用表のストアとサービス

**Files:**
- Modify: `src/app/pages/operation/operation-table/stores/operation-table.store.ts`、`services/operation-table.service.ts`、`utils/operation-table-summary.util.ts`
- Test: 同じ名前の `.spec.ts`

**Interfaces:**
- Consumes: Task 1 の `asSpecial`
- Produces:
  - store: `specialId: string | null`・`special: SpecialCalendarDetailsDto | null` を state に足す。`setCalendarSelection(selection: CalendarSelection | null)` が `calendarId` と `specialId` を入れる（今の `setCalendarId` は残し、`specialId` を null にする）。`OperationTableSnapshot` に `special` を足し、戻すときは `special ?? null`
  - service: `fetchSpecial(): Observable<boolean>`（`specialId` が null なら `special` を null にして true。`findOneSpecial` が null、または `calendarId` が S でも `parentCalendarIds` のどれでもなければ false）。`fetchOperationTrips`・`fetchItineraryLinks` は `asSpecial: specialId ?? undefined` を渡す。取ったあとの `calendarId !== store.calendarId()` の守りに `specialId` も足す。`OperationTablePayload` に `specialId: string | null` を足し、`#useTransferredTrips(calendarId, specialId)` は両方が合うときだけ使う
  - `formatOperationTableSummary({ calendar, special, selectedGroupNames, shown, total })`: `special` があれば、ダイヤの部分のあとに `special.calendarName` を足す（並びと書き方は Task 9 で決める）

- [ ] **Step 1: spec を書く**
  - service: `specialId` ありで `fetchOperationTrips` が `asSpecial` を渡す。受け渡しの `specialId` が違えば使わずに取る。`fetchSpecial` が親でない `calendarId` で false
  - store: 古い保存（`special` が無い）を戻しても落ちず、`special()` が null
  - summary: 臨時の名前が要約に入る
- [ ] **Step 2〜4:** 落ちるのを見る → 実装する → 通るのを見る
- [ ] **Step 5: コミット** — `feat: :sparkles: 運用表で臨時ダイヤの日の運用を取る`

### Task 6: 運用表のページ

**Files:**
- Modify: `src/app/pages/operation/operation-table/operation-table.component.{ts,html}`、`operation-table.route.ts`、`components/operation-table-card/operation-table-card.component.{ts,html}`
- Test: `operation-table.component.spec.ts`、`operation-table-card.component.spec.ts`

**Interfaces:**
- Consumes: Task 2〜5
- Produces:
  - route の resolve に `specialCalendars: specialCalendarListResolver`
  - paramMap の購読は `readCalendarSelectionParams` で読む。URL が無いときは `todaysSelection()`（決めたこと 4。サーバーも同じ）。`#handoffCalendarId` は `#handoffSelection: CalendarSelection | null` にし、`isSameCalendarSelection` で比べる。移るときの URL は `calendarSelectionUrlParams`
  - `fetchData()` は `fetchSpecial()` も並べて取り、false なら `#markNotFound()`。`conditions` は `{ calendarId, specialId }`
  - CDN のタグは `calendarCacheTag(calendarId)` と、`specialId` があれば `calendarCacheTag(specialId)`
  - `onCalendarChange(selection: CalendarSelection)`。`onSelectToday()` は `todaysSelection()` へ移る
  - 題名（`pageTitle`）に臨時の名前を足す
  - カードに `specialId = input<string | null>(null)` を足し、行路図へのリンクに `calendar_id`・`special_id` を付ける（`specialId` があるときだけ。決めたこと 7）

- [ ] **Step 1: spec を書く**
  - URL `calendar_id=A;special_id=S` で、`asSpecial=S` で取り、タグが A と S の 2 つ
  - URL なし・今日の臨時が 1 つ → ブラウザは `calendar_id=親;special_id=S` へ replaceUrl し、移った先の emission で取り直さない
  - 臨時から定期 B を選ぶと URL は `calendar_id=B` だけになる
  - `special_id=abc` → 見つからない表示。`fetchSpecial` が false → 見つからない表示
  - カード: `specialId` があると行路図のリンクに `special_id` が付く
- [ ] **Step 2〜4:** 落ちるのを見る → 実装する → 通るのを見る（`src/app/pages/operation/operation-table`）
- [ ] **Step 5: コミット** — `feat: :sparkles: 運用表で臨時ダイヤを選べるようにする`

### Task 7: 行路図

**Files:**
- Modify: `src/app/pages/operation/operation-route-diagram/operation-route-diagram.component.{ts,html}`、`operation-route-diagram.route.ts`、`stores/operation-route-diagram.store.ts`、`services/operation-route-diagram.service.ts`
- Test: `operation-route-diagram.component.spec.ts`、store と service の spec

**Interfaces:**
- Consumes: Task 1〜3
- Produces:
  - route の resolve に `specialCalendars: specialCalendarListResolver`
  - store: `selection: CalendarSelection | null`（URL の組。決めたこと 7）と `special: SpecialCalendarDetailsDto | null`。`linkCalendarId` computed（`selection` があればその `calendarId`、無ければ今の `calendarId()`）
  - service: `fetchOperationTrips()` と `fetchItineraryLinks()` は `asSpecial` を渡し、前後の運用は `linkCalendarId()` で取る。`fetchSpecial()` は Task 5 と同じ判定
  - component: `selectedCalendarId` の linkedSignal を、値が `encodeCalendarSelection` の文字列の `selectedCalendarValue` に替える。URL に `special_id` があるときはその組で固定し、無いときは今の規則（`specialId: null`）。運用の一覧は `findManyByCalendarId({ calendarId, asSpecial })`。`onCalendarChange(selection)` は新しい組の一覧で同じ運用番号を探し、移る URL に組を付ける。`onOperationChange`・`onStep` は選んでいる組を引き継ぐ。`summaryLead`・`pageTitle` に臨時の名前。CDN のタグは運用のダイヤと、組の親と S。`conditions` は `{ operationId, specialId }`
  - 欄は Task 4 と同じ `buildCalendarOptions` の並びで作る。「今日」のボタンに `specialId` を渡す

- [ ] **Step 1: spec を書く**
  - URL `operation_id=O;calendar_id=A;special_id=S` で、運用のダイヤが S でも欄の値は `A:S`、前後の運用は `calendarId=A&asSpecial=S` で取る
  - 臨時の組から定期 B に替えると、B の同じ運用番号の運用へ `special_id` なしで移る
  - 運用番号の選択で移る URL に `calendar_id`・`special_id` が付く
  - `fetchSpecial` が false → 見つからない表示
- [ ] **Step 2〜4:** 落ちるのを見る → 実装する → 通るのを見る（`src/app/pages/operation/operation-route-diagram`）
- [ ] **Step 5: コミット** — `feat: :sparkles: 行路図で臨時ダイヤを選べるようにする`

### Task 8: 確かめる

- [ ] **Step 1:** Task 1〜7 で触ったディレクトリの spec と、`design-heading.spec`・`button-voice.spec` を、TZ なしと `TZ=UTC` で流す。`ng lint` がエラー 0 件、`npm run build:prod` が通る

### Task 9: 画面の確認と、文言・見た目を決める

**Files:** Task 4〜7 で作った文言と見た目、`docs/adr/0030-special-day-operations.md`（新規）、必要なら `src/app/layout/page-help/page-help.ts`

- [ ] **Step 1:** 手元の api（Task 1〜6 を入れた版）に `ng serve` をつなぐ。手元の DB に臨時が無ければ、管理の画面で追加の臨時を 1 つ作り、運用を足し、列車を 1 本差し替える（確かめたら消す）
- [ ] **Step 2:** 1280px と 360px で、運用表と行路図の欄・要約・題名を見る。決めること: 臨時の行の書き方、要約の並び、運用表に ◆ を出すか。案が割れたら実物を複製して並べ、ユーザーに見せて決める
- [ ] **Step 3:** 文言を natural-japanese と yomiyasu で推敲する。ヘルプに臨時の選び方を書くかを決める
- [ ] **Step 4:** ADR-0030 を書く（欄に臨時を並べる・URL の形・今日の臨時の選び方・決めたこと 1〜9 のうち残す価値のあるもの）。推敲する
- [ ] **Step 5: コミット** — 見た目の直しは `style:` か `feat:`、ADR は別の `docs: :memo: 運用表と行路図で臨時ダイヤを選ぶ ADR を足す`

## 出すとき

- PR は 1 つ。api の版が本番に出てから client を出す（spec「出す順」）。CI が通ってから `gh pr merge --merge`。版上げは minor（feat）。どれもユーザーの許可を取ってから
- 出したあと、本番で臨時の日の運用表を Service Worker を止めた窓で開き、臨時の列車が親の運用に出ることを確かめる
