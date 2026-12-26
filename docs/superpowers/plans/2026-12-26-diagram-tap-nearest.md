# ダイヤグラムの使い勝手を上げる 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ダイヤグラムで列車を見つける・選ぶ・追う・人に渡すを楽にする（8 項目）。

**Architecture:** 計算は `pages/train-diagram/utils/` の純粋な関数に置き、部品（chart・controller・info-panel）は入出力だけを足し、ページ（`train-diagram.component.ts`）がつなぐ。図を動かすのは既存の `jumpRequest`（`DiagramJumpRequest`）を広げて使う。

**Tech Stack:** Angular 22（standalone・OnPush・signal）、NgRx SignalStore、Jest 30、Tailwind（`tw-` 接頭辞）。

**Spec:** `docs/superpowers/specs/2026-12-26-diagram-tap-nearest-design.md`

## Global Constraints

- 押した点から選ぶ半径は 20px（`TAP_RADIUS_PX = 20`）。
- マウスでつかんで動かしたとみなす閾値は 4px（`DRAG_THRESHOLD_PX = 4`）。
- ダイヤグラムの臨時は `stroke-dasharray="6 4"`、回送は `"2 2"`。運用行路図の回送は `"2 2"`。
- URL の選んだ列車は matrix param `trip_id`。書くときは `Location.replaceState`（既存の `#replaceUrl`）で、履歴を積まない。
- 縮尺の保存は `withSettingsStorage` の `fields: ['pxPerMinute', 'axisPxPerMinute']` だけ。
- 開いたときの位置の優先: `trip_id` → `time` → 今の時刻。縮尺を戻してから位置を決める。
- 線は列車 1 本ごと（`TripDiagramLine.tripId`）。探す・前後・`trip_id` は列車 1 本の単位。
- 画面の文言は `docs/style-profile.md` の文体。決まった文言: 入力欄のラベル「列車番号・運用番号」、見つからないとき「見つかりません」、ボタン「前の列車」「次の列車」。
- テストは `npx jest --testPathPatterns=<file>` で絞って流す（全体は流さない）。端末の時刻帯と `TZ=UTC` の両方。帯とカードにボタンを足すので、最後に `npx jest --testPathPatterns='design-|button-voice'` も流す。
- jest・tsc・eslint はサンドボックスの外で流す。
- コミットは GPG 署名つき（`git -C <worktree> commit -S -F <msgfile>`）。形は `feat: :sparkles: …`（日本語）。末尾に `Co-Authored-By: <実際に書いたモデル> <noreply@anthropic.com>`。

## Review Focus

1. 図を横・縦にスクロールした状態で押す（押した点の座標を、スクロール量を含めた SVG の座標に直せているか）→ 押した近くの線が選ばれる。Task 2 の試験で、`scrollLeft`/`scrollTop` が 0 でない状態を 1 つ入れる。
2. 何かを選んでいる間に、薄くなった隣の線の近くを押す → 強調中の線が半径の中にあればそちらが選ばれ、`tripActivated` になる。Task 1 の試験に入れる。
3. タッチでスクロール・2 本指で拡大した直後の click → 選択が起きない（ブラウザはスクロール後に click を出さないが、マウスのつかみと混ぜたときに壊さない）。Task 3 の試験で「4px 以上動かしたあとの click は捨てる・4px 未満なら選ぶ」の両方を入れる。
4. `trip_id` が今の絞り込み（路線・上り下り）で描いていない列車を指す → 黙って URL から消し、エラーにしない。Task 6 の試験に入れる。
5. 運用番号で探したとき、その運用の列車が今の絞り込みで 1 本も描かれていない → 「見つかりません」。Task 4 の試験に入れる。

---

### Task 1: 臨時・回送の線の種類と、最も近い線を選ぶ関数

**Files:**
- Modify: `src/app/pages/train-diagram/components/train-diagram-chart/train-diagram-chart.component.html`（`data-trip-line` の `stroke-dasharray`）
- Modify: `src/app/pages/train-diagram/components/train-diagram-legend/train-diagram-legend.component.html`
- Modify: `src/app/pages/operation/operation-route-diagram/components/operation-route-diagram-drawing/operation-route-diagram-drawing.component.html`（`nonRevenue` の `'5 3'`）と同じ所のコメント
- Create: `src/app/pages/train-diagram/utils/pick-nearest-trip-line.util.ts`
- Test: 上 3 部品の既存 spec の期待値を入れ替える（chart spec「臨時の線は 2 2、回送は 6 4」、legend spec、行路図 spec の `'5 3'`）、`utils/pick-nearest-trip-line.util.spec.ts` を新しく作る

