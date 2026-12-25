# 定期ダイヤ・運用・祝日の管理の画面（計画 2・client） 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin/regular-timetable`（改正の一覧と作る・日を動かす・取り消す）・`/admin/regular-timetable/:calendarId`（運用番号のまとめての足し消しと前のダイヤとの違い）・`/admin/holidays`（祝日の貼り付け・削除・そろえる）を作り、臨時ダイヤの画面の運転日の書き込みを `/v3/calendars/:id/dates` に移し、作成・編集・削除・置き換える列車を manager にだけ出す。

**Architecture:** API の口は `libs/calendar` の `CalendarQuery`／`CalendarService` に足し、書き込みのあとは今の臨時と同じく `invalidate('timetable')` を呼ぶ。`CalendarQuery.findMany` を `'timetable'` の失効に入れ、改正の書き込みのあとに `CalendarListState.fetch()` を呼び直す。画面は 3 つのページをそれぞれ「ページ＝store＋service＋component」の標準構成で作り、貼り付けの読み方・祝日の送り方・改正のまとめ方・前のダイヤとの違いは I/O を持たない関数として各ページの `utils/` に置く。

**Tech Stack:** Angular 22（standalone・OnPush・SSR は `admin/**` が `RenderMode.Client`）・NgRx SignalStore・Angular Material・Tailwind（`tw-` 接頭辞）・date-fns・Jest 30

**Spec:** `docs/superpowers/specs/2026-12-18-admin-regular-timetable-design.md`（2026-12-18 承認）と、`docs/superpowers/specs/2026-12-18-admin-section-design.md` の「2026-12-18 の追記」。口と形は api の `wt-api-regular/docs/superpowers/plans/2026-12-18-regular-timetables.md` の「client が頼る口と形」が正（下の「API の計画に合わせたこと」）。

## API の計画に合わせたこと（client の設計と食い違った所）

送る形は API の計画に従う。

1. **改正の取り消しの条件。** client の設計は「⋮ はいちばん新しい改正で始まりの日が今日より後なら出す。取り消しは `tripCount` が 1 以上なら押せない」。API の計画は、これに加えて **2 行とも `childCalendarIds` が空**であることを条件にする（ほかに `trip_operation_lists` が残っていても 422）。⋮ を出す条件は client の設計のまま、「取り消し」を押せる条件に `childCalendarIds` が空であることを足す。
2. **改正の日を変更する body。** 設計には書いていない。API は `PATCH /v3/calendars/revisions/:startDate` に `{ startDate }`（動かした先）を受け、200 で `RevisionResult` を返す。
3. **改正を作る body。** `{ startDate, copyOperations, copyHolidays }`。応答は 201 の `RevisionResult`（`created`・`ended`・`copiedHolidayDates`）。
4. **運用番号の取得のキャッシュ。** 設計は「API の側も共有キャッシュを通さずに毎回読む」と書くが、API の計画では `GET /v3/operations/calendar/:calendarId` は `private, max-age=3600`。運用を書いたら `invalidate('timetable')`（今の `CalendarService#invalidate`）を呼び、読み直しは `forceReload: true` にする。`kind=regular` と `/holidays` は `no-store` なので、`QueryCache` に入れず毎回取る。
5. **まとめて消す口が返す 404。** `DELETE /v3/calendars/:id/operations` は、そのカレンダーのものでない id が混ざると 404。設計の 422 の表には無いので、404 の文を「対象の運用が見つかりません。再読み込みしてください」にする。
6. **臨時の運転日を全部外す `DELETE …/dates` は 422**（「運転日をすべては外せません。臨時ダイヤを消してください」）。今のフォームは運転日が 0 日なら保存できないので、画面の動きは変わらない。
7. **1 つの運用を消す口の 422 の文**が「列車か目撃が残っている運用は削除できません: <番号>」に変わる。client は API の文をそのまま出すので直す所は無い。
8. **祝日の一覧の幅。** `from`〜`to` は両端を含めて 1096 日まで。祝日のページは 1 年ずつ取るので収まる。貼り付けの確かめで取るときは、この幅を超えたら「追加」を押せなくする。

## 計画で決めたこと

設計が「作る人に任せる」とした所と、コードを読んで決める必要があった所。

1. **ストア。** ページごとに 1 つ（`AdminRegularTimetableStore`・`AdminRegularTimetableDetailStore`・`AdminHolidaysStore`）。どれも `withSettingsStorage`・`withOfflineSnapshots` は付けない。
2. **運用の画面の「定期でない id」の判定。** `GET /v3/calendars/:id` を別に呼ばず、`findManyRegular()` の結果に `calendarId` が無ければ「見つかりません」（`NotFoundContentComponent`）にする。前のダイヤを決めるのに一覧が要るので、1 本で済む。UUID の形でない id は API を呼ばずに同じ表示にする。
3. **`CalendarListState` を取り直す場所。** `AdminRegularTimetableService` の改正の 3 つの書き込みの成功のあと。`findMany` は `'timetable'` の失効で捨てられ、`requestCache('timetable')` で `cache: 'reload'` になるので、`fetch()` は新しい一覧を取る。
4. **日付の欄。** 臨時ダイヤの作成ダイアログと同じ `MatDatepicker`＋`CustomDateFnsAdapter`＋`MAT_DATE_LOCALE: ja`。「今日」は `railwayDateKey()`（`core/utils/railway-day.ts`。4 時区切りで API の `getBaseDate` と同じ）。
5. **祝日を貼ったときの memo。** 貼った名前があればそれ、無ければ（片側だけの日で）残っている側の memo。両方の行がある日（`aligned`・`type-mismatch`）は「既に祝日の日」として外す。
6. **祝日を貼ったときの確かめ。** 貼った日の最小〜最大で `findHolidays` を 1 回呼び、片側だけの日を見分ける。幅が 1096 日を超えるか、1 つのダイヤに送る日が 400 を超えると「追加」を押せない。
7. **エラーの文の関数。** `pages/admin/utils/admin-error-message.util.ts` の `adminErrorMessage(error, { fallback, forbidden })`。臨時の `special-error-message.util.ts` は消し、呼ぶ所を移す。
8. **臨時の編集の失敗のときの「差の取り直し」。** フォームは開いたときの運転日を `baseline` の signal に持つ。途中で失敗したら、service が一覧を読み直したあと、フォームはストアの同じ id の臨時の `operatingDates` で `baseline` を置き換える。画面の運転日（`operatingDates`）は利用者が編集した値のまま残す。
9. **日付の表示。** `pages/admin/utils/format-date-key.util.ts` に `formatSlashDate('2027-03-13') === '2027/3/13'` と `formatMonthDayWeek('2027-03-22') === '3/22（月）'` を置く（date-fns の `parse`・`format`・`ja`）。
10. **改正の一覧の行。** `<a>` の行（`routerLink="['/admin/regular-timetable', calendarId]"`・右端に `chevron_right`）。行の中の並びは平日ダイヤ・曜日の指定なし（`other`）・土休日ダイヤの順。

## Global Constraints

