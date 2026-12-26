# 前のダイヤとの照合ページ（M20・client） 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/admin/regular-timetable/:calendarId/comparison` を作り、前のダイヤの列車を 1 グループずつ確かめて、新しいダイヤに入れる・直して入れる・対象外にする、ができるようにする。

**Architecture:** 突き合わせは api が行い、client は状態を計算し直さない。ページは標準構成（store＋service＋component）で、並べ方・絞り込み・時刻の違いの計算は `utils/` の I/O の無い関数に置く。全駅の時刻は、行を開いたときにだけ取る。

**Tech Stack:** Angular 22（standalone・OnPush）・NgRx SignalStore・Angular Material・Tailwind・Jest 30

**Spec:** `docs/superpowers/specs/2026-12-27-revision-comparison-design.md`。API の形は api の同名の設計と計画（`wt-api-revcmp/docs/superpowers/`）

## Global Constraints

- Tailwind のクラスは `tw-` を付ける。`tw-border` には `tw-border-solid` も付ける。灰の字は `tw-text-muted`。
- コンポーネントは standalone・`OnPush`・`inject()`・private は `#`。ストアは SignalStore で、設定も圏外用の控えも保存しない。
- ページから `libs/*/infrastructure/` を import しない。
- 中身は全幅のカード（`tw-rounded-card tw-bg-white tw-p-4`）。条件は `ControlBandComponent` に置く。ページ名の大見出しは置かない。
- 決まった語: 題名「前のダイヤとの照合」、ボタン「同じ」「直して入力」「対象外にする」「残りに戻す」「列車を追加」、状態「残り」「一部」「入力済み（違いなし）」「入力済み（違いあり）」「対象外」「新しい列車」、409 の通知「ほかの人が入力しました」。ほかの文は natural-japanese と yomiyasu を通す。
- 「同じ」に確認の窓は出さない。複数のグループをまとめて入れるボタンは置かない。前の運用番号は欄に入れない。
- worktree の直下で `ln -s ../wt-client-release/node_modules node_modules` を 1 回だけ行う（`package-lock.json` が同じことは確認済み）。`npm install` はしない。
- Jest は `npx jest --testPathPatterns=<spec>` で関係する spec だけを流す。全体は流さない。prettier は触ったファイルにだけ流す。
- `git stash` は使わない。push しない。コミットは Conventional Commits＋絵文字のテキスト形式・日本語で、`git commit -S -F <.context のファイル>`（サンドボックスの外）。

## Review Focus

1. 「直して入力」から戻ると、その行が「残り」から消えている → 開いていた行の次の行の位置に出る（Task 3・5）
2. 続けて 2 回「同じ」を押し、1 回目の一覧の応答が 2 回目より後に届く → 古い応答を捨て、入力済みの行を「残り」に戻さない（Task 3）
3. 行を開いて時刻を待つ間に別の行を開く → 前の行の時刻を今の行に出さない（Task 3）
4. 時刻は全部同じで、種別か入庫・出庫だけが違う →「違いあり」の行で、何が違うかが分かる（Task 2・5）
5. 入力の直後の取り直しだけが失敗する → 入力は成功と伝え、古い一覧のままでは次を押せないようにして再読み込みを促す（Task 3・5）

## 計画で決めたこと

1. URL の `trip_direction` が無ければ上りにする。不正な値と、一覧に無い・平日か土休日でない `calendarId` は「見つかりません」を出す。
2. 状態と列車番号と時間帯は URL に書かず、store に持つ。編集画面から戻っても条件が残る。ダイヤか向きを変えたら、開いた行だけを閉じる。
3. 状態の欄は、`FilterChipsComponent` の複数選択にする。最初は「残り」と「一部」。全部外すと全部出る。操作帯の「解除」は最初の状態に戻す。
4. 行の時間帯は、グループの中で始発がいちばん早い列車で決める（api の `trips[0]`）。列車番号は、グループのどれか 1 本に部分一致すれば出す。
5. 「同じ」のあとに開くのは、今の絞り込みの一覧で次にある「残り」の行。無ければ何も開かない。

---

### Task 1: libs に口を足す

