# 記録の暦で続けて同じ番号をまとめる Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 運用の記録と編成の記録の暦で、1 マスの中で隣り合う同じ番号を 1 つにまとめる。

**Architecture:** `pages/records/shared/` に純粋な関数を 1 つ置き、2 つの暦の `weeks` の computed で `entries` を組んだ直後に通す。テンプレートと api は変えない。

**Tech Stack:** Angular 22・TypeScript・Jest

**Spec:** `docs/superpowers/specs/2026-12-25-records-collapse-repeated-design.md`

## Global Constraints

- まとめるのは隣り合う同じ番号だけ。離れて同じ番号が戻るときはまとめない。
- まとめた番号の `inferred` は、まとめた区間がすべて推定のときだけ true。1 つでも目撃があれば false。
- 番号が null（「不明」）の続きも 1 つにまとめる。
- まとめた entry の `id` は、まとめた区間の最初の entry の id（`track entry.id` を保つため）。
- マスのリンク先・日の数字・祝日の名前・運休の日の表示は変えない。
- jest は `timeout 900 npx jest --ci --watchAll=false --testPathPatterns=…` を TZ なしと `TZ=UTC` の両方で流す。全体は流さない。

## Review Focus

- 推定の区間のあとに目撃の区間が来る並び（`5188? › 5188`）: 「5188」と出る。→ Task 1 の spec。
- 不明と番号が交互に来る並び（`不明 › 5188 › 不明`）: まとめずに 3 つ並ぶ。→ Task 1 の spec。
- 空の配列: 空のまま返る。→ Task 1 の spec。
- 運休の日（運用の記録で `isOff`）: entries は空のままで、関数を通しても変わらない。→ 既存の spec が守る。

---

### Task 1: まとめる関数と、2 つの暦への組み込み

**Files:**
- Create: `src/app/pages/records/shared/collapse-repeated.util.ts`
- Create: `src/app/pages/records/shared/collapse-repeated.util.spec.ts`
- Modify: `src/app/pages/records/records-operation/components/records-operation-calendar/records-operation-calendar.component.ts`（`weeks` の entries）
- Modify: `src/app/pages/records/records-formation/components/records-formation-calendar/records-formation-calendar.component.ts`（`weeks` の entries）
- Test: 上の 2 つの暦の `.component.spec.ts`

**Interfaces:**
- Produces: `export function collapseRepeated<T extends { id: string; inferred: boolean }>(entries: readonly T[], key: (entry: T) => string | null): T[]`

- [ ] **Step 1: 関数の spec を書く**

`collapse-repeated.util.spec.ts` に次の it を書く。entry は `{ id, n, inferred }`、key は `(e) => e.n`。

```ts
const e = (id: string, n: string | null, inferred = false) => ({ id, n, inferred });
const key = (x: { n: string | null }) => x.n;

it('全部同じ番号なら 1 つにまとめ、最初の id を残す', () => {
    expect(collapseRepeated([e('a', '5188'), e('b', '5188', true), e('c', '5188', true)], key))
        .toEqual([e('a', '5188', false)]);
});
it('途中で替わったところだけ残す', () => {
    expect(collapseRepeated([e('a', '3106'), e('b', '3109'), e('c', '3109', true)], key))
        .toEqual([e('a', '3106'), e('b', '3109', false)]);
});
it('離れて同じ番号が戻るときはまとめない', () => {
    expect(collapseRepeated([e('a', '16K'), e('b', '15K'), e('c', '16K')], key).map((x) => x.n))
        .toEqual(['16K', '15K', '16K']);
});
it('全部推定なら ? のまま', () => {
    expect(collapseRepeated([e('a', '31K', true), e('b', '31K', true)], key)).toEqual([e('a', '31K', true)]);
});
it('推定のあとに目撃が来たら ? を外す', () => {
    expect(collapseRepeated([e('a', '5188', true), e('b', '5188')], key)).toEqual([e('a', '5188', false)]);
});
it('不明の続きも 1 つにまとめる', () => {
    expect(collapseRepeated([e('a', null), e('b', null, true)], key)).toEqual([e('a', null, false)]);
});
it('不明と番号が交互なら 3 つ並ぶ', () => {
    expect(collapseRepeated([e('a', null), e('b', '5188'), e('c', null)], key)).toHaveLength(3);
});
it('空なら空', () => {
    expect(collapseRepeated([], key)).toEqual([]);
});
```

- [ ] **Step 2: 落ちることを確かめる**

Run: `timeout 900 npx jest --ci --watchAll=false --testPathPatterns=collapse-repeated`
Expected: FAIL（モジュールが無い）

- [ ] **Step 3: `collapseRepeated` を書く**

前の entry と key が同じなら、前の entry の `inferred` を `前 && 今` に置き換える。違えば今の entry を足す。入力の配列とその要素は書き換えない（要素は複製して返す）。

- [ ] **Step 4: 通ることを確かめる**

Step 2 と同じコマンドで PASS。

- [ ] **Step 5: 2 つの暦の spec に 1 件ずつ足す**

- 運用の記録: ある日の目撃が編成 5188 の目撃 1 件と、`sightedAsOperation` のある 5188 の写し 2 件のとき、その日の `[data-testid="formation-entry"]` が 1 つで、文字が `5188`（「?」なし）。
- 編成の記録: ある日の目撃が運用 31K の目撃 1 件と、`sightedAsOperation` のある 31K の写し 1 件のとき、その日の運用番号が 1 つだけ出る。既存の spec が運用番号をどの testid で数えているかに合わせる。

- [ ] **Step 6: 落ちることを確かめる**

