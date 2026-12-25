# 臨時ダイヤの client（日付で動くページ・入力・時刻表の ◆・日付で開くダイヤグラム） Implementation Plan

この計画は、spec で client 1〜4 に分けていた段を 1 本の PR にまとめたものだ（2026-12-13 ユーザー指示）。Task 1〜7 が日付で動くページ（もとの client 1）、Task 8〜9 が入力（client 2）、Task 10 が時刻表の ◆（client 3）、Task 11 がダイヤグラム（client 4）にあたる。入力のうち運用を作る部分は、api の段 2b（`wt-api-special-ops` の `docs/superpowers/plans/2026-12-13-special-timetable-operations.md`）が出てから動かす。

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 臨時ダイヤの日でも、ダッシュボード・リアルタイム運用情報・列車位置情報（現在時刻）・投稿の「列車から選ぶ」・運用別時刻表・編成別時刻表・記録（運用ごと）に臨時の列車と運用が出て、臨時の運用番号で投稿できるようにする。あわせて `extraCalendarId` を消す。

**Architecture:** 「今日のダイヤ」を `GET /v3/calendars/active?date=` で取るように替え、`TodaysCalendarListState` に、その日に有効なカレンダー全部の id（`activeCalendarIds`）を足す。定期の 1 件（`todaysCalendarId`）の意味は変えない。列車は `trip-blocks?calendarIds=`、運用は `operations/active?date=`、つながりは `itinerary-links?date=` で引く。どの運用を使うかは API が決める（API の ADR-0026）。

**Tech Stack:** Angular 22・`@ngrx/signals`・jest 30

**Spec:** `sotetsu-lab-v3-api/docs/superpowers/specs/2026-12-11-special-timetables-design.md`（全体）。もとの設計（api `8d5bdd2` の `2026-10-12-special-trips-design.md`）の 5.2・5.4・5.5 を、12-11 の spec が変えた形で使う。API 側の決めごとは api の ADR-0024〜0027。調査の記録は `.context/client1-survey.md` と `.context/client234-survey.md`。

## ユーザーが決めたこと（2026-12-13）

- 臨時ダイヤの運用は API に口を足して、画面から作る（api の段 2b）
- 列車ダイヤグラムを引数なしで開いたら、サーバーが今日の日付で描き、`today` の長さで CDN に置く（spec §3.1）
- 運休日つきダイヤに移した定期列車にも、時刻表で ◆ と「9/19は運休」の注記を付ける（もとの設計 5.2）
- 臨時ダイヤの管理画面の入口は、ナビの「管理」に置く。編集者と管理者に出す

## 入力・◆・ダイヤグラムで私が決めたこと

- 管理画面は `/timetable/special` の 1 ページにする。一覧と、作成・編集のダイアログを置く（もとの設計 5.4 のダイアログ）。ガードは `timetableEditGuard`、描き方は `RenderMode.Client` と `NO_STORE`
- 運転日の一括入力は、期間と「平日・土休日・毎日」の 3 択で日付を入れる。そのあと 1 日ずつ足し外しできる。祝日は、選んだ親のうち土休日の定期ダイヤの calendar_dates の type1 から取る（spec §2.2）。どの親も有効でない日は入れない
- 置き換える列車は、親の定期ダイヤの列車を、上り下りごとの一覧から選ぶ。今置き換えてある列車には印を付ける
- 臨時ダイヤの列車は、今の追加・コピー・更新の画面（`timetable-edit-form`）で、`calendar_id=<臨時>` のまま入れる
  - コピー元は親の定期ダイヤから探す（親が複数なら選ぶ）
  - 運用の選択肢は、臨時の運用に、none と append なら親の運用を足したものにする
  - replace の日に定期列車へ付けた臨時の運用を直すときは、編集画面を `operation_calendar_id=<臨時>` 付きで開く。その臨時の運用の割り当てだけを読み書きし、定期の運用の割り当ては保存の前後で変えない
- ◆ の注記は、開いた定期ダイヤが有効な日だけを並べ、その中で続く日を「3/19〜9/26」にまとめる。平日ダイヤなら、続きを平日だけで見る。年は、今年でないときと年をまたぐときだけ「2027/3/19」と書く
  - 注記は表の下に、臨時ダイヤごとに 1 行で書く。例は「◆ 花博臨: 3/19〜9/26 運転」「◆ 9/19 は運休」
  - ◆ は、全線時刻表では列車番号の隣、駅別時刻表では種別の隣に置く