- Tailwind のクラスには必ず `tw-` 接頭辞を付ける（`tw-border` には `tw-border-solid` も付ける）
- コンポーネントはすべて standalone（`imports: [...]`）で `ChangeDetectionStrategy.OnPush`。注入は `inject()`、private は `#`
- ストアは CLAUDE.md の書き方の SignalStore（`signalStore({ providedIn: 'root' }, ...)`・`withMethods` の中で `patchState`・`fetchSeq` はクロージャ・`withAppDevtools('<名前>')`）。spec でストアを書くときは `unprotected`
- ページから `libs/*/infrastructure/` を import しない。`usecase/` だけを使う
- 管理の画面の見た目（#385 で決めた形）: 中身は全幅のカード（`tw-rounded-card tw-bg-white tw-p-4`）。作る・追加するボタンはカードの右上。保存のように入力の最後に押すボタンは右下。ページの説明文は画面に置かずヘッダーの「?」のヘルプに書く。ページ名と同じ見出しはカードに置かない。ツールバーの題（route の `data.title`）はナビの名前と同じ「定期ダイヤ」「定期ダイヤ」「祝日」
- ナビの名前「定期ダイヤ」「祝日」とボタンの「改正を作る」は、ユーザーが決めた語なので変えない
- 画面の文言は `docs/style-profile.md` の文体（です・ます、「表示する・選択する・のみ」など）。この計画に書いた文は仮の文。各 Task で natural-japanese で書き、yomiyasu で推敲してからコミットし、ユーザーに見せる前にもう一度通す。spec の確かめは、文言でなく `data-testid` で行う（ユーザーの決めた語は文言で確かめてよい）
- 権限: `/admin/regular-timetable`・`/admin/regular-timetable/:calendarId` は editor と manager、`/admin/holidays` は manager だけ（`managerGuard`）。改正の操作と臨時ダイヤの作成・編集・削除・置き換える列車は `UserState.isManager()` で manager にだけ出す（API が 403 で断るので、出し分けは案内のため）
- 祝日を足すときは組ごとに土休日ダイヤ → 平日ダイヤ、消すときは平日ダイヤ → 土休日ダイヤの順に送る。臨時の編集は `DELETE …/dates` → `PATCH /v3/calendars/:id`（`operatingDates` を入れない）→ `POST …/dates` の順
- 上限: 運用番号は 1〜200 個・1 つ 10 文字まで・空白なし。日付は 1 回 1〜400 個
- jest は全体を流さない。`npx jest --testPathPatterns=<変えたファイルの spec>` で関係する spec だけ流す（複数は `--testPathPatterns=a.spec.ts --testPathPatterns=b.spec.ts`）。時刻にかかる spec は `TZ=UTC` でも流す
- prettier は触ったファイルにだけ流す（`npx prettier --write <files>`）
- `npm install` はしない。`git stash` は使わない。push はしない
- コミットは Conventional Commits＋絵文字のテキスト形式で日本語（例 `feat: :sparkles: …`）。メッセージは `.context/` の下のファイルに書いて `git commit -S -F <file>` で渡し、git commit はサンドボックスの外で流す（GPG 署名）。末尾に次の 2 行を付ける

  ```
  Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
  Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt
  ```

- 画面を変える Task は、手元の dev server で本番の写しの DB を使って画面を見てから完了にする（jest が通っただけで完了にしない）。`ng serve` はサンドボックスの外で、proxy は `localhost:3011`（手元の api は `wt-api-regular` の API の計画のブランチ）。開くのは `http://localhost:4200`（127.0.0.1 では Cookie が付かない）。ログインは `dev-manager`／`dev-editor`、パスワード `Dev-password1!`。Playwright では広告と GA のドメイン（`*.googlesyndication.com`・`*.doubleclick.net`・`*.google-analytics.com`・`*.googletagmanager.com`）を `route.abort()` で止め、`serviceWorkers: 'block'` にする
- 出す順: api の計画 2 が本番に出てから client を出す（api が先でないと新しい画面が 404）。client を出したあとに api の別 PR で `PATCH` の `operatingDates` が消える

## Review Focus

1. 祝日を貼ったら 2 つ目（平日ダイヤ）の `POST` が 422 で止まる → 1 つ目に送った日が `holiday-only` として一覧に警告で出て、通知に API の文と「一部の日が片側のみに登録されている場合があります」が出る → Task 10 の service spec と component spec
2. 臨時の編集で親を付け替えると同時に運転日を足し外しする → `DELETE`・`PATCH`・`POST` の順に呼ばれ、途中で 422 ならダイアログは閉じず、読み直した運転日を基準に次の保存の差を取る → Task 3 の spec
3. 全角・読点・タブの混じった運用番号の貼り付け（`０１Ｋ、02k\t03K`）→ `01K 02K 03K` にそろう。「01K」と「1K」はそろえない → Task 8 の util spec
4. 改正を作ったあと、別のページ（列車の追加の操作帯）のダイヤの選択肢に新しい組が出る → Task 1 の query spec（失効で取り直す）と Task 6 の spec（`CalendarListState.fetch` を呼ぶ）、Task 13 の手元の確かめ
5. editor が URL を打って `/admin/holidays` を開く・臨時ダイヤの ⋮ を開く → 祝日は `/` に戻って「この画面を開く権限がありません」、臨時の ⋮ には列車の追加・運用の割り当て・運用だけ → Task 4 と Task 9 の spec

---

### Task 1: calendar の口を足す

**Files:**
- Create: `src/app/libs/calendar/infrastructure/models/regular-timetable.model.ts`・`revision-result.model.ts`・`holiday.model.ts`、`src/app/libs/calendar/infrastructure/builders/regular-timetable.dto.builder.ts`（と spec）、`src/app/libs/calendar/usecase/dtos/regular-timetable.dto.ts`・`revision.dto.ts`・`holiday.dto.ts`
- Modify: `src/app/libs/calendar/infrastructure/queries/calendar.query.ts`・`calendar.query.spec.ts`、`src/app/libs/calendar/usecase/calendar.service.ts`・`calendar.service.spec.ts`、`src/app/libs/calendar/usecase/dtos/special-calendar-details.dto.ts`

**Interfaces:**
- Produces（usecase の型）:

```ts
export type DayPattern = 'weekday' | 'holiday' | 'other';
export interface RegularTimetableDto extends CalendarDetailsDto {
    dayPattern: DayPattern; operationCount: number; tripCount: number; childCalendarIds: string[];
}
export interface CreateRevisionDto { startDate: string; copyOperations: boolean; copyHolidays: boolean }
export interface RevisionResultDto {
    created: { calendarId: string; calendarName: string; dayPattern: DayPattern; startDate: string; endDate: string | null; operationCount: number }[];
    ended: { calendarId: string; calendarName: string; endDate: string }[];
    copiedHolidayDates: string[];
}
export type HolidayStatus = 'aligned' | 'weekday-only' | 'holiday-only' | 'type-mismatch' | 'no-pair';
export interface HolidayRowDto { calendarDateId: string; exceptionType: 1 | 2; memo: string | null }
export interface HolidayDto {
    date: string; memo: string | null; status: HolidayStatus;
    weekdayCalendarId: string | null; holidayCalendarId: string | null;
    weekdayRow: HolidayRowDto | null; holidayRow: HolidayRowDto | null;
}
export interface AddCalendarDateDto { date: string; memo?: string }
export type UpdateSpecialCalendarDto = Partial<Omit<CreateSpecialCalendarDto, 'operatingDates'>>;
```

- Produces（`CalendarService`。書き込みはどれも成功のあと `#invalidate()`）:
  - `findManyRegular(): Observable<RegularTimetableDto[]>`
  - `createRevision(body: CreateRevisionDto): Observable<RevisionResultDto>`
  - `moveRevision(startDate: string, to: string): Observable<RevisionResultDto>`
  - `cancelRevision(startDate: string): Observable<void>`
  - `findHolidays(params: { from: string; to: string }): Observable<HolidayDto[]>`
  - `addDates(calendarId: string, dates: AddCalendarDateDto[]): Observable<CalendarDateDetailsDto[]>`
  - `removeDates(calendarId: string, dates: string[]): Observable<void>`
  - `removeOperations(calendarId: string, operationIds: string[]): Observable<void>`