**Files:**
- Create: `src/app/libs/trip-block/usecase/dtos/revision-comparison.dto.ts`
- Modify: `src/app/libs/trip-block/infrastructure/queries/trip-block.query.ts`、`src/app/libs/trip-block/infrastructure/commands/trip-block.command.ts`、`src/app/libs/trip-block/usecase/trip-block.service.ts`、`src/app/libs/calendar/infrastructure/queries/calendar.query.ts`、`src/app/libs/calendar/usecase/calendar.service.ts`
- Test: それぞれの隣の `.spec.ts`

**Interfaces:**
- Produces:

```ts
export type RevisionGroupStatus =
    | 'remaining' | 'partial' | 'dismissed' | 'same' | 'changed';
export interface RevisionTripPair {
    previous: TripSummaryDto;
    current: TripSummaryDto | null;
    isSame: boolean | null;
    dismissed: boolean;
}
export interface RevisionGroupDto {
    tripBlockId: string;
    status: RevisionGroupStatus;
    trips: RevisionTripPair[];
}
export interface RevisionComparisonDto {
    calendarId: string;
    previousCalendar: { calendarId: string; startDate: string } | null;
    groups: RevisionGroupDto[];
    addedTrips: TripSummaryDto[];
}
// TripBlockService
findRevisionComparison(params: { calendarId: string; tripDirection: number }): Observable<RevisionComparisonDto>;
findOneByIdFresh(tripBlockId: string): Observable<TripBlockWithTripsDto | null>;
copyToRevision(tripBlockId: string, body: {
    calendarId: string;
    trips: { tripId: string; operationId: string | null }[];
}): Observable<void>;
// CalendarService
updateDismissedTrips(calendarId: string, body: { add: string[]; remove: string[] }): Observable<void>;
```

- [ ] **Step 1: 落ちる試験を書く**
  - `findRevisionComparison` は `GET /v3/trip-blocks/revision-comparison?calendarId=c1&tripDirection=0` を呼び、2 回呼べば HTTP も 2 回飛ぶ
  - `findOneByIdFresh` は `cache: 'reload'` で `GET /v3/trip-blocks/b1` を毎回呼び、本文が null なら null
  - `copyToRevision` は `POST /v3/trip-blocks/b1/copy-to-revision` に body をそのまま送り、成功したら `invalidate('timetable')` を 1 回呼ぶ。失敗したら呼ばない
  - `updateDismissedTrips` は `PATCH /v3/calendars/c1/dismissed-trips` に body をそのまま送り、`invalidate` を呼ばない（公開ページのデータは変わらない）
- [ ] **Step 2: 落ちるのを見る。** Run: `npx jest --testPathPatterns=libs/trip-block --testPathPatterns=libs/calendar` / Expected: FAIL
- [ ] **Step 3: 実装する。** `findOneByIdFresh` は `OperationQuery.findManyByCalendarIdFresh` にならう。確かめる時刻が最大 1 時間前のキャッシュだと、写る中身と違うものを見ることになるため、キャッシュを通さない
- [ ] **Step 4: 通るのを見て、コミットする。** `feat: :sparkles: 前のダイヤとの照合の API を呼ぶ口を足す`

### Task 2: 並べ方・絞り込み・時刻の違い

**Files:**
- Create: `src/app/pages/admin/admin-revision-comparison/utils/revision-rows.util.ts`、`src/app/pages/admin/admin-revision-comparison/utils/time-diff.util.ts`
- Test: 隣の `.spec.ts`

**Interfaces:**
- Consumes: Task 1 の DTO、`tripHour`（`admin-trips/utils/admin-trips-filter.util.ts`）、`TripDetailsDto`・`TimeDetailsDto`
- Produces:

```ts
export type RevisionRowStatus = RevisionGroupStatus | 'added';
export type RevisionRow =
    | { key: string; status: RevisionGroupStatus; group: RevisionGroupDto }
    | { key: string; status: 'added'; trip: TripSummaryDto };
export interface RevisionFilter {
    statuses: RevisionRowStatus[];
    tripNumber: string;
    fromHour: number | null;
    toHour: number | null;
}
export const DEFAULT_REVISION_FILTER: RevisionFilter; // statuses: ['remaining', 'partial']
export const REVISION_STATUS_LABELS: Readonly<Record<RevisionRowStatus, string>>;
export function buildRevisionRows(dto: RevisionComparisonDto): RevisionRow[];
export function filterRevisionRows(rows: RevisionRow[], filter: RevisionFilter): RevisionRow[];
export function countRevisionRows(rows: RevisionRow[]): {
    remaining: number; partial: number; entered: number; dismissed: number; added: number };
export type RevisionListItem =
    | { kind: 'heading'; key: string; hour: number }
    | { kind: 'row'; key: string; row: RevisionRow };
export function buildRevisionListItems(rows: RevisionRow[]): RevisionListItem[];
/** visible の中で key より後ろにある最初の「残り」。無ければ null */
export function nextRemainingKey(visible: RevisionRow[], key: string): string | null;
/** key が visible にあれば key。無ければ all の並びで後ろにあり、visible に残る最初の行。無ければ null */
export function anchorKey(all: RevisionRow[], visible: RevisionRow[], key: string): string | null;
/** 相手も対象外の印も無い前の列車 */
export function unresolvedTrips(group: RevisionGroupDto): TripSummaryDto[];

export interface TimeDiffRow {
    stationId: string;
    previous: TimeDetailsDto | null;
    current: TimeDetailsDto | null;
    differs: boolean;
}
export function buildTimeDiffRows(previous: TimeDetailsDto[], current: TimeDetailsDto[]): TimeDiffRow[];
/** 時刻の表に出ない違い。['種別', '入庫', '出庫'] のうち違うもの */
export function tripAttributeDiffs(previous: TripDetailsDto, current: TripDetailsDto): string[];
```

- [ ] **Step 1: 落ちる試験を書く**
  - `buildRevisionRows`: グループと新しい列車を、始発の早い順に混ぜて並べる。翌日の 0 時台は 23 時台の後、時刻なしは最後。グループの key は `tripBlockId`、新しい列車の key は `added-<tripId>`
  - `filterRevisionRows`: `statuses: []` は全部。番号は前後の空白を除き、大文字と小文字を区別しない。グループの 2 本目の番号だけに当たっても残る。`changed` の行は、番号を新しい側でも探す必要はない（相手は同じ番号）。時間帯は両端を含む
  - `countRevisionRows`: `entered` は `same` と `changed` の合計
  - `buildRevisionListItems`: 始発の時が変わる所に見出しを置く。時刻なしは前の見出しの下
  - `nextRemainingKey`: 間の `partial` は飛ばす。最後の行なら null
  - `anchorKey`: 行が残っていればその行、消えたら次に残る行、後ろに無ければ null
  - `unresolvedTrips`: 相手あり・対象外・どちらでもない の 3 本から、どちらでもない 1 本だけ
  - `buildTimeDiffRows`: 停車順に並べ直してから比べる。到着・出発の日数と時刻、`stopId`、`pickupType`、`dropoffType` のどれか 1 つでも違えば `differs: true`。`stopId` の `undefined` と null は同じ。前にだけある駅は `current: null`、新しい側にだけある駅は、新しい側で 1 つ前に停まる駅の直後に入る。同じ駅が 2 回出たら、出た順に対応させる
  - `tripAttributeDiffs`: 違うものの名前だけを、種別・入庫・出庫の順で返す
- [ ] **Step 2: 落ちるのを見る。** Run: `npx jest --testPathPatterns=admin-revision-comparison/utils` / Expected: FAIL
- [ ] **Step 3: 実装し、通るのを見る。** Expected: PASS
- [ ] **Step 4: コミットする。** `feat: :sparkles: 照合の一覧の並べ方と時刻の違いの計算を足す`

### Task 3: store と service

**Files:**
- Create: `src/app/pages/admin/admin-revision-comparison/stores/admin-revision-comparison.store.ts`、`src/app/pages/admin/admin-revision-comparison/services/admin-revision-comparison.service.ts`
- Test: 隣の `.spec.ts`

**Interfaces:**
- Consumes: Task 1・2、`CalendarService.findManyRegular()`、`OperationService.findManyByCalendarId({ calendarId, forceReload })`、`sortOperations`（`admin-regular-timetable-detail/utils/previous-calendar-diff.util.ts`）
- Produces:

```ts
// AdminRevisionComparisonStore の signal
calendars: RegularTimetableDto[];          // 平日・土休日だけ。始まりの日の新しい順
calendarId: string | null; tripDirection: number;
comparison: RevisionComparisonDto | null;
filter: RevisionFilter;
operations: OperationDetailsDto[];         // 新しいダイヤの運用。番号順
previousOperationNumbers: Record<string, string>; // 前の運用の id → 番号
openKey: string | null;
detail: { key: string; previous: TripBlockWithTripsDto | null;
          current: TripBlockWithTripsDto[] } | null;
detailError: boolean; saving: boolean; stale: boolean;
// computed
rows; visibleRows; counts; isLoading;
writeLocked;                               // saving か stale

// AdminRevisionComparisonService
type FetchResult = 'loaded' | 'notFound' | 'failed' | 'stale';
fetch(calendarId: string, tripDirection: number): Observable<FetchResult>;
open(key: string): Observable<FetchResult>;  // 全駅の時刻を取る
close(): void;
copyAsSame(row: RevisionRow, operationIds: ReadonlyMap<string, string | null>): Observable<void>;
dismiss(row: RevisionRow): Observable<void>;
restore(row: RevisionRow): Observable<void>;
```

- [ ] **Step 1: store の落ちる試験を書く。** 同じダイヤと向きで `setCondition` を呼んでも `openKey` と `filter` は残る。ダイヤか向きが変わると `openKey`・`detail`・`comparison` が消え、`filter` は残る
- [ ] **Step 2: service の落ちる試験を書く**
  - `fetch`: 一覧に無い id・`dayPattern: 'other'` は `notFound` で、照合を呼ばない。前のダイヤがあれば前の運用も取る。運用の取得だけが失敗したら、照合は `loaded` で、`operations` は空。古い応答は `stale` で store を変えない
  - `open`: 前のグループと、相手の列車のグループ（重なりを除く）を `findOneByIdFresh` で取る。`added` の行は新しいグループだけを取る。待つ間に別の行を開いたら、前の応答を捨てる。前のグループが null なら `detailError`
  - `copyAsSame`: `unresolvedTrips` の列車だけを送り、選んでいない運用は `operationId: null`。成功したら、応答の直後に `nextRemainingKey` の行を `openKey` にし、そのあと照合を取り直す。`detail` の key が行と違う（時刻が出ていない）ときは送らない
  - `dismiss`: `add` に `unresolvedTrips` の id。`restore`: `remove` に `dismissed` の列車の id。どちらも成功したら取り直す。`dismiss` は次の「残り」を開き、`restore` は行を開いたままにする
  - 書き込みのあとの取り直しが 2 つ重なり、先の応答が後に届いても、後の一覧が残る
  - 書き込みは成功し、取り直しだけが失敗 → 成功として返し、`stale: true`。次に `fetch` が成功すると `false`
  - `writeLocked` の間の書き込みは、API を呼ばずにエラー
  - 409 はエラーをそのまま流し、照合を取り直す
- [ ] **Step 3: 落ちるのを見てから実装し、通るのを見る。** Run: `npx jest --testPathPatterns=admin-revision-comparison/stores --testPathPatterns=admin-revision-comparison/services`
- [ ] **Step 4: コミットする。** `feat: :sparkles: 照合ページの store と service を足す`

### Task 4: ページと一覧

**Files:**
- Create: `src/app/pages/admin/admin-revision-comparison/admin-revision-comparison.component.{ts,html}`、`admin-revision-comparison.route.ts`
- Modify: `src/app/pages/admin/admin.route.ts`、`src/app/pages/admin/admin-regular-timetable-detail/admin-regular-timetable-detail.component.html`、`src/app/layout/page-help/page-help.ts`
- Test: `admin-revision-comparison.component.spec.ts`、`admin.route.spec.ts`、`admin-regular-timetable-detail.component.spec.ts`、`page-help.spec.ts`

**Interfaces:**
- Consumes: Task 2・3
- Produces: `ADMIN_REVISION_COMPARISON_ROUTES`、`data-testid`: `comparison-row`（`data-key` 付き）・`comparison-toggle`・`comparison-counts`・`comparison-link`

