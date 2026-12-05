# 途中入出庫のあとを「?」で推定する Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 出庫のあとの区切りに直接の目撃が無ければ、編成別時刻表は入庫の前の編成を出庫のあとへ「?」で続け、運用別時刻表は api の推定と写しで「?」を出す。

**Architecture:** 編成別時刻表の `walk`（先へたどる処理）は、途中入出庫で止める所に「次の区切りに直接の目撃が無ければ続ける」の分岐を足す。運用別時刻表は今の写し（`carriedRunStartSeconds`）と推定（`inferredFormationNumber`）の当て方で足りるはずなので、その答えをテストで押さえる。

**Tech Stack:** Angular 22・TypeScript・Jest 30

**Spec:** `docs/superpowers/specs/2026-12-05-infer-across-mid-depot-design.md`（api の同じ名前の設計書・計画も参照）

## Global Constraints

- 区切りと、差し替えの行の決まり（`docs/superpowers/specs/2026-12-03-split-itinerary-at-depot-design.md`）は変えない
- 続けるのは「次の区切りに直接の目撃（`sightedAsOperation`・`carriedFromSightingId` の無い目撃。編成は問わない）が 1 件も無い」ときだけ。区切りが 3 つ以上続き、間に目撃が無ければ続け続ける
- この編成の直接の目撃が、入庫の列車の終わりから次の区切りの最後の列車の終わりまでの間に、別の運用で 1 件でもあれば続けない（api と同じ）
- 続けた区切りの列車は推定（`estimated: true`・画面の「?」）。入庫・出庫の行は今のとおり出す。差し替えの行は出さない
- テストは関係する spec だけを流す。全体（`npm test`）は流さない。`npx jest --no-cache --testPathPatterns=<spec>` を、既定のタイムゾーンと `TZ=UTC` の両方で。最後に決まりのテスト `npx jest --no-cache --testPathPatterns='src/app/[^/]+\.spec\.ts$'`、`npx tsc --noEmit -p tsconfig.app.json`、`npx ng lint`
- コミットは Conventional Commits＋絵文字、本文は日本語。GPG 署名（サンドボックスの外）。メッセージは `.context/commit-msg.txt` に書いて `git commit -F`。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`

## Review Focus

- 目撃が無く `firstOperationId` で組み立てる日（今日・まだ目撃が無い編成）でも、検索の時刻を含む区切りから先へ同じ決まりで続く
- 続けた区切りのあとで、この編成が別の運用で目撃された: 今の「目撃のほうがダイヤより強い」の処理が、推定の列車を目撃の運用へ正しく切り替える
- 次の区切りの目撃が「車庫にいる時間」（入庫の着いた分以後・出庫の前）: 次の区切りの目撃として数えるので、続けない
- 続けた区切りの直後の区切りに、この編成自身の目撃がある: 今の「出庫の列車から続ける」の処理と重ならず、行が二重に出ない
- 前日からの引き継ぎ（写し）しか無い区切り: 直接の目撃でないので、続けてよい

---

### Task 1: 編成別時刻表を出庫のあとへ続ける

**Files:**
- Modify: `src/app/pages/timetable/timetable-formation/utils/formation-day.util.ts`（`walk` の中、`isMidDepotBoundary(tol, list[i + 1])` で `return` する所）
- Test: `src/app/pages/timetable/timetable-formation/utils/formation-day.util.spec.ts`（`describe('buildFormationDay 途中入出庫')` に `describe('出庫のあとに目撃が無い')` を足す）

**Interfaces:**
- Consumes: 同じファイルの `segmentRangeOf`・`indexContaining`・`sightingSeconds`・`effectiveOperationId`・`valid`
- Produces: なし（`buildFormationDay` の答えだけが変わる）

- [ ] **Step 1: 失敗するテストを書く**（今の `describe('buildFormationDay 途中入出庫')` の架空の運用・列車の作り方にそろえる）
  - 「次の区切りに目撃が無ければ、出庫の列車から先を推定で続ける」: 入庫の前だけにこの編成の目撃。出庫のあとの列車がすべて行に出て `estimated: true`。入庫・出庫の行が間にある。`swap` の行は無い
  - 「次の区切りに別の編成の目撃があれば、今のとおり入庫で止める」
  - 「区切りが 3 つ続き、間に目撃が無ければ最後の区切りまで続ける」
  - 「入庫のあとにこの編成が別の運用で目撃されていれば続けない」
  - 「目撃が無く firstOperationId で組み立てるときも続ける」（`firstOperationAtSeconds` を入庫の前の区切りの時刻にする）
  - 「次の区切りに写し（`carriedFromSightingId` 付き）しか無ければ続ける」
- [ ] **Step 2: 流して失敗を見る** — `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-formation/utils/formation-day.util.spec.ts`
- [ ] **Step 3: `walk` を直す** — 途中入出庫に来たら、Global Constraints の 2 つの条件を見て、続けるなら次の区切りの列車を `estimated: true` で積んで同じ運用のまま進む。続けないなら今のとおり `return`。条件の判定は小さな関数（`canContinuePastDepot(opId: string, depotIdx: number): boolean`）にまとめる
- [ ] **Step 4: 流して通る** — 同じコマンドを既定のタイムゾーンと `TZ=UTC` で。続けて `timetable-formation` の他の spec（`--testPathPatterns=src/app/pages/timetable/timetable-formation`）
- [ ] **Step 5: コミット** — `feat: :sparkles: 編成別時刻表で出庫のあとに目撃が無ければ入庫の前の編成を推定で続ける`

### Task 2: 運用別時刻表の答えを押さえる

**Files:**
- Test: `src/app/pages/timetable/timetable-operation/utils/operation-day.util.spec.ts`（`describe('途中入出庫')` に足す）
- Modify（テストが落ちたときだけ）: `src/app/pages/timetable/timetable-operation/utils/operation-day.util.ts`

**Interfaces:**
- Consumes: なし
- Produces: なし

- [ ] **Step 1: テストを書く**（api の新しい答えの形の入力にする）
  - 「過去の日: 出庫のあとの区切りの始まりの写し（`carriedRunStartSeconds` が出庫の列車の発車・`carriedFromSightingId` 付き）があれば、その区切りの列車は推定で出る」
  - 「今日: 検索の時刻が出庫のあとの区切りにあり、`inferredFormationNumber` が入庫の前の編成なら、その区切りの列車は推定で出る。入庫の前の区切りは直接の目撃のまま」
  - 「区切りが 3 つで、真ん中と最後の区切りに写しがあれば、両方とも推定で出る」
- [ ] **Step 2: 流す** — `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-operation/utils/operation-day.util.spec.ts`。通れば今のコードで足りる（そのまま Step 4）。落ちたら Step 3
- [ ] **Step 3: 落ちた所だけを直す** — 区切りと差し替えの決まりは変えない
- [ ] **Step 4: 既定のタイムゾーンと `TZ=UTC` で流し、決まりのテスト・tsc・ng lint も流す**
- [ ] **Step 5: コミット** — `test: :white_check_mark: 運用別時刻表で出庫のあとの推定が出ることを押さえる`（Step 3 で直したなら `fix: :bug: …`）