- ダイヤグラムの日付モード
  - URL は `date=YYYY-MM-DD`。`calendar_id` と両方あるときは `calendar_id` を使う
  - 操作帯には「ダイヤ」と「日付」の切り替え（`shared/segment-toggle`）と、日付の入力を置く
  - 臨時の列車は破線 `2 2` で描き、凡例に「臨時」を足す（回送の `6 4` と見分ける）
  - 今日でない日付は、目撃と「今」の線を出さない
  - CDN のタグは、その日に有効なダイヤ全部の `calendar:<id>` にする（ADR-0025 決定 7。`calendar-date:` のタグは作らない）
  - その日に有効でなかった定期に type1 を足すと、ページが捨てられない。この穴は受け入れる（ADR-0025 決定 7 の限界）
- 422 の理由は、API の本文をそのまま通知に出す。本文が日本語であることは、Task 8 で実物を見て確かめる

## 決めたこと

- `TodaysCalendarListState` は隣に新しい state を作らずに広げる。`fetch()` は `/calendars/active` を 1 回呼び、定期（`kind === 'regular'`）だけを entities に入れ、全部の id を `activeCalendarIds` に入れる。`todaysCalendarId`・`todaysCalendarIds` は今までどおり定期だけになる。時刻表のページの「今日か」の判定や、今日のボタンの意味は変わらない。`/calendars/as/of/:date` は、定期のうち startDate が古いものを先に返す。`/calendars/active` の定期も同じ順なので、先頭は同じものになる。
- 運休日つきダイヤは、臨時の日には type2 で有効な組から外れ、ふだんの日は組に入る（API の `resolveActiveCalendarIds`）。だから `calendarIds=<activeCalendarIds>` で引けば、臨時の日は運休になった定期列車が抜け、ふだんの日は定期の列車が全部そろう。API 3 の e2e で確かめてある。
- 列車位置情報の時刻指定モードは URL の `calendar_id`（定期）のまま。API が運休日つきの子を束ねるので、今の見え方と変わらない。
- 過去の運用情報は変えない。運用は期間で取っていて、臨時の運用も入る。列の見出しは定期の名前のままにする（日付で動くページでの臨時の印は、spec §2.5 で後回しにしている）。
- 運用別時刻表・編成別時刻表・記録（運用ごと）も、この段で臨時の日に対応する（2026-12-13 ユーザー指示。spec には無かったページで、別の段に分けない）。日付で開いたときだけ組で読み、ダイヤで開いたときは今までどおり。臨時の印は付けない
- 運用表・行路図は変えない（spec §2.5 で後回し。花博の運用の組み方が分かってから）
- この段では CDN のタグは足さない。対象のページは、サーバーでデータを取らないからだ。

## Global Constraints

- `/v3/trip-blocks` には `calendarId` と `calendarIds` を同時に送らない（422）。`calendarIds` は 1〜20 個
- 日付は `railwayDateKey()`（4 時が日付の変わり目）で作る
- 新しい取得のメソッドは、書き込みの `timetable` の失効で捨てる（`TIMETABLE_METHODS` に足すか、`TripBlockQuery` の購読に入れる）
- キャッシュのキーに id の組を入れるときは、昇順に並べてからつなぐ
- `TRIP_BLOCK_TIMELINE_FIELDS` は、ダッシュボード・列車位置情報・列車ピッカーで同じ組を使い続ける（キャッシュを共有するため）
- `fields[trip]` に `extraCalendarId` を入れない（API が 400 を返す）
- Tailwind・Material の決まり、ngClass でなく `[class]` などの既存の決まりは CLAUDE.md のとおり
- jest は関係する spec だけを流す（全体を流すと端末が固まる）。時刻の spec は `TZ=UTC` でも流す

## Review Focus

1. 臨時（replace）の日に、列車ピッカーに臨時の列車が出て、運休日つきに移した定期列車が出ないこと → Task 4 の train-picker.service spec（`calendarIds` に active の id を渡していること）と Task 6 の実物確認
2. 臨時の運用番号（例: 91K）で投稿したとき、`findSightingBlockers` が `operation_not_found` で止めないこと → Task 2 の spec
3. `/calendars/active` が空（有効なダイヤが無い日）のとき、各ページが今の「ダイヤが無い」と同じ扱いになり、`calendarIds=` を空で送らないこと → Task 1・3・4 の spec
4. 4 時をまたいだ取り直し（`TodaysListsRefresher`）で `activeCalendarIds` も新しい日のものになること → Task 1 の spec
5. 書き込み（socket の `timetable`）のあとに、`calendarIds` と `date` で取った結果も捨てられること → Task 2・3 の spec
6. 運用別・編成別時刻表をダイヤで開いたときは、今と同じ取得のままであること → Task 5 の spec

