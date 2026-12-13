# 日付で動くページをその日のダイヤの組で読む（臨時ダイヤ client 1） Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 臨時ダイヤの日でも、ダッシュボード・リアルタイム運用情報・列車位置情報（現在時刻）・投稿の「列車から選ぶ」・運用別時刻表・編成別時刻表・記録（運用ごと）に臨時の列車と運用が出て、臨時の運用番号で投稿できるようにする。あわせて `extraCalendarId` を消す。

**Architecture:** 「今日のダイヤ」を `GET /v3/calendars/active?date=` で取るように替え、`TodaysCalendarListState` に、その日に有効なカレンダー全部の id（`activeCalendarIds`）を足す。定期の 1 件（`todaysCalendarId`）の意味は変えない。列車は `trip-blocks?calendarIds=`、運用は `operations/active?date=`、つながりは `itinerary-links?date=` で引く。どの運用を使うかは API が決める（API の ADR-0026）。

**Tech Stack:** Angular 22・`@ngrx/signals`・jest 30

**Spec:** `sotetsu-lab-v3-api/docs/superpowers/specs/2026-12-11-special-timetables-design.md`（§2.3・§2.5・§3.2・§5）。API 側の決めごとは api の ADR-0024〜0026。調査の記録は `.context/client1-survey.md`。

## 決めたこと

- `TodaysCalendarListState` は隣に新しい state を作らずに広げる。`fetch()` は `/calendars/active` を 1 回呼び、定期（`kind === 'regular'`）だけを entities に入れ、全部の id を `activeCalendarIds` に入れる。`todaysCalendarId`・`todaysCalendarIds` は今までどおり定期だけになる。時刻表のページの「今日か」の判定や、今日のボタンの意味は変わらない。`/calendars/as/of/:date` は、定期のうち startDate が古いものを先に返す。`/calendars/active` の定期も同じ順なので、先頭は同じものになる。
- 運休日つきダイヤは、臨時の日には type2 で有効な組から外れ、ふだんの日は組に入る（API の `resolveActiveCalendarIds`）。だから `calendarIds=<activeCalendarIds>` で引けば、臨時の日は運休になった定期列車が抜け、ふだんの日は定期の列車が全部そろう。API 3 の e2e で確かめてある。
- 列車位置情報の時刻指定モードは URL の `calendar_id`（定期）のまま。API が運休日つきの子を束ねるので、今の見え方と変わらない。
- 過去の運用情報は変えない。運用は期間で取っていて、臨時の運用も入る。列の見出しは定期の名前のままにする（日付で動くページでの臨時の印は、spec §2.5 で後回しにしている）。
- 運用別時刻表・編成別時刻表・記録（運用ごと）も、この段で臨時の日に対応する（2026-12-13 ユーザー指示。spec には無かったページで、別の段に分けない）。日付で開いたときだけ組で読み、ダイヤで開いたときは今までどおり。臨時の印は付けない
- 運用表・行路図・全線時刻表・駅別時刻表・ダイヤグラムは変えない（spec の client 3・4 と、後回しにした運用表の段）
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

### Task 8: 手元で臨時の日を作って確かめる・ADR

controller が行う。手元の API（v4.16.0 相当）と手元の DB を使い、本番には何も書かない。

- [ ] **Step 1:** 手元の API に `POST /v3/special-timetables` で、replace の臨時を作る。運転日は 1 日で、親は今の土休日ダイヤ。親の運用をコピーし、運用 1 つの番号を `91K` に替える。定期列車 1 本を `PUT replaced-trips` で臨時に置き換える。append の臨時（`91K` だけを持つ）でもよい。どちらで作るかは、その時点の API の入力の形で決める
- [ ] **Step 2:** `ng serve` で手元の client を開き、時計をその日に合わせて次を確かめる（Playwright の `clock`）。
  - 列車ピッカーに臨時の列車が出て、置き換えた定期列車が出ない
  - 91K で投稿の確認まで進める（送る直前で止める）
  - リアルタイム運用情報に 91K の行がある
  - 列車位置情報に臨時の列車が出る
  - ダッシュボードの走行本数が臨時の分だけ変わる
  - 運用別時刻表を 91K・その日の日付で開くと、行路が出る
  - 編成別時刻表で、その日に 91K に入った編成の行が出る（目撃を手元の DB に 1 件入れて確かめる）
  - 記録の運用ごとで、その日のマスに 91K が出る
- [ ] **Step 3:** 臨時の無い日にも同じページを開き、今の本番と数が同じであることを確かめる
- [ ] **Step 4:** 作った臨時を `DELETE` で消し、置き換えた列車が定期に戻ったことを確かめる
- [ ] **Step 5:** client の ADR-0028「日付で動くページはその日に有効なダイヤの組で読む」を書く（natural-japanese で書き、yomiyasu で推敲する）。コミット `docs: :memo: 日付で動くページの読み方を ADR-0028 にする`