- `CalendarQuery` に同名のメソッド。`findManyRegular`・`findHolidays` は `QueryCache` を通さず `HttpClient.get` を直接呼ぶ（`no-store`）。body 付きの DELETE は `this.#http.delete<void>(url, { body })`。`addDates` の応答は `CalendarDateDtoBuilder.buildFromModels`、`findManyRegular` は `RegularTimetableDtoBuilder`（`id` → `calendarId`）。
- `TIMETABLE_METHODS` に `'findMany'` を足し、`findMany` の GET に `cache: this.#invalidator.requestCache('timetable')` を付ける。

- [ ] **Step 1: spec を書く**（`calendar.query.spec.ts` の今の書き方。`HttpTestingController`）
  - `it('findManyRegular は kind=regular を呼び、id を calendarId に直す')` — `GET …/v3/calendars?kind=regular`、応答 `{ id: 'W1', dayPattern: 'weekday', operationCount: 105, tripCount: 0, childCalendarIds: [] … }` → `calendarId: 'W1'`
  - `it('findManyRegular は毎回取る')` — 2 回 subscribe すると 2 本の要求
  - `it('改正の 3 つの口')` — `POST …/revisions` body `{ startDate: '2027-03-13', copyOperations: true, copyHolidays: true }`、`PATCH …/revisions/2027-03-13` body `{ startDate: '2027-03-20' }`、`DELETE …/revisions/2027-03-13`
  - `it('findHolidays は from・to を付けて /holidays を呼ぶ')`
  - `it('日付の口は POST で dates を送り、DELETE は body に dates を入れる')` — `req.request.method === 'DELETE'`・`req.request.body` が `{ dates: ['2027-03-22'] }`
  - `it('運用をまとめて消す口は DELETE の body に operationIds を入れる')`
  - `it("findMany は 'timetable' の失効で取り直す")`（今の `findOne` の同名の spec と同じ形）
  - `calendar.service.spec.ts`: `it('改正・日付・運用の書き込みのあとに timetable を失効させる')` — 8 つの書き込みのうち `createRevision`・`addDates`・`removeOperations` で `invalidate` が `'timetable'` で 1 回
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/libs/calendar` → 新しいメソッドが無くて FAIL
- [ ] **Step 3: 実装する。** `UpdateSpecialCalendarDto` から `operatingDates` を外したので、`admin-special-timetable-form` の `update` 呼び出しが型で落ちる。この Task では form の `update` に渡す body から `operatingDates` を除き、運転日の送り方は Task 3 で作る（この Task のコミットの時点で臨時の編集は運転日を送らない。Task 3 とあわせて 1 つの PR に入れる）
- [ ] **Step 4: 通るのを見る** — 同じコマンドと `npx jest --testPathPatterns=src/app/pages/admin/admin-special-timetable` で PASS、`npx tsc --noEmit -p tsconfig.app.json` が通る
- [ ] **Step 5: コミット** — `feat: :sparkles: 改正・祝日・日付・運用をまとめて消す口を calendar に足す`

### Task 2: 管理の画面のエラーの文を 1 つにする

**Files:**
- Create: `src/app/pages/admin/utils/admin-error-message.util.ts`・`admin-error-message.util.spec.ts`
- Delete: `src/app/pages/admin/admin-special-timetable/utils/special-error-message.util.ts`
- Modify: `special-error-message` を import している臨時ダイヤの 4 ファイル（`admin-special-timetable.component.ts`・`-form`・`-operations`・`-replaced-trips`）

**Interfaces:**
- Produces: `adminErrorMessage(error: unknown, options: { fallback: string; forbidden: string }): string`。422 は `error.error.message`（文字列で空でなければ）、無ければ「入力内容に誤りがあります」。403 は `options.forbidden`、404 は「対象が見つかりません。再読み込みしてください」、それ以外と `HttpErrorResponse` でないものは `options.fallback`。臨時の 4 ファイルは `forbidden: '臨時ダイヤを編集する権限がありません'` を渡す。

- [ ] **Step 1: spec を書く** — `it('422 は API の message をそのまま返す')`・`it('422 で message が無ければ「入力内容に誤りがあります」')`・`it('403 は渡した文')`・`it('404 は再読み込みを促す文')`・`it('HttpErrorResponse でなければ fallback')`
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/utils/admin-error-message.util.spec.ts`
- [ ] **Step 3: 実装し、臨時の 4 ファイルを移す**
- [ ] **Step 4: 通るのを見る** — 同じコマンドと `npx jest --testPathPatterns=src/app/pages/admin/admin-special-timetable`
- [ ] **Step 5: コミット** — `refactor: :recycle: 管理の画面の書き込みの失敗の文を 1 つの関数にまとめる`

### Task 3: 臨時ダイヤの運転日を日付の口で送る

**Files:**
- Create: `src/app/pages/admin/admin-special-timetable/utils/diff-operating-dates.util.ts`・`.spec.ts`
- Modify: `services/admin-special-timetable.service.ts`、`components/admin-special-timetable-form/admin-special-timetable-form.component.{ts,html}`、`admin-special-timetable.component.spec.ts`

**Interfaces:**
- Consumes: `CalendarService.addDates`・`removeDates`・`updateSpecial`（Task 1）、`adminErrorMessage`（Task 2）
- Produces:
  - `diffOperatingDates(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] }`（どちらも昇順）
  - `AdminSpecialTimetableService.update(calendarId: string, params: { body: UpdateSpecialCalendarDto | null; added: string[]; removed: string[] }): Observable<void>` — `removed` が空でなければ `removeDates` → `body` が null でなければ `updateSpecial` → `added` が空でなければ `addDates(calendarId, added.map((date) => ({ date })))` を `concat` 的に順に流す。成功しても失敗しても最後に `#refreshSpecials()`。失敗は読み直しのあとに error として流す
  - フォーム: `baseline = signal<string[]>(開いたときの operatingDates)`、`errorMessage = signal<string | null>(null)`。保存は、名前・親・運用の扱いが開いたときと同じなら `body: null`。失敗したら `errorMessage` に `adminErrorMessage(error, { fallback: '保存できませんでした', forbidden: … })` を入れ、`baseline` をストアの同じ id の臨時の `operatingDates` で置き換え、ダイアログは閉じない。エラーはダイアログの本文の下（`data-testid="special-form-error"`・`role="alert"`）に出す。作成（`createSpecial` に `operatingDates` を入れる）は今のまま