**Interfaces:**
- Produces:
  - `export const TAP_RADIUS_PX = 20;`
  - `export function pickNearestTripLine(lines: readonly TripDiagramLine[], point: { x: number; y: number }, pxPerMinute: number, preferredTripIds: ReadonlySet<string>): string | null` — 点から各 segment の各線分（隣り合う 2 点、x は `minute * pxPerMinute`）までの距離の最小を線ごとに出し、`TAP_RADIUS_PX` 以内の線のうち、`preferredTripIds` に入る線があればその中で最も近いもの、無ければ全体で最も近いものの `tripId`。無ければ null。segment が 1 点だけなら点との距離。

- [ ] **Step 1: 既存 spec の破線の期待を入れ替え、落ちるのを見る**
  - chart spec の試験名を「臨時の線は 6 4、回送は 2 2 の破線で…」に直し、`dash('special')` を `'6 4'`、`dash('deadhead')` を `'2 2'` に。
  - legend spec: 回送の見本が `line[stroke-dasharray="2 2"]`、臨時の見本が `"6 4"`。
  - 行路図 spec 247 行: `toBe('2 2')`。
  - Run: 3 つの spec。Expected: 入れ替えた所が FAIL。
- [ ] **Step 2: 値を入れ替えて通す**（chart の三項は `isDeadhead ? '2 2' : isSpecial ? '6 4' : null`。行路図のコメント「回送=灰の点線」はそのまま）。Expected: PASS。
- [ ] **Step 3: `pickNearestTripLine` の試験を書く**（`pick-nearest-trip-line.util.spec.ts`）
  - 線から 5px の点 → その線の id
  - 線から 25px の点 → null
  - 2 本の線から 6px と 10px → 6px の方
  - 強調中の線が 15px・強調外が 5px で `preferredTripIds` に強調中 → 強調中の方（Review Focus 2）
  - 強調中の線が 25px・強調外が 5px → 強調外の方（半径の外の強調は効かない）
  - 2 つの segment に分かれた線の、2 つ目の segment の近く → その線
  - 線分の端より外側の点（線分の延長上）→ 端点との距離で測る
  - Run → FAIL（関数が無い）。
- [ ] **Step 4: 実装して通す。** Expected: PASS。
- [ ] **Step 5: コミット** `feat: :sparkles: ダイヤグラムの臨時を破線・回送を点線にし、最も近い線を選ぶ関数を足す`

### Task 2: 図を押したら最も近い線を選ぶ

**Files:**
- Modify: `components/train-diagram-chart/train-diagram-chart.component.ts`・`.html`
- Test: `components/train-diagram-chart/train-diagram-chart.component.spec.ts`

**Interfaces:**
- Consumes: `pickNearestTripLine`, `TAP_RADIUS_PX`（Task 1）
- Produces: `onChartClick(event: MouseEvent): void`（図の本体の SVG 1 つにだけ付ける）。既存の `onLineClick(tripId)` と `onBackgroundClick()` は中から呼ぶ内部の処理として残す。出力（`tripSelected`・`tripActivated`）は変えない。

- [ ] **Step 1: 試験を書く**
  - 線の上でなく、線から 6px 離れた点で SVG を click（`clientX/clientY` を SVG の `getBoundingClientRect()` に合わせて作る）→ `tripSelected` がその id
  - 何も無い所 → 何かを選んでいれば `tripSelected` が null、選んでいなければ何も出ない
  - 選んでいる線の 6px 横 → `tripActivated`
  - 図を横に 300px・縦に 100px スクロールした状態で同じ試験 → 正しく選ぶ（Review Focus 1）
  - 回送（破線）の切れ目に当たる座標 → その線
  - Run → FAIL。