---

### Task 1: その日のダイヤの組を取る

**Files:**
- Create: `src/app/libs/calendar/usecase/dtos/active-calendar.dto.ts`
- Modify: `src/app/libs/calendar/infrastructure/queries/calendar.query.ts`、`src/app/libs/calendar/usecase/calendar.service.ts`、`src/app/global-states/todays-calendar-list.state.ts`、`src/app/global-states/testing/set-todays-calendars.ts`
- Test: `calendar.query.spec.ts`（無ければ作る）、`todays-calendar-list.state.spec.ts`

**Interfaces:**
- Produces:
  - `ActiveCalendarDto = CalendarDetailsDto & { kind: 'regular' | 'special' | 'cancellable'; parentCalendarIds: string[]; operationMode: 'replace' | 'append' | 'none' | null }`
  - `CalendarService.findManyActive({ date: string }): Observable<ActiveCalendarDto[]>`。`GET /v3/calendars/active?date=` を呼び、DTO ビルダーを通す
  - `TodaysCalendarListState.activeCalendarIds: Signal<string[]>`。昇順に並べる

- [ ] **Step 1:** `todays-calendar-list.state.spec.ts` に次のテストを書く。
  - 定期 R と臨時 S と運休日つき C が返る日に、`todaysCalendarId()` が R、`todaysCalendarIds()` が `[R]`、`activeCalendarIds()` が `[C, R, S]`（昇順）になる
  - 空配列が返る日は、`todaysCalendarId()` が undefined、`activeCalendarIds()` が `[]` になる
  - `fetch({ recordDate: false })` は今までどおり `fetchedDate` を変えない
- [ ] **Step 2:** テストが落ちることを確かめる（`npx jest --testPathPatterns=src/app/global-states/todays-calendar-list.state.spec.ts`）
- [ ] **Step 3:** DTO・query・service と state を実装する。`findOneBySpecificDate` は、ほかの呼び出し元（リアルタイム運用情報・時刻表）が使っているので残す。`set-todays-calendars.ts` には、`activeCalendarIds` も入れられる引数を足す（省いたら定期の id と同じ）
- [ ] **Step 4:** state の spec と、`set-todays-calendars` を使う spec のうち `todays` を含むものが通ることを確かめる
- [ ] **Step 5:** コミット `feat: :sparkles: 今日のダイヤをその日に有効なダイヤの組で取る`

### Task 2: その日の運用とつながりを日付で取る

**Files:**
- Modify: `src/app/libs/operation/infrastructure/queries/operation.query.ts`、`src/app/libs/operation/usecase/operation.service.ts`、`src/app/global-states/todays-operation-list.state.ts`
- Test: `operation.query.spec.ts`、`todays-operation-list.state.spec.ts`、`shared/operation-post-card/sighting-precheck.util.spec.ts`

**Interfaces:**
- Produces:
  - `OperationService.findManyActive({ date: string; forceReload?: boolean }): Observable<OperationDetailsDto[]>`。`GET /v3/operations/active?date=` を呼ぶ
  - `OperationService.findManyItineraryLinks(params: { calendarId: string } | { date: string }, ...)`。今の `{ calendarId }` の呼び出しはそのまま動く。`date` のときは `itinerary-links?date=` を呼ぶ。キャッシュのキーは送ったほうのパラメータ
  - `TodaysOperationListState.fetch()` は `findManyActive({ date: railwayDateKey() })` を呼ぶ。`operationNumber !== '100'` で除くのは今までどおり。`TodaysCalendarListState` には頼らない
- [ ] **Step 1:** 次のテストを書く。
  - query spec:
    - `findManyActive` が `/operations/active?date=2026-03-19` を呼ぶ
    - `findManyItineraryLinks({ date })` が `?date=` を呼ぶ
    - `timetable` の失効で、どちらも取り直す
  - state spec: `fetch()` が active を呼び、100 を除く
  - precheck spec: 今日の運用に `91K` があれば、`91K` での投稿が止まらない
