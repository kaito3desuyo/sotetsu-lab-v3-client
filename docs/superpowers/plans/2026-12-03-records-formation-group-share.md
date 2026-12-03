# 編成の記録の運用群ごとの日数（M14 段 3）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 編成の記録のページのカレンダーの上に、その月に編成が充当された運用群・運番ごとの日数を出すカードを足す。

**Architecture:** client だけ。ストアの `sightingsByDate`（無効化を除いた、鉄道日ごとの目撃）を純粋関数で数え、新しいカードの部品が表示する。api は変えない。

**Tech Stack:** Angular 22（zoneless・SSR）、NgRx SignalStore、Tailwind（`tw-` 接頭辞）、Jest。

**Spec:** `docs/superpowers/specs/2026-12-03-records-formation-group-share-design.md`

## Global Constraints

- 数える期間はカレンダーに出している月。月を移すとカードも変わる
- 1 日に 2 つ以上の運用に入った日は、入った群と運番を全部数える。割合（%）は出さず日数だけを出す
- 群の名前と並びは `src/app/shared/operation-group.util.ts` の `deriveGroupName`・`compareGroupNames`（記号なし → G → K → 休）。「不明」はその後ろ
- 推定の日：ある群（運番）について、その日の目撃がすべて推定（`sightedAsOperation` が有る）なら推定の日。1 つでも目撃なら推定にしない。カレンダー（`records-formation-calendar.component.ts`）の `inferred: !!s.sightedAsOperation` と同じ判定
- 運用が付いていない目撃（`operation` が無い）は「不明」で数える
- 目撃の無い日は数えない。その月に目撃のある日が 0 日ならカードを出さない
- カードは隣と同じ `tw-rounded-card tw-bg-white`。ページ名の大見出しは置かない
- 画面の文言は下の表のとおり。`docs/style-profile.md` の用語（充当・目撃情報・推定）に合わせ、設計書の「入った運用」は「充当された運用」にした。このまま使う

| 場所 | 文言 |
|---|---|
| カードの見出し（h2） | 充当された運用 |
| 見出しの横の月 | {YYYY}年{M}月（例：2026年12月） |
| 日数 | {N}日 |
| 推定の書き添え | （うち推定 {N}日） |
| 運用の付いていない目撃の行 | 不明 |
| カードの下 | 目撃情報のある日：{N}日 |

- client の jest は関係する spec だけを流す（全体は流さない）。新しい spec は `--no-cache`、`TZ=UTC` でも流す。決まりのテスト `npx jest --testPathPatterns='src/app/[^/]+\.spec\.ts$'` も流す
- コミットは GPG 署名付き。メッセージは `.context/commit-msg.txt` に書いて `git commit -F`。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`

## Review Focus

1. 同じ日に 71 › 72 › 71 と戻った日：71 は 1 日、7 群も 1 日（Task 1 のテスト）
2. 同じ日に同じ群の推定と目撃が混ざる日：推定に数えない（Task 1 のテスト）
3. 運番の形が規則に合わない（`deriveGroupName` が null）：「不明」の群に入れ、運番の行には出す（Task 1 のテスト）
4. 運用の付いていない目撃だけの日：「不明」に 1 日、運番の行は出さない（Task 1 のテスト）
5. 目撃が 0 件の月：カードを出さない。月を移すと中身が変わる（Task 2 のテスト）

---

### Task 1: 運用群ごとの日数を数える関数

**Files:**
- Create: `src/app/pages/records/records-formation/utils/group-days.util.ts`
- Test: `src/app/pages/records/records-formation/utils/group-days.util.spec.ts`

**Interfaces:**
- Consumes: `deriveGroupName(operationNumber: string | undefined): string | null`・`compareGroupNames(a: string, b: string): number`（`src/app/shared/operation-group.util.ts`）、`OperationSightingDetailsDto`（ストアの `sightingsByDate` の値の型）
- Produces:

```ts
export const UNKNOWN_GROUP_NAME = '不明';

export interface OperationDayCount {
    operationNumber: string;
    days: number;
    inferredDays: number;
}

export interface GroupDayCount {
    groupName: string;
    days: number;
    inferredDays: number;
    /** 運番の順（localeCompare の numeric）。運用の付いていない目撃は行を作らない */
    operations: OperationDayCount[];
}

export interface GroupDaysSummary {
    groups: GroupDayCount[];
    /** 目撃（推定を含む）のある日の数 */
    sightedDays: number;
}