- [ ] **Step 1: 落ちる試験を書く**
  - route: editor は `/admin/regular-timetable/<uuid>/comparison` を開け、詳細のページには取られない。権限が無ければ開けない
  - 詳細のページ: 前のダイヤがあれば `comparison-link` が `/admin/regular-timetable/<id>/comparison` を指し、無ければ出ない
  - ヘルプ: `/comparison` では詳細のページと違う説明が出る。`toHelpPage` は `/admin/regular-timetable/:calendarId/comparison` を返し、id を GA に送らない
  - ページ: 最初は「残り」と「一部」の行だけが出る。`comparison-counts` は「残り 2 ・ 一部 1 ・ 入力済み 3 ・ 対象外 1」の形。前のダイヤが無ければ、その旨だけを出して一覧と件数は出さない
  - 向きを変えると `trip_direction` が変わる。ダイヤを変えると `:calendarId` が変わり、向きは残る。`trip_direction=9` と uuid でない id は「見つかりません」
  - 取得に失敗すると「再読み込み」が出る。絞り込みで 0 件のときと、全部入力済みのときの文は分ける
- [ ] **Step 2: 落ちるのを見る。** Run: `npx jest --testPathPatterns=admin-revision-comparison.component --testPathPatterns=admin.route --testPathPatterns=admin-regular-timetable-detail.component --testPathPatterns=page-help` / Expected: FAIL
- [ ] **Step 3: 実装する。** 一覧の行の形・時間の見出し・種別のチップ・始発と終着は `admin-trips` の HTML にそろえる。グループの列車が 2 本以上なら、1 行の中に列車を縦に並べる。右端に状態の札と `mat-icon-button` の矢羽根（`aria-expanded`・`aria-controls`）を置く。`admin.route.ts` では `regular-timetable/:calendarId` より前に書く。`findPageHelp`・`toHelpPage` でも詳細のページより前に判定する。サーバーでは取得しない（`isPlatformServer`）
- [ ] **Step 4: 通るのを見る。** Step 2 に `design-*.spec` と `button-voice.spec` を足して流す。Run: `npx jest --testPathPatterns='src/app/design-' --testPathPatterns=button-voice` / Expected: PASS
- [ ] **Step 5: コミットする。** `feat: :sparkles: 前のダイヤとの照合のページを足す`

### Task 5: 行を開いて入力する

**Files:**
- Create: `src/app/pages/admin/admin-revision-comparison/components/admin-revision-comparison-detail/admin-revision-comparison-detail.component.{ts,html}`
- Modify: `admin-revision-comparison.component.{ts,html}`
- Test: 隣の `.spec.ts`

**Interfaces:**
- Consumes: Task 2・3、`copyTripCommands`・`addTripCommands`（`admin-trips/utils/admin-trips-navigation.util.ts`）、`editTripCommands`（`shared/trip-edit/trip-edit-commands.ts`）
- Produces: `AdminRevisionComparisonDetailComponent`。input は `row`・`detail`・`operations`・`previousOperationNumbers`・`disabled`。output は `same: ReadonlyMap<string, string | null>`・`dismiss: void`・`restore: void`

行の状態ごとの中身は次のとおり。

| 状態 | 出すもの |
|---|---|
| 残り | 全駅の時刻、列車ごとの運用番号の欄と前の番号、「同じ」「直して入力」「対象外にする」 |
| 一部 | 残りの列車について同じもの。ただし「直して入力」の代わりに「列車を追加」。入力済みの列車には編集へのリンク |
| 入力済み（違いなし） | 全駅の時刻、編集へのリンク |
| 入力済み（違いあり） | 前と新しい時刻を駅ごとに並べ、違う駅に印。`tripAttributeDiffs` の違い。編集へのリンク |
| 対象外 | 全駅の時刻、「残りに戻す」 |
| 新しい列車 | 全駅の時刻、編集へのリンク |

- [ ] **Step 1: detail の落ちる試験を書く**
  - 上の表の状態ごとに、あるボタンと無いボタン。「一部」に対象外の列車もあれば「残りに戻す」も出る
  - 時刻が届くまで「同じ」は無い。取れなかったら「再読み込み」だけが出る
  - 運用の欄は空で始まり、前の番号は欄の外に「前のダイヤでは 11K」と出る。前に運用が無ければ出ない
  - 選んだ運用が `same` の Map に入り、選んでいない列車は null。行が変わると選択は消える
  - 時刻が全部同じで種別だけ違う行に「種別」が出る
  - 違う駅の印は、色のほかに読み上げ用の字も持つ