- [ ] **Step 2:** テストが落ちることを確かめる
- [ ] **Step 3:** 実装する。`TIMETABLE_METHODS` に `findManyActive` を足す
- [ ] **Step 4:** spec が通ることを確かめる。`app-initializer.ts` と `initial-data.resolver.ts` の順（calendars → operations）は崩さなくてよい。運用はもうカレンダーを待たないが、順を変えずに済むなら変えない
- [ ] **Step 5:** コミット `feat: :sparkles: 今日の運用をその日に有効なダイヤから取る`

### Task 3: 列車をダイヤの組で取る

**Files:**
- Modify: `src/app/libs/trip-block/infrastructure/queries/trip-block.query.ts`、`src/app/libs/trip-block/usecase/trip-block.service.ts`
- Test: `trip-block.query.spec.ts`、`trip-block.service.spec.ts`

**Interfaces:**
- Produces: `TripBlockService.findManyByCalendarIds({ calendarIds: string[]; fields?: TripBlockFields; forceReload?: boolean }): Observable<TripBlockDetailsDto[]>`。上り下りの 2 本を `forkJoin` してつなぐ。返す形は `findManyByCalendarId` と同じ。`calendarIds` が空なら HTTP を呼ばず `[]` を返す
- [ ] **Step 1:** 次のテストを書く。
  - `calendarIds: ['b', 'a']` で `calendarIds=a,b&tripDirection=0` と `=1` を送り、`calendarId` は送らない
  - 空配列なら HTTP を呼ばない
  - `['a','b']` と `['b','a']` は同じキャッシュに当たる
  - `timetable` の失効で取り直す
- [ ] **Step 2:** テストが落ちることを確かめる
- [ ] **Step 3:** 実装する。`findManyByFilter` の `calendarId` を任意にはせず、組で取るための private な取得を別に作る
- [ ] **Step 4:** spec が通ることを確かめる
- [ ] **Step 5:** コミット `feat: :sparkles: 列車をダイヤの組で取れるようにする`

### Task 4: 日付で動く 4 つのページを組に移す

**Files:**
- Modify:
  - `src/app/pages/dashboard/services/dashboard.service.ts`（走行本数）
  - `src/app/shared/train-picker/train-picker.service.ts`
  - `src/app/pages/train-location/train-location.component.ts`、`services/train-location.service.ts`（現在時刻モード）
  - `src/app/pages/operation/operation-real-time/services/operation-real-time.service.ts`（運用とつながり）
- Test: 各 service と component の spec（`.context/client1-survey.md` §5 の一覧）

**Interfaces:**
- Consumes: Task 1 の `activeCalendarIds`、Task 2 の `findManyActive`・`findManyItineraryLinks({ date })`、Task 3 の `findManyByCalendarIds`
- 動きは次のとおり。
  - **ダッシュボードの走行本数:** 列車は `findManyByCalendarIds({ calendarIds: activeCalendarIds(), fields: TRIP_BLOCK_TIMELINE_FIELDS })`、つながりは `findManyItineraryLinks({ date: railwayDateKey() })` で取る。状態カードのダイヤ名と、最新目撃の時刻表リンクは、定期の `todaysCalendar` のまま
  - **列車ピッカー:** 列車を `findManyByCalendarIds({ calendarIds: activeCalendarIds(), fields: TRIP_BLOCK_TIMELINE_FIELDS })` で取る。組が空なら、今の `todaysCalendarId` が無いときと同じ `fetchFailed` にする
  - **列車位置情報:** 現在時刻モードでは、列車を組で取り、つながりを `date` で取る。時刻指定モードは今までどおり `calendar_id` で取る。`store.calendarId` と URL の `calendar_id` は定期の id のまま
  - **リアルタイム運用情報:** 運用を `findManyActive({ date })`、つながりを `findManyItineraryLinks({ date })` で取る。`fetchCalendar`（定期の 1 件。時刻表リンクと、圏外のときに保存しておく分）は今までどおり。保存しておく形も変えない
- [ ] **Step 1:** ページごとに、組・日付で取っていることを確かめる spec を書く。今あるテストのうち、`calendarId` で取ることを確かめているものは書き換える
- [ ] **Step 2:** テストが落ちることを確かめる
- [ ] **Step 3:** 実装する
- [ ] **Step 4:** 関係する spec を流す。時刻の spec は `TZ=UTC` でも流す
- [ ] **Step 5:** コミット `feat: :sparkles: 日付で動くページを、その日に有効なダイヤの組で読む`