- [ ] **Step 1: spec を書く**
  - util: `it('足した日と外した日を昇順で返す')`（before `['2027-01-02','2027-01-01']`、after `['2027-01-03','2027-01-01']` → added `['2027-01-03']`・removed `['2027-01-02']`）、`it('同じなら両方とも空')`
  - component spec（`describe('編集の保存')`）:
    - `it('外す・PATCH・足すの順に呼び、PATCH の body に operatingDates が入らない')` — 呼ばれた順を 1 つの配列に記録し `['removeDates','updateSpecial','addDates']`、`updateSpecial` の第 2 引数に `operatingDates` のキーが無い
    - `it('運転日だけを変えたときは PATCH を呼ばない')`
    - `it('運転日を変えないときは日付の口を呼ばない')`
    - `it('PATCH が 422 なら、足す口を呼ばず、API の文をダイアログに出して閉じない')`
    - `it('失敗のあとの保存は、読み直した運転日との差を送る')` — 1 回目に `removeDates` だけ成功・`updateSpecial` が 422、読み直しの `findManySpecial` が外した後の運転日を返す → 2 回目の保存で `removeDates` が呼ばれない
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-special-timetable`
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを見る**（同じコマンド）。ダイアログの中のエラーの文を natural-japanese＋yomiyasu で確かめる
- [ ] **Step 5: 手元で確かめる** — manager で臨時ダイヤを 1 つ編集し、運転日を 1 日外して 1 日足して保存する。ネットワークで `DELETE …/dates`・`POST …/dates` の順に出て、`PATCH` が出ないこと、一覧の運転日の数が合うこと
- [ ] **Step 6: コミット** — `feat: :sparkles: 臨時ダイヤの運転日の足し外しを日付の口で送る`

### Task 4: 臨時ダイヤのボタンを manager にだけ出す

**Files:**
- Modify: `admin-special-timetable.component.{ts,html,spec.ts}`

**Interfaces:**
- Consumes: `UserState.isManager`
- Produces: コンポーネントに `protected readonly isManager = inject(UserState).isManager`。`special-create`・`special-edit`・`special-replaced`・`special-delete` を `@if (isManager())` で包む。列車の追加（上り・下り）・運用の割り当て・運用は誰にでも出す

- [ ] **Step 1: spec を書く**（`UserState` を `unprotected` で role を入れる）
  - `it('editor には作成・編集・置き換える列車・削除を出さず、列車の追加・運用の割り当て・運用を出す')`
  - `it('manager には全部を出す')`
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-special-timetable/admin-special-timetable.component.spec.ts`
- [ ] **Step 3: 実装する。** 今の spec は manager として動かす（`beforeEach` で role を `manager` にする）
- [ ] **Step 4: 通るのを見る**。手元で dev-editor と dev-manager で ⋮ の中身を見比べる
- [ ] **Step 5: コミット** — `feat: :sparkles: 臨時ダイヤの作成・編集・削除・置き換える列車を manager にだけ出す`

### Task 5: 定期ダイヤの一覧のページ

**Files:**
- Create: `src/app/pages/admin/admin-regular-timetable/`（`admin-regular-timetable.route.ts`・`admin-regular-timetable.component.{ts,html,spec.ts}`・`stores/admin-regular-timetable.store.ts`・`services/admin-regular-timetable.service.ts`・`utils/group-revisions.util.ts`・`.spec.ts`）、`src/app/pages/admin/utils/format-date-key.util.ts`・`.spec.ts`
- Modify: `src/app/pages/admin/admin.route.ts`・`admin.route.spec.ts`

**Interfaces:**
- Consumes: `CalendarService.findManyRegular`（Task 1）
- Produces:

```ts
export interface RevisionGroup {
    startDate: string;
    rows: RegularTimetableDto[];   // weekday → other → holiday の順
    isLatest: boolean;             // weekday・holiday の 2 行がどちらも endDate === null で、startDate がいちばん新しい
    canOperate: boolean;           // isLatest && startDate > today（⋮ を出す条件。manager かどうかはコンポーネントが見る）
    canCancel: boolean;            // canOperate && weekday・holiday の 2 行が tripCount === 0 && childCalendarIds.length === 0
}
export function groupRevisions(rows: readonly RegularTimetableDto[], today: string): RevisionGroup[]; // startDate の降順
export function formatSlashDate(dateKey: string): string;       // '2027-03-13' → '2027/3/13'
export function formatMonthDayWeek(dateKey: string): string;    // '2027-03-22' → '3/22（月）'
```

  - ストア `AdminRegularTimetableStore`: `rows: RegularTimetableDto[]`・`loaded`・`loadError`・`saving`・`loadingQueue`、computed `isLoading`。グループは コンポーネントの `computed(() => groupRevisions(store.rows(), railwayDateKey()))`
  - service `AdminRegularTimetableService`（route の providers）: `fetch(): Observable<FetchResult>`（臨時の service と同じ `'loaded' | 'failed' | 'stale'`）
  - route: `ADMIN_REGULAR_TIMETABLE_ROUTES`、`data: { title: '定期ダイヤ', description: '定期ダイヤを改正ごとに表示し、改正の作成と運用番号の管理を行います。' }`（仮の文）、`resolve: { from: pageResolver() }`
  - `admin.route.ts` に `{ path: 'regular-timetable/:calendarId', … }` を Task 7 で、`{ path: 'regular-timetable', loadChildren: … ADMIN_REGULAR_TIMETABLE_ROUTES }` をこの Task で、`special-timetable` の前に足す
  - 画面: 全幅のカード 1 枚（`data-testid="regular-card"`）。右上に「改正を作る」（`data-testid="revision-create"`・`isManager()` のときだけ。Task 6 でダイアログを付ける）。グループごとに見出しの行「2027/3/13 改正」と、`canOperate && isManager()` のときだけ ⋮（`data-testid="revision-menu"`）。行（`data-testid="regular-row"`）は `<a>` で、名前・期間（`2026/3/14〜2027/3/12`、終わりが null なら `2027/3/13〜`）・「運用 105・列車 1869」・`other` の行は「曜日の指定なし」。空のときは「定期ダイヤはありません」