- [ ] **Step 2: ページの落ちる試験を書く**
  - 閉じた行に「同じ」は無い
  - 「同じ」を押すと確認の窓なしで送り、次の「残り」が開き、その行の `comparison-toggle` にフォーカスが移る。保存中は二重に押せない
  - 409 なら「ほかの人が入力しました」と通知し、一覧を取り直す。403・422 は `adminErrorMessage` の文を出し、行は開いたまま
  - 書き込みは成功して取り直しが失敗したら「一覧の更新に失敗しました。再読み込みしてください」と通知し、ボタンを押せなくする
  - 「直して入力」は `/admin/timetable/copy;calendar_id=<新>;trip_block_id=<前>` へ、「列車を追加」は `/admin/timetable/add;calendar_id=<新>;trip_direction=<行の向き>` へ移る
  - store に `openKey` が残った状態でページを作ると、取得のあと `anchorKey` の行へ `scrollIntoView` する。元の行が残っていれば開き直し、無ければ次の行は開かずに位置だけ合わせる。初めて開いたときはスクロールしない
- [ ] **Step 3: 落ちるのを見てから実装し、通るのを見る。** Run: `npx jest --testPathPatterns=admin-revision-comparison`。時刻は狭い幅でも折り返せるよう、駅名と時刻の組を `tw-flex-wrap` で並べる。スクロールとフォーカスは `afterNextRender` の中で行う
- [ ] **Step 4: Task 4 の Step 4 の `design-*` と `button-voice` をもう一度流す。** Expected: PASS
- [ ] **Step 5: コミットする。** `feat: :sparkles: 前のダイヤの列車を確かめて新しいダイヤに入れられるようにする`

### Task 6: 実物での確認と文章

**Files:**
- Modify: `src/app/layout/page-help/page-help.ts`（文の仕上げ）
- Create: `docs/adr/0034-revision-comparison-page.md`

- [ ] **Step 1: 手元で動かす。** 開発用 DB と `wt-api-revcmp` の api を使う。`ng serve` はサンドボックスの外、proxy は `localhost:3011`、開くのは `http://localhost:4200`、ログインは `dev-editor`・`dev-manager`（`Dev-password1!`）。試験用の改正 2027-03-13 を作る
- [ ] **Step 2: ひと通り使う。** 「同じ」「直して入力」「対象外にする」「残りに戻す」「列車を追加」を 1 回ずつ。運休日つきの列車のグループと、別々のグループに同じ番号がある列車も通す。書いたあと、公開の全線時刻表に入れた列車が出ることを見る
- [ ] **Step 3: 2 つの窓で同じ列車の「同じ」を続けて押す。** 1 本しか入らず、2 つ目の窓に「ほかの人が入力しました」が出ることを見る
- [ ] **Step 4: 2026-03-14 改正の平日ダイヤを開く。** 状態ごとの数が api の計画の Task 7 で控えた数と合うことを見る。「同じ」を押してから次の行の時刻が出るまでの時間を測って控える
- [ ] **Step 5: 360px と 1440px で、開いた行を撮る。** 列車 1 本・3 本以上のグループ・「違いあり」の 3 つ。はみ出しは `scrollWidth` と `clientWidth` で測る。撮った画像をユーザーに見せる
- [ ] **Step 6: 試験用の改正と列車を消す**
- [ ] **Step 7: ADR-0034 とヘルプの文を書き、natural-japanese と yomiyasu を通す。** ADR に書くのは、丸ごと写さず 1 グループずつにした理由、時刻を出すまで「同じ」を押せない理由、運用番号を空で始める理由、条件を URL でなく store に持つ理由
- [ ] **Step 8: 全部を確かめる。** Run: 変えたファイルの ESLint と prettier、関係する spec を `TZ=UTC` でもう一度、`npm run build:prod` / Expected: どれも失敗なし
- [ ] **Step 9: コミットする。** `docs: :memo: 前のダイヤとの照合ページの決定を ADR に残す`

## 出す順

api が本番に出てから client を出す。push・マージ・版上げはユーザーの指示を待つ。2027 年 2 月中に本番で使えるようにする。改正を本番で作る前に M24（バックアップから戻す練習）を済ませる。