### Task 5: 運用別時刻表と編成別時刻表を、日付で開いたときに組で読む

**Files:**
- Modify: `src/app/pages/timetable/timetable-operation/services/timetable-operation.service.ts`、`src/app/pages/timetable/timetable-formation/services/timetable-formation.service.ts`。必要なら各 store・component も
- Test: `timetable-operation.service.spec.ts`、`timetable-formation.service.spec.ts`

**Interfaces:**
- Consumes: Task 1 の `CalendarService.findManyActive`、Task 2 の `findManyActive`・`findManyItineraryLinks({ date })`、Task 3 の `findManyByCalendarIds`
- 動きは次のとおり。
  - 日付で開いたとき（`viewKind` が `calendar` でなく `date` があるとき）、ダイヤの組は `findManyActive({ date })` で取る。運用の一覧は `OperationService.findManyActive({ date })`、つながりは `itinerary-links?date=` で取る。時刻（`#fetchTimesByTripId`）は、組の id 全部で `findManyByCalendarIds` を使う
  - 画面に出すダイヤの名前とリンク先は、定期（`kind === 'regular'` の先頭）のまま
  - ダイヤで開いたとき（`viewKind === 'calendar'`）は、今までどおり `calendarId` で取る
  - その日に定期が 1 つも無いときは、今の「ダイヤが無い」と同じ扱いにする
- [ ] **Step 1:** 次のテストを書く。
  - 運用別時刻表を日付で開くと、`91K`（active の運用にだけある番号）が見つかる
  - ダイヤで開くと、今までどおり `findManyByCalendarId` を呼ぶ
  - 編成別時刻表を日付で開くと、つながりを `date` で、時刻を組で取る
- [ ] **Step 2:** テストが落ちることを確かめる
- [ ] **Step 3:** 実装する
- [ ] **Step 4:** 2 つのページの spec を流す。`TZ=UTC` でも流す
- [ ] **Step 5:** コミット `feat: :sparkles: 運用別・編成別時刻表を日付で開いたら、その日のダイヤの組で読む`

### Task 6: 記録（運用ごと）に臨時の日の運用を入れる

**Files:**
- Modify: `src/app/pages/records/records-operation/` の service・store・`utils/operation-calendar.util.ts`
- Test: `records-operation.service.spec.ts`、`operation-calendar.util.spec.ts`、component の spec

**Interfaces:**
- Consumes: Task 2 の `OperationService.findManyActive`
- 今の作りでは、月の calendar_dates と定期の一覧から、日ごとのダイヤを client で決めている（`isServiceDay`）。運用はダイヤごとに `findManyByCalendarId` で取る
- 臨時の日の見つけ方: 月の calendar_dates のうち、定期の一覧に無いカレンダーの type1 の日を「臨時がありうる日」とする。その日だけ `findManyActive({ date })` でその日の運用を取り、その日のマスはその運用で引く。ほかの日は今までどおり
  - 実装の前に、`CalendarDateService.findMany` が臨時のカレンダーの行も返すかを、手元の API の実物で確かめる。返さないなら、この見つけ方は使えない。その場合は controller に戻して決め直す
  - 1 か月の臨時の日は多くても数日なので、日ごとの取得で足りる
- [ ] **Step 1:** 次のテストを書く。
  - 定期だけの月は、今と同じ呼び出しになる
  - 臨時の行がある日だけ `findManyActive` を呼び、そのマスに `91K` が出る
- [ ] **Step 2:** テストが落ちることを確かめる
- [ ] **Step 3:** 実装する
- [ ] **Step 4:** 記録のページの spec を流す。`TZ=UTC` でも流す
- [ ] **Step 5:** コミット `feat: :sparkles: 記録に臨時ダイヤの日の運用を入れる`

### Task 7: extraCalendarId を消す

**Files:** `.context/client1-survey.md` §3 の 10 か所と spec 2 つ

- [ ] **Step 1:** model・DTO・ビルダー・`attach-trip-classes.util.ts`・編集フォームの interface と util から `extraCalendarId` を消す。spec の期待値からも消す
- [ ] **Step 2:** `npx tsc --noEmit -p tsconfig.app.json` と、関係する spec（`trip-block.model.builder.spec.ts`・`timetable-edit-form-to-trip-dtos.util.spec.ts`・`attach-trip-classes` の spec）を流す
- [ ] **Step 3:** コミット `refactor: :fire: 列車の extraCalendarId を消す`