- [ ] **Step 1: spec を書く**
  - `group-revisions.util.spec.ts`（W=平日・H=土休日・O=other。2026-03-14 の組は終わり 2027-03-12、2027-03-13 の組は終わり null、2023-03-18 の組に O）:
    - `it('startDate でまとめ、新しい順に並べる')` → `['2027-03-13','2026-03-14','2023-03-18']`
    - `it('other の行は同じ startDate のまとまりに、平日と土休日の間に入る')`
    - `it('いちばん新しい組で始まりが今日より後なら canOperate')` — today `'2026-12-18'` → 2027-03-13 の組だけ true。today `'2027-03-13'` → false
    - `it('列車が 1 本でもあるか、子の臨時があれば canCancel にしない')`
    - `it('終わりの日が入った組は isLatest にしない')`
  - `format-date-key.util.spec.ts`: 上の 2 例と `'2027-01-01'` → `'1/1（金）'`
  - component spec: `it('manager にのみ「改正を作る」と ⋮ を出す')`・`it('行は /admin/regular-timetable/<id> へのリンク')`・`it('曜日の指定なしの行に「曜日の指定なし」を添える')`・`it('ページ名と同じ見出しも説明文も置かない')`
  - `admin.route.spec.ts`: `it('editor は /admin/regular-timetable を開ける')`
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-regular-timetable --testPathPatterns=src/app/pages/admin/utils --testPathPatterns=src/app/pages/admin/admin.route.spec.ts`
- [ ] **Step 3: 実装する**（文言は natural-japanese＋yomiyasu）
- [ ] **Step 4: 通るのを見る**（同じコマンド）
- [ ] **Step 5: 手元で確かめる** — dev-editor と dev-manager で開き、改正のまとまりと「JR渋谷駅工事臨時ダイヤ」の行の入り方、件数を DB と見比べる
- [ ] **Step 6: コミット** — `feat: :sparkles: 定期ダイヤを改正ごとに並べる管理のページを足す`

### Task 6: 改正を作る・日を動かす・取り消す

**Files:**
- Create: `src/app/pages/admin/admin-regular-timetable/components/admin-regular-timetable-revision-form/admin-regular-timetable-revision-form.component.{ts,html}`
- Modify: `admin-regular-timetable.component.{ts,html,spec.ts}`・`services/admin-regular-timetable.service.ts`

**Interfaces:**
- Consumes: `CalendarService.createRevision`・`moveRevision`・`cancelRevision`（Task 1）、`groupRevisions`・`formatSlashDate`（Task 5）、`adminErrorMessage`（Task 2）、`CalendarListState.fetch`
- Produces:
  - service: `createRevision(body: CreateRevisionDto): Observable<RevisionResultDto>`・`moveRevision(startDate: string, to: string): Observable<RevisionResultDto>`・`cancelRevision(startDate: string): Observable<void>`。どれも `saving` を立て、成功したら一覧を `findManyRegular()` で読み直し、`CalendarListState.fetch()` を呼ぶ（取り直しの失敗は通知だけで、書き込みは成功として返す）
  - ダイアログ `AdminRegularTimetableRevisionFormComponent`、data は `{ mode: 'create'; previous: RevisionGroup } | { mode: 'move'; target: RevisionGroup; previous: RevisionGroup | null }`、閉じる値は `boolean`。欄は始まりの日（`MatDatepicker`・`min` は今日の翌日）、create のときだけ「運用番号を前のダイヤから写す」「始まりの日以降の祝日を前のダイヤから写す」（どちらも最初から true）。下の文は「前のダイヤ（平日ダイヤ・土休日ダイヤ {previous の startDate}〜）は、終わりの日が {選んだ日の前日} になります。」。move では今と同じ日・今日以前は「変更」を押せない。422 などの失敗は `role="alert"` でダイアログの中に出し、閉じない
  - 取り消しは `ConfirmDialogService.open` で「{2027/3/13} 改正を取り消します。平日ダイヤと土休日ダイヤ、その運用と祝日を削除し、前のダイヤの終わりの日を空にします。」（`goButtonColor: 'warn'`）。⋮ の「取り消し」は `canCancel` が false なら `disabled`
  - 通知: 「改正を作成しました」「改正の日を変更しました」「改正を取り消しました」

- [ ] **Step 1: spec を書く**（component spec）
  - `it('作成ダイアログは 2 つのチェックが入った状態で開き、startDate と 2 つの値を送る')` — `createRevision` が `{ startDate: '2027-03-13', copyOperations: true, copyHolidays: true }`
  - `it('作成のあとに一覧を読み直し、CalendarListState.fetch を呼ぶ')`
  - `it('作成が 422 なら、API の文をダイアログの中に出して閉じない')`
  - `it('日を変更すると moveRevision(元の日, 新しい日) を送る')`
  - `it('取り消しは確認のあとに cancelRevision を送る。列車のある改正では押せない')`
  - `it('前のダイヤの終わりの日の文が、選んだ日の前日になる')` — 2027-03-13 を選ぶと文に「2027/3/12」
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-regular-timetable`
- [ ] **Step 3: 実装する**（文言は natural-japanese＋yomiyasu）
- [ ] **Step 4: 通るのを見る**
- [ ] **Step 5: 手元で確かめる** — dev-manager で 2027-03-13 の改正を作り、一覧に組が出ること、列車の追加のページの操作帯のダイヤの選択肢に新しい組が出ること（再読み込みなしで）、日を 2027-03-20 に動かして戻すこと、最後に取り消して元に戻すことを見る
- [ ] **Step 6: コミット** — `feat: :sparkles: 改正を作る・日を変更する・取り消すダイアログを足す`

### Task 7: 運用のページ（表示と前のダイヤとの違い）

**Files:**
- Create: `src/app/pages/admin/admin-regular-timetable-detail/`（`admin-regular-timetable-detail.route.ts`・`admin-regular-timetable-detail.component.{ts,html,spec.ts}`・`stores/admin-regular-timetable-detail.store.ts`・`services/admin-regular-timetable-detail.service.ts`・`utils/previous-calendar-diff.util.ts`・`.spec.ts`）
- Modify: `admin.route.ts`・`admin.route.spec.ts`

**Interfaces:**
- Consumes: `CalendarService.findManyRegular`、`OperationService.findManyByCalendarId({ calendarId, forceReload: true })`、`formatSlashDate`
- Produces:

```ts
export function findPreviousCalendar(rows: readonly RegularTimetableDto[], target: RegularTimetableDto): RegularTimetableDto | null;
// 同じ calendarName・dayPattern が other でない・startDate < target.startDate のうち startDate がいちばん新しいもの
export function diffOperationNumbers(current: readonly string[], previous: readonly string[]): { added: string[]; removed: string[] };
// どちらも localeCompare(…, 'ja', { numeric: true }) の順
export function sortOperations<T extends { operationNumber: string }>(operations: readonly T[]): T[];
```

  - ストア `AdminRegularTimetableDetailStore`: `calendar: RegularTimetableDto | null`・`previous: RegularTimetableDto | null`・`operations: OperationDetailsDto[]`・`previousNumbers: string[]`・`selectedIds: string[]`・`notFound: boolean`・`loaded`・`loadError`・`saving`・`loadingQueue`。`setSelected(ids)`・`toggle(id)`・`selectAll(on)`
  - service `AdminRegularTimetableDetailService.fetch(calendarId: string): Observable<FetchResult>` — `calendarId` が UUID の形（`/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i`）でなければ `notFound`。`findManyRegular()` に無ければ `notFound`。あれば対象と前のダイヤの運用を `forkJoin` で取る。`calendarId` は `ActivatedRoute.paramMap` から `toSignal` で読み、変わるたびに取り直し、選択を空にする
  - route: `ADMIN_REGULAR_TIMETABLE_DETAIL_ROUTES`、`data: { title: '定期ダイヤ', description: '定期ダイヤの運用番号を管理します。' }`（仮の文）。`admin.route.ts` の `regular-timetable` の前に `{ path: 'regular-timetable/:calendarId', loadChildren: … }`
  - 画面: カードの見出しの行「{2027/3/13} 改正 {平日ダイヤ}（{2027/3/13}〜）」。違いの欄（`data-testid="operation-diff"`）は前のダイヤがあるときだけ、「前のダイヤ（{2026/3/14} 改正）との違い」「追加 …」「削除 …」、両方空なら「違いはありません」。運用は `mat-checkbox` の格子（`tw-grid tw-grid-cols-3 sm:tw-grid-cols-6 lg:tw-grid-cols-10`。押せる範囲は 40px 以上）、`data-testid="operation-cell"`。見つからないときは `NotFoundContentComponent`