Run: `timeout 900 npx jest --ci --watchAll=false --testPathPatterns=records-operation-calendar\|records-formation-calendar`
Expected: 足した 2 件が FAIL

- [ ] **Step 7: 2 つの暦で関数を使う**

運用の記録は `collapseRepeated(entries, (x) => x.formationNumber)`、編成の記録は `collapseRepeated(entries, (x) => x.operationNumber)`。どちらも `entries` を組んだ直後に通し、`link` の判定にはまとめたあとの entries を使う（件数が 0 か否かは変わらない）。

- [ ] **Step 8: 通ることを確かめる**

Run: `timeout 900 npx jest --ci --watchAll=false --testPathPatterns=collapse-repeated\|records-` を TZ なしと `TZ=UTC` で。`npx tsc -p tsconfig.app.json --noEmit`、`timeout 900 npx ng lint`、変えたファイルに prettier。
Expected: すべて PASS

- [ ] **Step 9: コミット**

```bash
git add src/app/pages/records
git commit -F <msg>   # fix: :lipstick: 記録の暦で続けて同じ番号を 1 つにまとめる
```

- [ ] **Step 10: 実物を撮る**

手元の 2026 年 10 月で、運用の記録の 04K・38K と、編成の記録の 3101 を撮る。04K の平日が「5188」のような番号 1 つ、38K の 10/1 が「3106 › 3109」、3101 の 10/2 が「31K」になることを確かめる。

### Task 2: 運用の記録の要約の「?」を暦にそろえる

**Files:**
- Modify: `src/app/pages/records/records-operation/utils/operation-page.util.ts`（`buildTodayEntry`・`buildLastEntry`・`buildSummaryEntries`）
- Test: `src/app/pages/records/records-operation/utils/operation-page.util.spec.ts`

**Interfaces:**
- Consumes: Task 1 の `collapseRepeated`
- Produces: `buildTodayEntry(summary, today, todaySightings: readonly OperationSightingDetailsDto[] = [])`

- [ ] **Step 1: spec を足す**
  - `buildLastEntry`: 最後の日が「5188 の目撃 › 5188 の写し」なら `{ formationNumber: '5188', inferred: false }`。全部写しなら `inferred: true` のまま。
  - `buildTodayEntry`: 断面が推定（`sightedAsOperation` あり・推定の編成 5188）で、今日の目撃が「5188 の目撃 › 5188 の写し」なら `inferred: false`。今日の目撃の最後が別の編成、または今日の目撃が無いなら今のまま `inferred: true`。
- [ ] **Step 2: 落ちることを確かめる** — `--testPathPatterns=operation-page.util` で足した it が FAIL。
- [ ] **Step 3: 直す** — `buildLastEntry` はその日の目撃を `collapseRepeated(…, (x) => x.formationNumber)` にかけた最後を使う。`buildTodayEntry` は、推定のとき、今日の目撃をまとめた最後が同じ編成番号で `inferred: false` なら `inferred` を false にする。`buildSummaryEntries` は `state.sightingsByDate[state.today] ?? []` を渡す。
- [ ] **Step 4: 通ることを確かめる** — 同じコマンドで PASS。
- [ ] **Step 5: コミット** — `fix: :lipstick: 運用の記録の要約の「?」を暦と同じ決まりにする`

### Task 3: 過去の運用の表でも続けて同じ運用をまとめる

**Files:**
- Create: `src/app/pages/operation/operation-past-time/utils/collapse-repeated-sightings.util.ts` と spec
- Modify: `src/app/pages/operation/operation-past-time/components/operation-past-time-table/operation-past-time-table.component.ts`・`.html`
- Test: 上の util の spec と、表の component の spec

**Interfaces:**
- Produces: `collapseRepeatedSightings(sightings: readonly OperationSightingDetailsDto[], numberOf: (s: OperationSightingDetailsDto) => string | null): OperationSightingDetailsDto[]`

- [ ] **Step 1: 関数の spec を書く**
  - 「31K の目撃 › 31K の写し」は目撃 1 件になる。
  - 「31K の写し › 31K の目撃」も目撃 1 件になる（写しから始まっても目撃を残す）。
  - 全部写しなら最初の写し。
  - 無効化した 31K の目撃と、有効な 31K の目撃は 2 件のまま。
  - 「16K › 15K › 16K」は 3 件のまま。
  - 空なら空。入力を書き換えない。
- [ ] **Step 2: 落ちることを確かめる**
- [ ] **Step 3: 関数を書く** — 隣と番号が同じで、どちらも無効化されていなければまとめる。まとめた区間の代表は、写しでない最初の目撃、無ければ最初の写し。返すのは元の DTO（複製しない。メニューの callback が元の目撃を受け取るため）。
- [ ] **Step 4: 表で使う** — component に、`operationSightings()` の各編成・各日をこの関数にかけた computed を置き、テンプレートの `@for` はそれを回す。番号は `operations()` の operationId → operationNumber で引く。
- [ ] **Step 5: 表の spec に 1 件足す** — ある編成のある日が「31K の目撃 › 31K の写し」なら、タグが 1 つで「?」が無い。
- [ ] **Step 6: 通ることを確かめる** — `--testPathPatterns=operation-past-time|collapse-repeated|records-` を TZ なしと UTC で。tsc・ng lint・prettier。
- [ ] **Step 7: コミット** — `fix: :lipstick: 過去の運用の表で続けて同じ運用を 1 つにまとめる`
- [ ] **Step 8: 実物を撮る** — 手元の 10 月の過去の運用の表で、3101 の 10/2 が「31K」になること。