### Task 8: 臨時ダイヤの管理画面

**Files:**
- Modify（libs）: 臨時ダイヤは集約ルートのカレンダーの口（`/v3/calendars`）にあるので、新しいサービスを作らず、`libs/calendar` の `CalendarService` と `calendar.query.ts`・models・builders に足す（臨時の一覧・1 件・作成・更新・削除・置き換える列車・運用の 3 つ）。臨時だけが持つ項目の DTO は `SpecialCalendarDetailsDto` のように集約の名前で付ける
- Create:
  - `src/app/pages/timetable/timetable-special/`（route・component・store・service・`components/timetable-special-form`・`components/timetable-special-dates-helper`・`components/timetable-special-replaced-trips`・`components/timetable-special-operations`・`utils/expand-operating-dates.util.ts`）
- Modify: `pages/timetable/timetable.route.ts`、`app.routes.server.ts`、`layout/components/sidenav/`（「管理」の見出しを編集者以上にも出し、「臨時ダイヤ」を足す）

**Interfaces:**
- API の形は `.context/client234-survey.md` A1 のとおり。ただしパスは api PR #238 で `/v3/calendars` の下へ移った: 一覧 `GET /v3/calendars?kind=special&parentCalendarId=`、1 件 `GET /v3/calendars/:id`（`kind`・`parentCalendarIds`・`operationMode`・`operatingDates`・`replacedTripIds` が付く）、`POST /v3/calendars`（body の `kind` は省くか `special`）、`PATCH`・`DELETE /v3/calendars/:id`、`PUT /v3/calendars/:id/replaced-trips`。DTO の `id` は builder で `calendarId` に付け替える（ADR-0006）
- 置き換える列車は、運用を親から写す前に決める。臨時自身の運用が使っている列車を置き換えに入れると 422 になる（api ADR-0027）。画面の並びもこの順にする
- 運用の口（api 段 2b）:
  - `POST /v3/calendars/:id/operations` `{ operationNumbers }`
  - `DELETE /v3/calendars/:id/operations/:operationId`
  - `POST /v3/calendars/:id/operations/copy-from-parent`
  - 運用の一覧は、今ある `operations/calendar/:id` で取る
- 書き込みが成功したら `QueryInvalidator.invalidate('timetable')` を呼ぶ。新しい GET には `cache: requestCache('timetable')` を渡す
- [ ] **Step 1:** `expand-operating-dates.util.ts` の spec を書く
  - 平日と土休日を期間で展開する
  - 祝日（土休日の親の type1）は土休日に入り、平日から抜ける
  - 年末年始のような type2 は抜ける
  - どの親も有効でない日は入らない
- [ ] **Step 2:** query・service の spec を書く。各口の URL と body、builder の付け替え、書き込みのあとの失効を確かめる
- [ ] **Step 3:** 画面の spec を書く
  - 一覧が出る
  - 作成と編集のダイアログが、4 項目を送る
  - 運転日の補助が、日付を入れる
  - 置き換える列車を選んで保存する
  - 運用を足し・消し・写す
  - 削除は確認のあとに送る
  - 422 の本文を通知に出す
- [ ] **Step 4:** 実装する。文言は `docs/style-profile.md` に沿って、natural-japanese と yomiyasu で推敲する
- [ ] **Step 5:** 関係する spec を流す。`TZ=UTC` でも流す
- [ ] **Step 6:** コミット `feat: :sparkles: 臨時ダイヤの管理画面を足す`

### Task 9: 編集画面で臨時ダイヤの列車と運用を入れる

**Files:**
- Modify: `src/app/pages/timetable/timetable-edit-form/`（service・component・utils）
- Test: 同じ場所の spec

**Interfaces:**
- `calendar_id` が臨時のとき
  - ダイヤの情報は、`GET /v3/calendars/:id` から読む（臨時なら `kind`・`parentCalendarIds`・`operationMode`・`operatingDates`・`replacedTripIds` が付く）
  - コピー元の候補は、親の定期ダイヤから取る（親が複数なら選ぶ）
  - 運用の選択肢は、臨時の運用に、none と append なら親の運用を足したもの