- [ ] **Step 1: spec を書く**
  - util: `it('前のダイヤは同じ名前で直前の startDate のもの')`（2023・2026・2027 の平日ダイヤ → 2027 の前は 2026）、`it('other の行は前のダイヤに選ばない')`、`it('前のダイヤが無ければ null')`、`it('追加と削除を番号順に返す')`（current `['91K','01K','02K']`・previous `['37G','01K','02K']` → added `['91K']`・removed `['37G']`）、`it('番号は数の順に並べる')`（`['10K','9K','01K']` → `['01K','9K','10K']`）
  - component: `it('見出しに改正の日とダイヤの名前を出す')`・`it('前のダイヤとの違いを出し、違いが無ければ「違いはありません」')`・`it('前のダイヤが無ければ違いの欄を出さない')`・`it('一覧に無い id と UUID でない id は見つからない表示')`
  - `admin.route.spec.ts`: `it('editor は /admin/regular-timetable/<uuid> を開ける')`
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-regular-timetable-detail --testPathPatterns=src/app/pages/admin/admin.route.spec.ts`
- [ ] **Step 3: 実装する**（文言は natural-japanese＋yomiyasu）
- [ ] **Step 4: 通るのを見る**
- [ ] **Step 5: 手元で確かめる** — 2026-03-14 の平日ダイヤと、Task 6 で作った 2027-03-13 の平日ダイヤ（運用を写したもの）を開き、件数が一覧と合い、違いが「違いはありません」になること。360px で格子が 3 列
- [ ] **Step 6: コミット** — `feat: :sparkles: 定期ダイヤの運用番号と前のダイヤとの違いを表示するページを足す`

### Task 8: 運用をまとめて足す・消す

**Files:**
- Create: `src/app/pages/admin/admin-regular-timetable-detail/utils/parse-operation-numbers.util.ts`・`.spec.ts`、`components/admin-regular-timetable-detail-add/admin-regular-timetable-detail-add.component.{ts,html}`
- Modify: `admin-regular-timetable-detail.component.{ts,html,spec.ts}`・`services/admin-regular-timetable-detail.service.ts`

**Interfaces:**
- Consumes: `CalendarService.addOperations`・`removeOperations`（Task 1）、`adminErrorMessage`（Task 2）
- Produces:

```ts
export const MAX_OPERATION_NUMBERS = 200;
export const MAX_OPERATION_NUMBER_LENGTH = 10;
export interface OperationNumbersPreview {
    toAdd: string[];        // 番号順
    existing: string[];     // 既にある運用（追加しない）
    duplicates: string[];   // 入力の中で 2 回目以降に出た番号（1 つずつ）
    tooLong: string[];      // 10 文字を超える番号
    canSubmit: boolean;     // tooLong が空 && 1 <= toAdd.length <= 200
}
export function parseOperationNumbers(input: string, existingNumbers: readonly string[]): OperationNumbersPreview;
```

  - 読み方: `input.normalize('NFKC').toUpperCase()` → `split(/[\s,、，]+/)` → 空を捨てる → 重複をまとめる → 既にある番号を外す → 10 文字超えを `tooLong` に。「01K」と「1K」はそろえない
  - service: `addOperations(numbers: string[]): Observable<OperationDetailsDto[]>`・`removeOperations(ids: string[]): Observable<void>`。成功したら運用を読み直し（`forceReload: true`）、消したときは選択を空にする。422 のときは選択をそのまま残す
  - ダイアログ: 複数行の入力欄（`data-testid="operation-numbers-input"`）、下にプレビュー（「追加する運用 N 件: …」「既にある運用 N 件（追加しません）: …」「重複 N 件: …」、10 文字超えはエラーの色で「10 文字を超える番号があります: …」、200 件超えは「一度に追加できるのは 200 件までです」）。「追加」は右下で `canSubmit` が false なら押せない。422 は通知に出し、閉じない。成功の通知は「運用を {N} 件追加しました」
  - 「選択した運用を削除」は格子の上の操作の行（「すべて選択」「選択中 N 件」と同じ行）。確認「選択した {N} 件の運用を削除します。」のあと `removeOperations`。0 件か 200 件超えなら押せない。通知「運用を {N} 件削除しました」

- [ ] **Step 1: spec を書く**
  - util:
    - `it('全角を半角に、英字を大文字にそろえる')` — `'０１Ｋ 02k'` → toAdd `['01K','02K']`
    - `it('改行・タブ・カンマ・読点で区切り、空の欄を捨てる')` — `'01K\n02K\t03K,04K、05K，06K,,'` → 6 件
    - `it('入力の中の重複は 1 つにまとめ、duplicates に出す')` — `'01K 01K 02K'` → toAdd `['01K','02K']`・duplicates `['01K']`
    - `it('既にある番号を外す')` — existing `['01K']` → existing `['01K']`、toAdd に無い
    - `it('01K と 1K はそろえない')`
    - `it('10 文字を超える番号があれば送れない')` — `'12345678901'` → tooLong、`canSubmit: false`
    - `it('0 件と 201 件は送れず、200 件は送れる')`
  - component:
    - `it('まとめて追加は toAdd だけを送り、成功したら件数を通知して一覧を読み直す')`
    - `it('追加が 422 なら通知に API の文を出し、ダイアログを閉じない')`
    - `it('選択した運用を確認のあとにまとめて消す')` — `removeOperations` が選んだ 2 つの id
    - `it('削除が 422 なら API の文を通知し、選択を残す')`
    - `it('すべて選択で全部の運用を選び、もう一度で外す')`
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-regular-timetable-detail`
- [ ] **Step 3: 実装する**（文言は natural-japanese＋yomiyasu）
- [ ] **Step 4: 通るのを見る**
- [ ] **Step 5: 手元で確かめる** — 2027-03-13 の平日ダイヤに `９１Ｋ、92K 01K` を貼り、プレビューが「追加 91K 92K・既にある 01K」になり、追加後に違いの欄に「追加 91K 92K」が出ること。2 つ選んで消すと違いから消えること。2026-03-14 の運用（列車のある番号）を消そうとすると 422 の文が出ること
- [ ] **Step 6: コミット** — `feat: :sparkles: 定期ダイヤの運用番号を貼り付けでまとめて追加し、選んでまとめて削除する`

### Task 9: 祝日のページ（一覧）

**Files:**
- Create: `src/app/pages/admin/admin-holidays/`（`admin-holidays.route.ts`・`admin-holidays.component.{ts,html,spec.ts}`・`stores/admin-holidays.store.ts`・`services/admin-holidays.service.ts`・`utils/holiday-status-message.util.ts`・`.spec.ts`）
- Modify: `admin.route.ts`・`admin.route.spec.ts`

**Interfaces:**
- Consumes: `CalendarService.findHolidays`・`findManyRegular`（Task 1）、`formatMonthDayWeek`（Task 5）
- Produces:
  - `holidayStatusMessage(status: HolidayStatus): string | null` — `aligned` は null、`weekday-only`「平日ダイヤのみに登録されています」、`holiday-only`「土休日ダイヤのみに登録されています」、`type-mismatch`「平日ダイヤと土休日ダイヤの登録が逆です」、`no-pair`「この日を含む定期ダイヤの組がありません」（仮の文）
  - ストア `AdminHolidaysStore`: `year: number`（初めは `railwayDateKey()` の年）・`holidays: HolidayDto[]`・`regulars: RegularTimetableDto[]`・`loaded`・`loadError`・`saving`・`loadingQueue`。`setYear(year)`
  - service `AdminHolidaysService.fetch(): Observable<FetchResult>` — `findHolidays({ from: '<year>-01-01', to: '<year>-12-31' })` と `findManyRegular()` を `forkJoin`
  - route: `ADMIN_HOLIDAYS_ROUTES`、`data: { title: '祝日', description: '平日ダイヤと土休日ダイヤに登録する祝日を管理します。' }`（仮の文）。`admin.route.ts` に `{ path: 'holidays', canActivate: [managerGuard], loadChildren: … }`
  - 画面: カードの 1 行目の左に年の切り替え（`‹`・「2027 年」・`›`。`data-testid="holiday-year-prev"`・`-next`）、右に「祝日を追加」（Task 10）。行（`data-testid="holiday-row"`）は「1/1（金） 元日」、そろっていない日は `warning` のアイコンと `holidayStatusMessage`、右端に ⋮（Task 10）。0 件なら「この年の祝日はありません」

