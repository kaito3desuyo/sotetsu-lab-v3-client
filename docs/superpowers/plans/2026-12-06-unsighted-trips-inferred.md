# 目撃していない列車に「?」を付ける 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 編成別時刻表と運用別時刻表で、直接の目撃に裏付けられない列車すべてに「?」を付け、2 つのページの答えをそろえる。

**Architecture:** 編成別時刻表は、行の並び（path）を組み終えたあとに先頭から 1 回たどって、新しい印 `inferred`（「?」）を決める。過ぎた扱いの印 `estimated` とは分ける。出庫のあとへ続けるかの判定は、運用の列車の並びでなく、運番変更をたどった車両の行程で数える。運用別時刻表は、目撃より前へのさかのぼりを最初の区切りにも広げ、運番変更の出入りで編成を切る。

**Tech Stack:** Angular 22・TypeScript・Jest 30

**Spec:** `docs/superpowers/specs/2026-12-06-unsighted-trips-inferred-design.md`（必ず全文を読む）。前提として `docs/superpowers/specs/2026-12-05-infer-across-mid-depot-design.md` も読む。

## Global Constraints

- 「?」を付けない列車は、この編成の直接の目撃（`!sightedAsOperation && !carriedFromSightingId`）がある列車と、そこから先へ同じ運用の列車が続く間だけ。運番変更（transfer）・差し替え（swap）・不明（unknown）の行と、途中入出庫の区切り（`isMidDepotBoundary(前の列車, 次の列車)`）で「?」ありに戻る
- `estimated` は「過ぎた扱い（薄く出す・走行中にしない）」の印として残す。`formation-progress.util.ts` と `timetable-formation.component.ts` の `!row.estimated` は変えない
- 使い方の欄の文言は変えない。api は変えない
- コミットは Conventional Commits＋絵文字（`fix: :bug: …`・`test:` は使わずテストは実装と同じコミット）。メッセージは `.context/commit-msg.txt` に書いて `git commit -F`。GPG 署名付きで、サンドボックスの外で行う（`--no-gpg-sign` 禁止）。末尾に次の 2 行を付ける:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` / `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`
- jest は関係する spec だけ。`npx jest --no-cache --testPathPatterns=<path>` を既定のタイムゾーンと `TZ=UTC` の両方で流す。全体（`npm test`）は流さない（端末が固まる）
- 既存のテストの期待値は、spec が変えると決めた振る舞いのときだけ書き換える。書き換えたテストの名前と理由を報告に並べる
- `git stash`・`/tmp`・`pkill` は使わない。一時ファイルは `.context/`

## Review Focus

- 前日からの引き継ぎ（`sightedAsOperation`）で決めた列車が、そのあと同じ運用で直接目撃されたら、その列車から「?」が消えること
- 差し替え（`swap`・`toOperationNumber: null` の「X から差し替え」）の直後の列車は、目撃の列車なので「?」なし、差し替えより前は「?」になること
- 明日（見込み）は目撃が無いので全部「?」になること（`firstOperationId` だけの入力）
- 運用別時刻表で、運番変更で入ってきた列車そのものに直接の目撃があるとき、それより前の列車は空のまま
- 運用別時刻表で、写し（`carriedRunStartSeconds` 付き）が運番変更で入ってきた列車に当たるとき、今までどおり写しの編成が「?」付きで出ること

---

### Task 1: 編成別時刻表に `inferred` を足す

**Files:**
- Modify: `src/app/pages/timetable/timetable-formation/utils/formation-day.util.ts`
- Modify: `src/app/pages/timetable/timetable-formation/components/timetable-formation-trip-list/timetable-formation-trip-list.component.html`（札の `[inferred]`）
- Modify: tsc が指摘する `FormationDayRow` の trip 行を作っている所（spec の部品を含む）
- Test: `src/app/pages/timetable/timetable-formation/utils/formation-day.util.spec.ts`、`.../timetable-formation-trip-list/timetable-formation-trip-list.component.spec.ts`

**Interfaces:**
- Produces: `FormationDayRow` の trip 行に `inferred: boolean`（「?」を付けるか）。札は `[inferred]="row.inferred"`

- [ ] **Step 1: 失敗するテストを書く**（`formation-day.util.spec.ts` に `describe('「?」の印（inferred）', …)` を足す。`inferredOf = (rows) => rows.flatMap(r => r.kind === 'trip' ? [\`${r.trip.tripOperationListId}${r.inferred ? '?' : ''}\`] : [])` を使う）
  - 目撃より前は「?」: op70 に x1 06:00-07:00・x2 07:10-08:00・x3 08:00-09:00・x4 09:10-10:00、f1 を op70 で 08:01 に直接目撃 → `['x1?', 'x2?', 'x3', 'x4']`
  - 運番変更の先は「?」: 既存の `a1,a2 (op16) → b1,b2 (op15)` の link、f1 を op16 で 08:30 に目撃 → `['a1', 'a2', 'b1?', 'b2?']`
  - 運番変更の先で目撃し直せば消える: 上に f1 を op15 で 12:40 に足す → `['a1', 'a2', 'b1?', 'b2']`
  - 目撃が無い日（`firstOperationId: 'op16'` だけ）→ `['a1?', 'a2?', 'b1?', 'b2?']`、どの行も `estimated: false`
  - 引き継ぎだけ（`sightedAsOperation` 付き）→ 全部「?」。同じ運用で後の列車に直接の目撃を足すと、その列車から「?」なし
  - 差し替え: op16 で f1 を 08:30、op59（c1 15:00-16:00・c2 16:10-17:00）で f1 を 15:40（既存の「15:40 に 59 で目撃されたら」と同じ組み）→ swap の行のあとの c1 は「?」なし
  - 途中入出庫のあとへ続けた列車: 出庫のあとの区切りに目撃が無く推定で続けた列車は `inferred: true` かつ `estimated: false`（今は `estimated: true` を期待している既存テストがあれば、spec の「出庫のあとへ続けた列車に estimated を付けるのはやめる」に沿って書き換える）
- [ ] **Step 2: 失敗を確かめる** `npx jest --no-cache --testPathPatterns=formation-day.util.spec.ts` → 新しいテストが FAIL
- [ ] **Step 3: 実装する**
  - `TripEntry` に `inferred: boolean` と `direct: boolean`（直接の目撃が付いたか）を足し、`tripEntry` は両方 false で作る
  - 目撃を列車に付けるループ（`// 目撃を、その時刻を含む列車…`）で、`isDirect(s)` なら `e.direct = true`
  - その直後に、path を先頭から 1 回たどって `inferred` を決める。transfer・swap・unknown の行で `known = false`。trip の行では、直前の trip と同じ運用で `isMidDepotBoundary(直前.trip, e.trip)` なら `known = false`、`e.direct` なら `known = true`、`e.inferred = !known`
  - `walk` の `if (inferred) entry.estimated = true;` を消す（変数 `inferred` は `canContinuePastDepot` の判定の流れに要らなければ消す）
  - 行への変換で `inferred: e.inferred` を渡し、`FormationDayRow` の trip に `inferred: boolean` を足す
  - 札を `[inferred]="row.inferred"` にする
- [ ] **Step 4: 通るのを確かめる** `formation-day.util.spec.ts`・`formation-progress.util.spec.ts`・`timetable-formation-trip-list.component.spec.ts`・`timetable-formation.component.spec.ts` を既定と `TZ=UTC` で → PASS。`npx tsc --noEmit -p tsconfig.app.json` → エラー 0（`tsconfig.spec.json` もあれば同じく）
- [ ] **Step 5: コミット** `fix: :bug: 編成別時刻表で目撃していない列車に「?」を付ける`

### Task 2: 出庫のあとへ続ける判定を車両の行程で数える

**Files:**
- Modify: `formation-day.util.ts` の `canContinuePastDepot`
- Test: `formation-day.util.spec.ts`

**Interfaces:**
- Consumes: Task 1 の `inferred`
- Produces: `canContinuePastDepot(opId: string, depotIdx: number): boolean`（名前と引数は変えない）

- [ ] **Step 1: 失敗するテストを書く**（48K の形。spec の「編成別時刻表」4 つめの項目）
  - op48: p1 17:10-17:36・p2 17:38-18:40（depotIn）・p3 19:46-20:49（depotOut）・p4 20:50-21:56。op47: q1 22:00-22:40・q2 22:50-23:30。p4 → q1 の運番変更（`link(p4, q1, '48K', '47K')`）
  - f1 を op48 で 17:20 に直接目撃。f2 を op47 で 23:00 に直接目撃 → 出庫のあとへ続けない（p2 の入庫の行で終わり、p3・p4・q1・q2 を出さない）
  - f1 を op48 で 17:20 に直接目撃。f2 を op48 で 23:00 に直接目撃（運用の列車の並びの外）→ 行程の中に目撃が無いので続ける（p3・p4 が「?」、transfer の行、q1・q2 が「?」）
  - f1 を op48 で 17:20、f1 自身を op47 で 23:00 に直接目撃 → p3・p4・q1 は「?」、q2 は目撃の列車として「?」なし（入庫で止めてから目撃で続ける今の流れでよい）
- [ ] **Step 2: 失敗を確かめる**（1 つめは今の作りだと続けてしまう）
- [ ] **Step 3: 実装する** 次の区切りの範囲を、`list[depotIdx + 1]`（出庫の列車）から `nextByTol` をたどった列車の集まり（運用 id と tripOperationListId）にする。たどるのは運番変更があればその先、無ければ同じ運用の次の列車で、途中入出庫の区切りか運用の最後で止める（輪は visited で止める）。「行程の中に直接の目撃がある」は、目撃の運用の列車の並びで `indexContaining` した列車がこの集まりに入るか。「この編成が別の所で目撃された」は、入庫の列車の終わりから行程の最後の列車の終わりまでのこの編成の直接の目撃で、その列車がこの集まりに入らないもの
- [ ] **Step 4: 通るのを確かめる** Task 1 と同じ spec 一式を既定と `TZ=UTC` で → PASS
- [ ] **Step 5: コミット** `fix: :bug: 出庫のあとへ続けるかを運番変更の先まで含めて数える`

### Task 3: 運用別時刻表を同じ決まりにそろえる

**Files:**
- Modify: `src/app/pages/timetable/timetable-operation/utils/operation-day.util.ts`
- Test: `src/app/pages/timetable/timetable-operation/utils/operation-day.util.spec.ts`

**Interfaces:**
- Consumes: なし（`OperationDayRow` の形は変えない）

- [ ] **Step 1: 失敗するテストを書く**
  - 最初の区切りで目撃より前は「?」付き: 5 本の列車の 3 本目で f1 を直接目撃（推し量り・持ち越しなし）→ 1・2 本目が f1 の番号で `inferred: true`、3 本目から `inferred: false`
  - 当日の直接の目撃が持ち越しより先（spec「引き継ぎと当日の目撃が食い違うとき」）: 持ち越しの目撃（f2・前日からの引き継ぎ）と、3 本目に f1 の直接の目撃 → 1・2 本目は f1 の番号で `inferred: true`
  - 区間に直接の目撃が無ければ、今までどおり持ち越し・time-cross-section を使う（既存のテストがそのまま通る）
  - 運番変更で入ってきた列車より前は空: 2 本目に `previous` のつながり、4 本目で直接目撃 → 1 本目は null、2・3 本目は「?」付き
  - 出庫のあとの区切りでも同じ下限: 出庫のあとの 2 本目に `previous`、3 本目で目撃 → 出庫の列車は null
  - 運番変更で出ていったあとは出さない: 2 本目に `next`、4 本目に `previous`（16K の形）、1 本目で直接目撃、写しなし → 3・4 本目は null（transfer の行は今のまま）
- [ ] **Step 2: 失敗を確かめる**
- [ ] **Step 3: 実装する**
  - `leadOf` を最初の区切り（start 0）にも作る。当てる始まりは、区切りの始まりから最初の目撃の列車までのうち最後に `previous` を持つ列車（無ければ区切りの始まり）。目撃の列車自身が `previous` を持てば当てない
  - 区切りの始まりで `inferredInitial` を当てる所（`i === inferTargetStart`）は残し、`leadOf` はそのあとに当てる（同じ列車なら `leadOf` が勝つ）。`inferredInitial` は運番変更で車両が出ていけば上の決まりで切れる
  - 列車の行を積んだあと、その列車に `next` があれば `current = blank`、`lastDirectFormationId = null`。`previous` を持つ列車に来たら、写し・直接の目撃・`leadOf` で決まらないかぎり `current = blank`
  - 区切りの始まり以外でも `leadOf` が当たるよう、`leadOf` の鍵は「当て始める列車の添字」にする
- [ ] **Step 4: 通るのを確かめる** `operation-day.util.spec.ts` と `timetable-operation` 配下の component の spec を既定と `TZ=UTC` で → PASS。tsc → 0
- [ ] **Step 5: コミット** `fix: :bug: 運用別時刻表で目撃より前と運番変更の出入りを編成別時刻表にそろえる`

### Task 4: 引き継ぎで入った区間で別の編成が先に目撃されたら、区間ごと不明にする

**Files:**
- Modify: `formation-day.util.ts`（4. の「最後の目撃より後に…別の編成が目撃されたら不明」と、3. の `midEvictor`）
- Test: `formation-day.util.spec.ts`

**Interfaces:**
- Consumes: Task 1 の `TripEntry.direct`

- [ ] **Step 1: 失敗するテストを書く**（spec「引き継ぎと当日の目撃が食い違うとき」の図）
  - op70 に x1 06:00-07:00・x2 07:10-08:00・x3 08:00-09:00・x4 09:10-10:00。f1 の引き継ぎの目撃（`sightedAsOperation` 付き）を op70 で 04:30、f2 の直接の目撃を op70 で 08:01 → f1 の行は `['unknown:70K']` だけ（trip の行が無い）。上の段の連なり（`operationChain`）も空
  - 同じ組みで f1 の直接の目撃を op70 で 06:30 に足す → 今までどおり x1・x2 が出て、x3 の手前で不明
  - 区間の手前に別の区間があるとき: op16（a1 05:00-05:50）→ op70 の x1 への運番変更、f1 の引き継ぎを op16 で 04:30、f2 の直接の目撃を op70 で 08:01 → a1 と transfer の行は残り（f1 の直接の目撃が無いので a1 は「?」）、op70 の x1 から先は消えて不明
- [ ] **Step 2: 失敗を確かめる**（今は x1・x2 が出て x3 の手前で不明になる）
- [ ] **Step 3: 実装する** 追い出した目撃の列車の位置 `at` を決めたあと、path を `at` から前へたどり、transfer・swap・unknown の行か、途中入出庫の区切り（`isMidDepotBoundary`）か、`direct` の列車に当たるまで戻った位置を区間の始まりとする。`direct` の列車に当たらずに区間の始まりまで来たら、切る位置を区間の始まりにする（当たったら今の `at` のまま）。`midEvictor` の `cut` も同じ決まりで、ただし `lastKnown` が直接の目撃の列車ならそれより前は切らない
- [ ] **Step 4: 通るのを確かめる** Task 1 と同じ spec 一式を既定と `TZ=UTC` で → PASS。tsc → 0
- [ ] **Step 5: コミット** `fix: :bug: 引き継ぎで入った区間で別の編成が先に目撃されたら区間ごと不明にする`

### 最後に（メインが行う）

- 決まりのテスト `npx jest --no-cache --testPathPatterns='src/app/[^/]+\.spec\.ts$'`、`npx ng lint`
- 本番の API の GET だけを取り次ぐ手元の画面で、11/18 の 12101 と 70運、運番変更のある日を 360px・390px・1440px で見る