- `operation_calendar_id=<臨時>` のとき（replace の日の運用を定期列車に付ける・直す）
  - 運用の選択肢は臨時の運用だけにする
  - 保存するときは、列車の割り当てのうち臨時の運用のものだけを置き換え、ほかの運用の割り当てはそのまま送り返す
- 定期の `calendar_id` のとき（今までの編集）
  - 親から写すと、親の定期の列車に臨時の運用の割り当て（`trip_operation_lists`）が付く（api ADR-0027）。今の編集画面は、割り当てが 2 つ以上ある列車の運用番号の欄を触れなくする（`timetable-edit-form-trip-form.util.ts` の 75〜77 行あたり）。運用番号の欄と保存で扱うのは、運用が開いたダイヤのものだけにし、ほかのダイヤの運用の割り当ては、変えずにそのまま送り返す
- [ ] **Step 1:** spec を書く
  - 臨時の `calendar_id` で、追加とコピーの候補が親から出る
  - 運用の選択肢が持ち方で変わる
  - `operation_calendar_id` で保存したとき、定期の運用の割り当てが変わらない
  - 定期の `calendar_id` で、臨時の運用の割り当ても持つ列車の運用番号を変えて保存すると、定期の割り当てだけが変わり、臨時の割り当ては `id` と `nextTripOperationListId` ごとそのまま送り返る
- [ ] **Step 2:** テストが落ちることを確かめる
- [ ] **Step 3:** 実装する
- [ ] **Step 4:** spec を流す
- [ ] **Step 5:** コミット `feat: :sparkles: 編集画面で臨時ダイヤの列車と運用を入れる`

### Task 10: 全線・駅別時刻表に ◆ と運転日の注記を付ける

**Files:**
- Modify:
  - `libs/trip-block`（`findManyByFilter` と `findManyByCalendarId` に `includeSpecials`。キャッシュのキーにも入れる）
  - `pages/timetable/timetable-all-line/`（service・table component）
  - `pages/timetable/timetable-station/`（service・trip-cell）
- Create: `src/app/shared/special-trip-note/`（注記の帯）、`src/app/core/utils/format-date-ranges.ts`（範囲をまとめる純関数）
- Test: 各 spec。`format-date-ranges.spec.ts` を作る

**Interfaces:**
- 列車は `includeSpecials: true` で取る。臨時の一覧は `GET /v3/calendars?kind=special&parentCalendarId=<開いた定期>` で取り、SSR でも取る（◆ と注記を HTML に入れる）
- 列車の `calendarId` が臨時の id なら ◆ を付け、その臨時の運転日を注記に出す
- 列車の `calendarId` が運休日つきなら ◆ を付け、運休日を注記に出す。運休日は、その運休日つきに結んだ臨時の運転日の和で、臨時の一覧（`GET /v3/calendars?kind=special`）から作れる（ADR-0026 決定 7）。どの臨時と結んでいるかは API の応答に無いので、運休日つきの親が開いた定期であり、その定期の replace の臨時の運転日、と読む。読めない形があれば controller に戻す
- 注記に出す日は、開いた定期ダイヤが有効な日だけ。有効かは、定期の曜日・期間と calendar_dates で決める
- `TIMETABLE_STATION_FIELDS` に `calendarId` が無ければ足す
- [ ] **Step 1:** `format-date-ranges.spec.ts` を書く
  - 続く日をまとめる
  - 1 日だけの区間
  - 有効な日だけで続きを見る（平日ダイヤで金曜と次の月曜がつながる）
  - 年の書き方
- [ ] **Step 2:** 時刻表の spec を書く
  - 臨時の列車と、運休日つきの列車に ◆ が付く
  - 定期の列車には付かない
  - 注記の文言
  - `includeSpecials` を送る
  - SSR のキャッシュのタグが変わらない（開いた定期の `calendar:<id>` だけで足りる。臨時の書き込みは親のタグも捨てる）
- [ ] **Step 3:** 実装する。注記の文言は `docs/style-profile.md` に沿って推敲する
- [ ] **Step 4:** spec を流す。`TZ=UTC` でも流す
- [ ] **Step 5:** コミット `feat: :sparkles: 時刻表に臨時と運休の ◆ と運転日の注記を付ける`

### Task 11: 列車ダイヤグラムを日付でも開けるようにする