- [ ] **Step 2: 実装する。** 線ごとの `(click)` と背景の `rect` の `(click)` を外し、本体の `<svg>` に `(click)="onChartClick($event)"`。座標は `event.clientX - svg.getBoundingClientRect().left`（スクロールは rect に含まれる）。候補は `visibleLines()`、強調は `highlightedTripIds()`。`cursor: pointer` は SVG 全体には付けない（線の `style` は残してよい）。
- [ ] **Step 3: 通す。** chart spec 全体。Expected: PASS（既存の「線を押すと選ぶ」試験は click の座標で書き直してよいが、期待は変えない）。
- [ ] **Step 4: コミット** `feat: :sparkles: ダイヤグラムを押したら近くの線を選ぶ`

### Task 3: PC でマウスでつかんで動かす

**Files:**
- Modify: `components/train-diagram-chart/train-diagram-chart.component.ts`・`.html`
- Test: chart spec

**Interfaces:**
- Consumes: Task 2 の `onChartClick`
- Produces: `export const DRAG_THRESHOLD_PX = 4;`。スクロールの箱（`#scrollHost`）に `pointerdown`/`pointermove`/`pointerup` を付け、`pointerType === 'mouse'` かつ左ボタンのときだけ `scrollLeft`/`scrollTop` を動かす。

- [ ] **Step 1: 試験を書く**（Review Focus 3）
  - マウスで pointerdown → 50px 左へ pointermove → `scrollLeft` が 50 増える
  - 10px 動かして pointerup → 続く click で `tripSelected` が出ない
  - 3px だけ動かして pointerup → 続く click で選ぶ
  - `pointerType: 'touch'` では `scrollLeft` を動かさない
  - つかんでいる間、箱に `cursor: grabbing`（クラスか style）
  - Run → FAIL。
- [ ] **Step 2: 実装する。** `setPointerCapture` を使う。動かしたら次の click を 1 回だけ捨てる旗をクロージャでなくクラスの `#` フィールドに持つ。
- [ ] **Step 3: 通す。** Expected: PASS。
- [ ] **Step 4: コミット** `feat: :sparkles: PC でダイヤグラムをつかんで動かせるようにする`

### Task 4: 列車番号・運用番号で探す

**Files:**
- Create: `utils/find-trip-by-query.util.ts`
- Create: `utils/build-trip-operation-index.util.ts`
- Modify: `components/train-diagram-chart/train-diagram-chart.component.ts`（`DiagramJumpRequest`）
- Modify: `components/train-diagram-controller/train-diagram-controller.component.ts`・`.html`
- Modify: `train-diagram.component.ts`・`.html`
- Test: 2 つの util の spec を新しく作る、controller・chart・page の spec

**Interfaces:**
- Produces:
  - `export type TripOperationRef = { operationId: string; operationNumber: string };`
  - `export function buildTripOperationIndex(...): ReadonlyMap<string, TripOperationRef>` — 引数は `buildSelectedTripInfo` が `pickTripOperationList` に渡しているものと同じ（全列車と `allowedOperationIds`）。列車ごとに `pickTripOperationList` で運用を引き、運用の無い列車は入れない。
  - `export type TripSearchCandidate = { tripId: string; tripNumber: string; operationNumber?: string; minMinute: number };`
  - `export function findTripByQuery(query: string, candidates: readonly TripSearchCandidate[], leftMinute: number): string | null` — `query` を `normalize('NFKC').trim().toUpperCase()`。空なら null。列車番号の完全一致（同じく正規化）を先に、無ければ運用番号の完全一致。当たりが何本もあれば、`minMinute >= leftMinute` の中で最も小さいもの、無ければ `minMinute` が最も大きいもの。
  - `DiagramJumpRequest` を `{ minute: number; align: 'start' | 'quarter' | 'center'; seq: number; y?: number }` に広げる。`y` があれば、その y が箱の縦の真ん中に来るよう `scrollTop` も動かす。
  - controller: `readonly tripSearch = output<string>()`、`readonly searchNotFound = input(false)`。欄は `mat-form-field`、ラベル「列車番号・運用番号」、Enter と検索のアイコンボタン（`aria-label="探す"`）で `tripSearch` を出す。`searchNotFound` が true なら `mat-error` か `mat-hint` で「見つかりません」。
  - page: `onTripSearch(query: string): void` — 候補は今描いている線（`diagramLines()`）と `buildTripOperationIndex` から作り、`leftMinute` は `#leftMinute ?? 0`。当たれば `onTripSelected(id)` と同じ選択をし、`#requestJump` を広げて `{ minute: line.minMinute, align: 'center', y: <線の最初の点の y> }`。外れれば `searchNotFound` を true（次に打ち直すか当たれば false）。