- [ ] **Step 1: spec を書く**
  - util: 5 つの status ごとの文（`aligned` は null）
  - component: `it('今年の 1/1〜12/31 を取る')`（`railwayDateKey` は `jest.useFakeTimers().setSystemTime` で 2026-12-18）、`it('年を切り替えると、その年を取り直す')`、`it('そろっていない日に警告と理由を出す')`
  - `admin.route.spec.ts`: `it('editor が /admin/holidays を開くと / に戻り、案内を出す')`・`it('manager は /admin/holidays を開ける')`
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-holidays --testPathPatterns=src/app/pages/admin/admin.route.spec.ts`（`TZ=UTC` でも流す）
- [ ] **Step 3: 実装する**（文言は natural-japanese＋yomiyasu）
- [ ] **Step 4: 通るのを見る**
- [ ] **Step 5: 手元で確かめる** — 2026 年と 2027 年を見て、DB の `calendar_dates` の祝日と見比べる。dev-editor で URL を打って開けないこと
- [ ] **Step 6: コミット** — `feat: :sparkles: 平日ダイヤと土休日ダイヤの祝日を突き合わせて表示するページを足す`

### Task 10: 祝日を貼り付けで足す・消す・そろえる

**Files:**
- Create: `src/app/pages/admin/admin-holidays/utils/parse-holiday-lines.util.ts`・`.spec.ts`、`utils/plan-holiday-writes.util.ts`・`.spec.ts`、`components/admin-holidays-add/admin-holidays-add.component.{ts,html}`
- Modify: `admin-holidays.component.{ts,html,spec.ts}`・`services/admin-holidays.service.ts`・`services/admin-holidays.service.spec.ts`（新規）

**Interfaces:**
- Consumes: `CalendarService.findHolidays`・`addDates`・`removeDates`（Task 1）、`adminErrorMessage`（Task 2）、`railwayDateKey`
- Produces:

```ts
export interface HolidayLine { date: string; memo: string | null }
export function parseHolidayLines(input: string): { entries: HolidayLine[]; duplicates: string[]; invalidLines: string[] };
// 1 行 1 日。空行を捨てる。頭の日付は /^(\d{4})\/(\d{1,2})\/(\d{1,2})/ か /^(\d{4})-(\d{2})-(\d{2})/。
// 実在しない日（2027/2/30）は invalidLines。日付のあとの [,\t ]+ の後ろを trim して memo（空なら null）。同じ日の 2 回目以降は duplicates。entries は日付の昇順

export interface RegularPair { weekday: RegularTimetableDto; holiday: RegularTimetableDto }
export function findRegularPair(regulars: readonly RegularTimetableDto[], date: string): RegularPair | null;
// date を期間（startDate〜endDate、null は無期限）に含む weekday と holiday を 1 つずつ。2 つ以上なら startDate の新しいほう

export interface HolidayBatch { pair: RegularPair; holidayDates: AddCalendarDateDto[]; weekdayDates: AddCalendarDateDto[] }
export interface HolidayAdditionPlan { batches: HolidayBatch[]; alreadyHoliday: string[]; noPair: string[] }
export function planHolidayAdditions(entries: readonly HolidayLine[], regulars: readonly RegularTimetableDto[], existing: readonly HolidayDto[]): HolidayAdditionPlan;
// 組の無い日は noPair。両方の行がある日は alreadyHoliday。片側だけの日は欠けている側にだけ、memo は貼った名前か残っている側の memo（計画で決めたこと 5）。組ごとに 1 つの batch（pair.holiday.startDate の昇順）

export interface DateWrite { calendarId: string; dates: AddCalendarDateDto[] }
export function planHolidayRemoval(holiday: HolidayDto): { calendarId: string; dates: string[] }[]; // 行のある側だけ。平日ダイヤが先
export function planHolidayAlign(holiday: HolidayDto): DateWrite | null; // weekday-only・holiday-only のときだけ。欠けている側へ、残っている側の memo
```

  - service:
    - `addHolidays(plan: HolidayAdditionPlan): Observable<HolidayWriteResult>`・`removeHoliday(holiday: HolidayDto): Observable<HolidayWriteResult>`・`alignHoliday(holiday: HolidayDto): Observable<HolidayWriteResult>`
    - `type HolidayWriteResult = { ok: true; count: number } | { ok: false; error: unknown; partial: boolean }`。足すときは batch ごとに `holidayDates`（空なら飛ばす）→ `weekdayDates` を順に `addDates`。失敗した所で止め、それより前に 1 本でも書けていれば `partial: true`。成功でも失敗でも最後に `fetch()` で一覧を読み直す
    - `previewAdditions(entries: HolidayLine[]): Observable<HolidayAdditionPlan | 'range-too-wide'>` — 最小〜最大の日で `findHolidays` を呼んで `planHolidayAdditions`。幅が 1096 日を超えれば呼ばずに `'range-too-wide'`
  - コンポーネント:
    - 追加のダイアログ: 入力欄（`data-testid="holiday-lines-input"`）、プレビュー「追加する日 N 件」と 1 行ずつ「2028/1/1（土） 元日 → 2026/3/14 改正の組」、「既に祝日の日 N 件・組の無い日 N 件・読めない行 N 件」。読めない行が 1 つ以上・追加する日が 0 件・1 つのダイヤに 400 日超え・`'range-too-wide'` のときは「追加」を押せない
    - 過ぎた日（`date < railwayDateKey()`）を含む追加・削除・そろえるは、先に `ConfirmDialogService` で「過去の日付が含まれています。過去の運用情報の表示が変わります。」
    - 失敗の通知: `partial` なら `${adminErrorMessage(…)} 一部の日が片側のみに登録されている場合があります。一覧の警告を確認してください。`、そうでなければ `adminErrorMessage(…)`。成功は「祝日を {N} 日追加しました」「祝日を削除しました」「祝日をそろえました」
    - 行の ⋮（`data-testid="holiday-menu"`）: 「削除」（確認のあと）、`weekday-only`・`holiday-only` のときだけ「そろえる」。`type-mismatch` の行には「逆の側を削除してから追加し直してください」の案内を行の中に出す

- [ ] **Step 1: spec を書く**
  - `parse-holiday-lines.util.spec.ts`: `it('YYYY/M/D と YYYY-MM-DD を読む')`・`it('内閣府の CSV の行をそのまま読む')`（`'2027/11/23,勤労感謝の日'` → `{ date: '2027-11-23', memo: '勤労感謝の日' }`）・`it('タブと空白の区切りも読む')`・`it('名前が無ければ memo は null')`・`it('読めない行と実在しない日は invalidLines')`（`'国民の休日'`・`'2027/2/30'`）・`it('同じ日をまとめて duplicates に出す')`・`it('空行を捨てる')`
  - `plan-holiday-writes.util.spec.ts`（旧組 W1/H1 2026-03-14〜2027-03-12、新組 W2/H2 2027-03-13〜）:
    - `it('日ごとに期間を含む組を選び、改正をまたぐと組ごとに分ける')` — 2027-01-01 と 2027-03-22 → batch 2 つ（H1/W1、H2/W2）
    - `it('組の無い日は noPair')`（2026-01-01 で、2026-03-14 より前の組が無い一覧）
    - `it('両方の行がある日は alreadyHoliday')`
    - `it('片側だけの日は欠けている側にだけ送り、名前が無ければ残っている側の memo を使う')`
    - `it('削除は行のある側だけ、平日ダイヤを先にする')`
    - `it('そろえるは欠けている側へ、残っている側の memo を写す。aligned と type-mismatch は null')`
  - `admin-holidays.service.spec.ts`:
    - `it('足すときは組ごとに土休日ダイヤを先に送る')` — 呼び出しの記録が `['H1','W1','H2','W2']`
    - `it('途中で失敗したら止め、partial で返し、一覧を読み直す')` — `W1` が 422 → `H2` を呼ばない・`{ ok: false, partial: true }`・`findHolidays` がもう一度呼ばれる
    - `it('消すときは平日ダイヤを先に送る')`
    - `it('幅が 1096 日を超える貼り付けは確かめの取得を呼ばない')`
  - component: `it('読めない行があれば追加を押せない')`・`it('過ぎた日を含むと先に確認を出す')`・`it('途中で失敗したら、API の文と片側のみの案内を通知する')`・`it('片側だけの日にだけ「そろえる」を出す')`
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/pages/admin/admin-holidays`（`TZ=UTC` でも）
- [ ] **Step 3: 実装する**（文言は natural-japanese＋yomiyasu）
- [ ] **Step 4: 通るのを見る**
- [ ] **Step 5: 手元で確かめる** — 2028 年の内閣府の CSV の数行を貼って足し、両側に入って `aligned` になること。平日ダイヤだけに SQL で 1 日足した日が警告で出て、「そろえる」で直ること。1 日を消すと両側から消えること。ネットワークで送る順を確かめる
- [ ] **Step 6: コミット** — `feat: :sparkles: 祝日を貼り付けでまとめて追加し、削除とそろえるを行えるようにする`