**Files:**
- Modify:
  - `pages/train-diagram/`（`utils/` の params の parse と format、component、store、service、`components/train-diagram-controller`、`components/train-diagram-chart`、`components/train-diagram-legend`、`utils/build-trip-diagram-line.util.ts`）
  - `train-diagram.route.ts`（サーバーで今日の日付を補う resolver）
  - `core/resolvers/todays-calendar-on-server.resolver.ts`（`date` があれば何もしない）
- Test: 同じ場所の spec。`train-diagram.snapshot.spec.ts` は、ダイヤで開いたときに変わらないことを確かめる

**Interfaces:**
- 日付モードの取得
  - ダイヤの組は `CalendarService.findManyActive({ date })` で取る
  - 列車は `findManyByCalendarIds({ calendarIds: 全部, fields: TRIP_BLOCK_TIMELINE_FIELDS })` で取る
  - つながりは `findManyItineraryLinks({ date })` で取る
  - 線には `isSpecial`（列車の `calendarId` が kind special）を持たせる
- 引数なしで開いたら、今日の日付モードで開く。サーバーも描き、長さは `today` にする。タグは、その日の組の `calendar:<id>` 全部
- ダイヤで開いたとき（`calendar_id`）は、取得も見た目も今のまま
- [ ] **Step 1:** spec を書く
  - params の parse と format（date・不正な date は notFound・両方あれば `calendar_id`）
  - 日付モードの取得
  - 臨時の線が破線になる
  - 凡例に「臨時」が出る
  - 今日でない日付では目撃と「今」の線を出さない
  - サーバーで引数なしなら今日で描き、`today` とタグを付ける
- [ ] **Step 2:** テストが落ちることを確かめる
- [ ] **Step 3:** 実装する
- [ ] **Step 4:** train-diagram の spec を流す。全体の jest は流さない
- [ ] **Step 5:** コミット `feat: :sparkles: 列車ダイヤグラムを日付でも開けるようにする`

### Task 12: 手元で臨時の日を作って確かめる・ADR

controller が行う。手元の API（v4.16.0 相当）と手元の DB を使い、本番には何も書かない。

- [ ] **Step 1:** 手元の API に `POST /v3/calendars` で、replace の臨時を作る。運転日は 1 日で、親は今の土休日ダイヤ。親の運用をコピーし、運用 1 つの番号を `91K` に替える。定期列車 1 本を `PUT replaced-trips` で臨時に置き換える。append の臨時（`91K` だけを持つ）でもよい。どちらで作るかは、その時点の API の入力の形で決める
- [ ] **Step 2:** `ng serve` で手元の client を開き、時計をその日に合わせて次を確かめる（Playwright の `clock`）。
  - 列車ピッカーに臨時の列車が出て、置き換えた定期列車が出ない
  - 91K で投稿の確認まで進める（送る直前で止める）
  - リアルタイム運用情報に 91K の行がある
  - 列車位置情報に臨時の列車が出る
  - ダッシュボードの走行本数が臨時の分だけ変わる
  - 運用別時刻表を 91K・その日の日付で開くと、行路が出る
  - 編成別時刻表で、その日に 91K に入った編成の行が出る（目撃を手元の DB に 1 件入れて確かめる）
  - 記録の運用ごとで、その日のマスに 91K が出る
  - 管理画面から臨時ダイヤを作り、運転日を一括入力（土休日に祝日が入る）し、置き換える列車を選び、運用を足す（append）・写す（replace）
  - 編集画面で臨時の列車を親からコピーし、運用を付けて保存する
  - 全線時刻表と駅別時刻表で、臨時と運休の ◆ と注記が出る。平日ダイヤを開いたら、平日の運転日だけが出る
  - ダイヤグラムを日付で開くと、臨時の列車が破線で出る。ダイヤで開くと今と同じ
  - 引数なしのダイヤグラムを SSR で直接開き、HTML に線があることを確かめる（ハイドレーションのエラーが無いことも見る）
- [ ] **Step 3:** 臨時の無い日にも同じページを開き、今の本番と数が同じであることを確かめる
- [ ] **Step 4:** 作った臨時を `DELETE` で消し、置き換えた列車が定期に戻ったことを確かめる
- [ ] **Step 5:** client の ADR-0028「日付で動くページはその日に有効なダイヤの組で読む」を書く（natural-japanese で書き、yomiyasu で推敲する）。コミット `docs: :memo: 日付で動くページの読み方を ADR-0028 にする`