- [ ] **Step 1: `findTripByQuery` の試験を書く**
  - `'1530'` が列車番号 `1530` に当たる
  - `'54k'`・`'５４Ｋ'` が運用番号 `54K` に当たる
  - 列車番号 `B554K` と運用番号 `B554K` の両方があれば列車番号の方
  - 同じ列車番号が 300 分と 600 分、`leftMinute` 400 → 600 分の方。`leftMinute` 700 → 600 分の方（後に無いので最も遅い）
  - 空文字・空白だけ → null。どれにも当たらない → null
  - Run → FAIL。
- [ ] **Step 2: 実装して通す。**
- [ ] **Step 3: `buildTripOperationIndex` の試験を書く**（運用のある列車・無い列車・`allowedOperationIds` で臨時の運用の行を先に読む）→ FAIL → 実装 → PASS。
- [ ] **Step 4: chart の試験**: `jumpRequest` に `y` を渡すと `scrollTop` が `y - clientHeight / 2`（0 未満は 0）になる → FAIL → 実装 → PASS。
- [ ] **Step 5: controller の試験**: 欄に打って Enter で `tripSearch` が打った文字列・`searchNotFound` が true で「見つかりません」が出る → FAIL → 実装 → PASS。
- [ ] **Step 6: page の試験**: 当たる列車番号で `selectedTripId` がその id になり `jumpRequest` が `align: 'center'` と `y` を持つ・運用の列車が今の絞り込みで描かれていないとき `searchNotFound` が true（Review Focus 5）→ FAIL → 実装 → PASS。
- [ ] **Step 7: コミット** `feat: :sparkles: ダイヤグラムで列車番号・運用番号から列車を探す`

### Task 5: 情報のカードから同じ運用の前後の列車へ移る

**Files:**
- Create: `utils/neighbor-trip-in-operation.util.ts`
- Modify: `components/train-diagram-info-panel/train-diagram-info-panel.component.ts`・`.html`
- Modify: `train-diagram.component.ts`・`.html`
- Test: util の spec を新しく作る、info-panel と page の spec

**Interfaces:**
- Consumes: `buildTripOperationIndex`・`TripOperationRef`（Task 4）、`#requestJump` の `align: 'center'`・`y`（Task 4）
- Produces:
  - `export function neighborTripInOperation(tripId: string, step: -1 | 1, index: ReadonlyMap<string, TripOperationRef>, lines: readonly TripDiagramLine[]): string | null` — `tripId` と同じ `operationId` を持ち、`lines` に描かれている列車を `minMinute` の昇順に並べ、1 つ前（-1）・1 つ後（1）。端・運用なし・`tripId` が `lines` に無いときは null。
  - info-panel: `readonly prevTripAvailable = input<boolean | null>(null)`、`readonly nextTripAvailable = input<boolean | null>(null)`、`readonly stepTrip = output<-1 | 1>()`。両方 null なら 2 つのボタンを出さない。false はそのボタンを `disabled`。ボタンの文言は「前の列車」「次の列車」。既存のボタン（投稿など）と同じ部品・見た目にそろえる。
  - page: `onStepTrip(step: -1 | 1): void` — 選んだ列車から `neighborTripInOperation` で次を求め、選択し、Task 4 と同じように動かす。

- [ ] **Step 1: util の試験**: 出発順・最初の列車の前は null・最後の後は null・運用なしは null・絞り込みで描いていない列車は飛ばす → FAIL → 実装 → PASS。
- [ ] **Step 2: info-panel の試験**: null なら 2 つとも無い・false のボタンは disabled・押すと `stepTrip` に -1/1 → FAIL → 実装 → PASS。
- [ ] **Step 3: page の試験**: 「次の列車」で `selectedTripId` が次の列車になり、`jumpRequest` が出る → FAIL → 実装 → PASS。
- [ ] **Step 4: コミット** `feat: :sparkles: ダイヤグラムの情報のカードから同じ運用の前後の列車へ移る`

### Task 6: 選んだ列車を URL の trip_id に残す

**Files:**
- Modify: `utils/train-diagram-url.util.ts`（読む値に `trip_id` を足す。`parseUuid`、空は無しと同じ）
- Modify: `train-diagram.component.ts`
- Test: url util の spec、page の spec