### Task 11: ナビとヘルプ

**Files:**
- Modify: `src/app/layout/components/sidenav/sidenav.component.{html,spec.ts}`、`src/app/layout/page-help/page-help.ts`・`page-help.spec.ts`

**Interfaces:**
- Produces:
  - ナビの「管理」の並び: 投稿管理・列車の追加・定期ダイヤ（`/admin/regular-timetable`・`routerLinkActive` は既定の前方一致）・臨時ダイヤ・祝日（`/admin/holidays`・`isManager()` の `@if` の中、改造の記録の前）・改造の記録
  - `PAGE_HELP_TABLE` に `'/admin/regular-timetable'` と `'/admin/holidays'`。`REGULAR_TIMETABLE_DETAIL: PageHelp` を足し、`findPageHelp` と `toHelpPage` で `path.startsWith('/admin/regular-timetable/')` を見て、GA には `'/admin/regular-timetable/:calendarId'` を送る
  - 文（どれも 3〜5 行。設計の「ヘルプ・SSR・sitemap」の中身を natural-japanese で書き、yomiyasu で推敲して決める）
    - 一覧: 改正ごとの表示、行を選択すると運用の画面へ移動すること、「改正を作る」と「⋮」は manager 権限を持つ利用者のみに表示されること、運用番号と祝日を前のダイヤから写すこと
    - 運用: まとめて追加と、貼り付けの区切り（空白・改行・カンマ・読点）、選択してまとめて削除・列車か目撃が残っている運用は削除できないこと、前のダイヤとの違いの見方
    - 祝日: 平日ダイヤと土休日ダイヤの両方に登録されること、内閣府の CSV の行をそのまま貼れること、警告の付いた日の意味と「そろえる」
    - 臨時ダイヤ（今の 1 行目）: 作成・編集・削除・置き換える列車は manager 権限を持つ利用者のみ、列車の追加と運用は編集の権限を持つ利用者も利用できる形に直す
  - 臨時ダイヤの route の `description` を推敲のときに見直す（editor も開くページなので）

- [ ] **Step 1: spec を書く**
  - sidenav: 今の `it('editor には「管理」の下に投稿管理・列車の追加・臨時ダイヤの 3 行を出す')` を `…投稿管理・列車の追加・定期ダイヤ・臨時ダイヤの 4 行を出す` に、`it('manager には改造の記録を足した 4 行を出す')` を `…定期ダイヤ・祝日・改造の記録を足した 6 行をこの順に出す` に直す。`it('/admin/regular-timetable/<id> でも「定期ダイヤ」を現在地にする')`
  - page-help: `it('定期ダイヤ・祝日は説明のあるページとして扱う')`・`it('運用のページは id を送らずに /admin/regular-timetable/:calendarId に丸める')`・`it('運用のページは id に関わらず説明がある')`・`it('臨時ダイヤのヘルプに、作成・編集は manager のみと書く')`（`manager` を含む行がある）。今の `it('表のすべての説明が 3〜5 行')` が新しい行にも効く
- [ ] **Step 2: 落ちるのを見る** — `npx jest --testPathPatterns=src/app/layout/components/sidenav --testPathPatterns=src/app/layout/page-help`
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを見る**
- [ ] **Step 5: コミット** — `feat: :sparkles: ナビに定期ダイヤと祝日を足し、ヘルプを書く`

### Task 12: ADR

**Files:**
- Create: `docs/adr/0029-calendar-dates-subresource-and-regular-list-invalidation.md`
- Modify: `docs/adr/0002-query-cache-and-invalidator.md`

- [ ] **Step 1: ADR-0029 を書く**（仮題「ダイヤの日付をサブリソースの口で書き、定期ダイヤの一覧を書き込みで捨てる」。natural-japanese で書き、yomiyasu で推敲する）。入れること: 臨時の運転日を差分で `/v3/calendars/:id/dates` に `DELETE`・`PATCH`・`POST` の順に送ること、祝日を 2 つのダイヤへ土休日ダイヤから順に送り、途中で止まった日は一覧の警告と「そろえる」で直すこと、`CalendarQuery.findMany` を `'timetable'` の失効に入れ、改正のあとに `CalendarListState` を取り直すこと、`kind=regular` と `/holidays` は `no-store` なので `QueryCache` に入れないこと。上の「API の計画に合わせたこと」の 1・4
- [ ] **Step 2: ADR-0002 に 1 行足す** — `'timetable'` の窓に、定期ダイヤの一覧（`CalendarQuery.findMany`）も入ったこと
- [ ] **Step 3: コミット**（docs だけ）— `docs: :memo: ダイヤの日付の書き方と定期ダイヤの一覧の失効を ADR-0029 にする`

### Task 13: 通しの確かめ（1280px と 360px）

**Files:** なし（直す所が見つかれば、その Task のファイルを直して別のコミットにする）

- [ ] **Step 1: lint と型とビルド** — `npm run lint`（エラー 0）、`npm run build:prod` が通る。この計画で触った spec をまとめて流す: `npx jest --testPathPatterns=src/app/libs/calendar --testPathPatterns=src/app/pages/admin --testPathPatterns=src/app/layout/components/sidenav --testPathPatterns=src/app/layout/page-help`（全体は流さない）
- [ ] **Step 2: 手元の dev server を用意する** — 手元の api が API の計画のブランチで動いていること（`docker logs` で古いビルドでないこと）。`ng serve` をサンドボックスの外で起動し、Playwright で `http://localhost:4200` を開く（広告と GA のドメインを止め、`serviceWorkers: 'block'`）
- [ ] **Step 3: 1280px と 360px で各ページを見る**（スクリーンショットを `.context/` に残す）
  - `/admin/regular-timetable`: dev-editor（「改正を作る」と ⋮ が無い）・dev-manager（ある）。改正を作るダイアログ・日を変更するダイアログ・取り消しの確認
  - `/admin/regular-timetable/:calendarId`: 見出し・違いの欄・格子（360px で 3 列、チェックボックスの押せる範囲が 40px 以上）・まとめて追加のプレビュー・削除の確認。UUID でない id と存在しない id で「見つかりません」
  - `/admin/holidays`: dev-manager で年の切り替え・警告の行・追加のダイアログのプレビュー・⋮。dev-editor で URL を打つと `/` に戻って通知
  - `/admin/special-timetable`: dev-editor の ⋮ と作成ボタンが無いこと、dev-manager で編集の保存が日付の口で送られること
  - ナビ: dev-editor と dev-manager の「管理」の並び、運用のページで「定期ダイヤ」が現在地になること
  - 各ページの「?」のヘルプ、ツールバーの題
- [ ] **Step 4: 後始末** — 手元の DB に作った 2027-03-13 の改正は取り消し、足した祝日は消す（手元の DB は本番の写しで、本番にはつながっていない）
- [ ] **Step 5: 画面の文言をユーザーに見せる前にもう一度 natural-japanese＋yomiyasu を通し**、スクリーンショットとあわせてユーザーに送る。PR を分けるかどうかは着手前にユーザーに聞いておく（臨時の移し替えは api の `operatingDates` を消す PR より先に出す）