export function buildGroupDays(
    sightingsByDate: Readonly<Record<string, readonly OperationSightingDetailsDto[]>>,
): GroupDaysSummary;
```

- [ ] **Step 1: 落ちるテストを書く**（目撃は `{ operationSightingId, operation: { operationNumber } | undefined, sightedAsOperation }` だけを持つ形で作り、`as OperationSightingDetailsDto` で渡す）
  - 空の入力 → `{ groups: [], sightedDays: 0 }`
  - 3 日とも 71 → 7 群 3 日・71 3 日、`sightedDays` 3
  - 1 日に 71 › 81 → 7 群 1 日・8 群 1 日、`sightedDays` 1
  - 1 日に 71 › 72 › 71 → 7 群 1 日、71 1 日、72 1 日
  - 推定だけの日（71 が `sightedAsOperation` 付き）→ 7 群 `inferredDays` 1、71 `inferredDays` 1
  - 同じ日に 71（推定）と 72（目撃）→ 7 群 `inferredDays` 0、71 `inferredDays` 1、72 `inferredDays` 0
  - `operation` の無い目撃だけの日 → 「不明」1 日、`operations` は空
  - 形の合わない運番（例 `'X1'`）→ 「不明」の群、`operations` に `'X1'`
  - 並び：`['81', '71', '100', '31G', '不明の目撃']` が混ざる月 → 群は `['7群', '8群', 'G群（目黒線）', '休', '不明']`（`compareGroupNames` の順で、「不明」は最後）
  - 群の中の運番の並び：`'72'`・`'70'`・`'71'` → `['70', '71', '72']`
- [ ] **Step 2: 落ちるのを確かめる** `npx jest --testPathPatterns='records-formation/utils/group-days' --no-cache` → 関数が無くて FAIL
- [ ] **Step 3: 実装する** 日ごとに、群と運番の集合（推定かどうかの印付き）を作ってから足し上げる。群は `deriveGroupName(...) ?? UNKNOWN_GROUP_NAME`、`operation` が無ければ `UNKNOWN_GROUP_NAME`（運番の行は作らない）。群の並びは「不明」を最後にして、それ以外は `compareGroupNames`
- [ ] **Step 4: 通るのを確かめる** 同じコマンドと `TZ=UTC` 付き → PASS。eslint・prettier も変えたファイルに流す
- [ ] **Step 5: コミット** `feat: :sparkles: 編成の記録の運用群ごとの日数を数える`

### Task 2: 運用群ごとの日数のカード

**Files:**
- Create: `src/app/pages/records/records-formation/components/records-formation-group-days/records-formation-group-days.component.ts`・`.html`・`.spec.ts`
- Modify: `src/app/pages/records/records-formation/records-formation.component.html`（カレンダーの `<article>` の直前に置く）
- Modify: `src/app/pages/records/records-formation/records-formation.component.spec.ts`（置いたことの確認）

**Interfaces:**
- Consumes: Task 1 の `buildGroupDays`・`GroupDaysSummary`・`UNKNOWN_GROUP_NAME`
- Produces: `<app-records-formation-group-days [month]="month()" [sightingsByDate]="sightingsByDate()">`。`month` は `'YYYY-MM'`、`sightingsByDate` はページの computed と同じもの

- [ ] **Step 1: 落ちるテストを書く**
  - 目撃が 0 件 → 何も描かない（`[data-testid="group-days"]` が無い）
  - 見出し「充当された運用」と「2026年12月」が出る
  - 群ごとに `[data-testid="group-row"]` が並び、群名と「22日」が出る。推定があれば「（うち推定 1日）」が出る
  - 群の下に運番と日数が出る。「不明」の群は運番の行を出さない
  - 横棒の幅が `days / sightedDays` の割合（`style.width` を見る）。推定の分は別の要素で薄い色
  - カードの下に「目撃情報のある日：24日」
  - `month`・`sightingsByDate` を変えると中身が変わる
  - ページの spec：目撃のある月で、カードがカレンダーの前に出る
- [ ] **Step 2: 落ちるのを確かめる**
- [ ] **Step 3: 実装する** `ChangeDetectionStrategy.OnPush` のスタンドアロン。`summary = computed(() => buildGroupDays(this.sightingsByDate()))`。外枠は `<section class="tw-rounded-card tw-bg-white tw-p-4">`、見出しは隣の「改造の経歴」（`records-formation-info.component.html`）と同じクラスの `h2`。横棒は群ごとに 1 本で、色は `tw-bg-primary`、推定の分はその上に重ねた薄い色。運番の行の見た目（タグを使うかどうか）は、隣のカードとそろう形を選び、報告に書く
- [ ] **Step 4: 通るのを確かめる**（records-formation の関係する spec、`--no-cache`、`TZ=UTC`、決まりのテスト、eslint・prettier・`npx tsc -p tsconfig.app.json --noEmit`）
- [ ] **Step 5: コミット** `feat: :sparkles: 編成の記録に充当された運用の日数を出す`

### 実装の後に controller が行うこと

- 手元の `ng serve`（サンドボックス外・`.context/proxy.local.json`）で 10701・7710 を開き、390px と 1440px で隣のカードと見比べる。月を移して中身が変わること
- 本番ビルド（`--optimization=false`）を SSR で立てて直接開き、`ngh` が残らず `app_error` が出ないこと
- ロードマップ（#272 のブランチ）の M14 の残りを「運用群ごとの日数」に直す