**Interfaces:**
- Consumes: Task 4 の動かし方
- Produces: url util の結果に `tripIdParam`（`readUrlParam` の戻りと同じ形）。読めない形は `invalid` だが、ページは見つからない表示にしない（ほかの param と扱いを分ける）。

- [ ] **Step 1: url util の試験**: `trip_id` が UUID なら ok・空は missing・UUID でなければ invalid で、`invalid` でもページ全体の「見つからない」の判定に入らない → FAIL → 実装 → PASS。
- [ ] **Step 2: page の試験**
  - 列車を選ぶと URL（`Location.replaceState` に渡した文字列）に `trip_id=<id>`、外すと消える。`router.navigate` は呼ばない
  - `trip_id` 付きで開くと、取得のあとにその列車が選ばれ、`jumpRequest` が `align: 'center'` で出る（`time` があっても `trip_id` が勝つ）
  - 図に無い id・今の絞り込みで描いていない id・UUID でない値 → 選ばず、URL から `trip_id` を消し、見つからない表示にしない（Review Focus 4）
  - ダイヤ・日付を替えたら `trip_id` を落とす（別のダイヤの列車なので）
  - Run → FAIL → 実装 → PASS。
- [ ] **Step 3: コミット** `feat: :sparkles: ダイヤグラムで選んだ列車を URL に残す`

### Task 7: 縮尺を覚えておく

**Files:**
- Modify: `stores/train-diagram.store.ts`（`withSettingsStorage<StoreProps>({ key: 'TrainDiagramStore', fields: ['pxPerMinute', 'axisPxPerMinute'] })`）
- Modify: `train-diagram.route.ts`（route の resolve が `pageResolver(TrainDiagramStore)` で `settingsReady` を待つようにする。今の形を見て、ほかの保存を持つページにそろえる）
- Test: store の spec、route か page の spec

- [ ] **Step 1: 試験**: 縮尺を変えると保存される・保存した値でストアを作ると戻る・ほかの項目（選んだ列車など）は戻らない・route が `settingsReady` を待つ → FAIL → 実装 → PASS。
- [ ] **Step 2: 開いたときの順を確かめる試験**: 保存した縮尺で開いたとき、`time` の左端の分の位置へ動く（縮尺が戻ったあとの px で `scrollLeft` が決まる）→ FAIL なら直す → PASS。
- [ ] **Step 3: コミット** `feat: :sparkles: ダイヤグラムの縮尺を覚えておく`

### Task 8: 駅名から駅別時刻表へ

**Files:**
- Modify: `components/train-diagram-chart/train-diagram-chart.component.ts`・`.html`（駅名の列）
- Modify: `train-diagram.component.ts`・`.html`
- Test: chart と page の spec

**Interfaces:**
- Produces: chart に `readonly stationTimetableLink = input<{ calendarId: string; specialId: string | null; tripDirection: 0 | 1 } | null>(null)`。null でなく行に `stationId` があれば、駅名を `<a [routerLink]="['/timetable', 'station', { calendar_id, special_id?(あれば), station_id, trip_direction }]">` にする。見た目は今の駅名の字のまま（色・大きさを変えない。下線は付けない）。page は `calendarId` に `infoCalendarId()`、`specialId` に `specialId()`、`tripDirection` に上り下りの絞り込みが下りだけなら 1、それ以外は 0 を渡す。`infoCalendarId()` が無いときは null。

- [ ] **Step 1: chart の試験**: link を渡すと駅名が `a` になり href に `station_id=<行の id>`・`trip_direction`・臨時なら `special_id`。null なら `a` でない → FAIL → 実装 → PASS。
- [ ] **Step 2: page の試験**: 絞り込みが上りだけ・下りだけ・両方で `tripDirection` が 0・1・0 → FAIL → 実装 → PASS。
- [ ] **Step 3: 全体の確認**
  - `npx jest --testPathPatterns='src/app/pages/(train-diagram|operation/operation-route-diagram)/'` を端末の時刻帯と `TZ=UTC` で
  - `npx jest --testPathPatterns='design-|button-voice'`
  - `npx tsc -p tsconfig.app.json --noEmit` と `npx tsc -p tsconfig.spec.json --noEmit`、触ったファイルの eslint と prettier
  - Expected: すべて通る
- [ ] **Step 4: コミット** `feat: :sparkles: ダイヤグラムの駅名から駅別時刻表へ移る`
