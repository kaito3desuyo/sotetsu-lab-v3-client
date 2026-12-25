# 列車 1 本の全線時刻表を検索から外す Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `trip_block_id` 付きの全線時刻表に `<meta name="robots" content="noindex">` を出す。

**Architecture:** ルートの `data.noindexParams` を `pageResolver` が `state.url` と照らし、`PageMeta.set({ ..., noindex })` に渡す。`PageMeta` が robots の meta を入れるか消す。

**Tech Stack:** Angular 22（SSR）・`@angular/platform-browser` の `Meta`・Jest

**Spec:** `docs/superpowers/specs/2026-12-10-noindex-trip-block-design.md`

## Global Constraints

- meta は `name="robots"`・`content="noindex"`（ちょうどこの値）
- `noindex` が偽のときは robots の meta を消す（`removeTag('name="robots"')`）
- canonical・sitemap・robots.txt は変えない
- 判断は行列の引数（`;trip_block_id=…`）と query（`?trip_block_id=…`）の両方を見る。URL の解釈は `@angular/router` の `DefaultUrlSerializer`（`canonical-url.ts` と同じ）

## Review Focus

- 全線時刻表から別のページへ移ったとき、robots の meta が残らない
- `trip_block_id` を付けずに全線時刻表を開いたときは出ない（絞り込む前の全線時刻表は検索に載せたい）
- `noindexParams` を持たないルートでは常に出ない
- 計測の引数（`utm_…`）が付いていても判断は変わらない
- SSR の HTML に入る（resolver はサーバーでも走る）

---

### Task 1: noindex を出す

**Files:**
- Modify: `src/app/core/ssr/canonical-url.ts`（URL に鍵があるかを返す関数を足す）・`src/app/core/ssr/page-meta.ts`・`src/app/core/resolvers/page.resolver.ts`・`src/app/pages/timetable/timetable-all-line/timetable-all-line.route.ts`
- Test: `src/app/core/ssr/canonical-url.spec.ts`・`src/app/core/ssr/page-meta.spec.ts`・`src/app/core/resolvers/page.resolver.spec.ts`

**Interfaces:**
- Produces: `export function urlHasParam(url: string, keys: readonly string[]): boolean`（`canonical-url.ts`。どのセグメントの行列の引数か query に keys の鍵が 1 つでもあれば true）・`PageMeta.set(params: { title?; description?; url?; noindex?: boolean })`

- [ ] **Step 1: 失敗する spec を書く**
  - `urlHasParam('/timetable/all-line;calendar_id=a;trip_block_id=b', ['trip_block_id'])` → true／`'/timetable/all-line;calendar_id=a'` → false／`'/timetable/all-line?trip_block_id=b'` → true／`[]` なら常に false
  - `PageMeta.set({ ..., noindex: true })` で `meta[name="robots"]` の content が `noindex`。続けて `set({ ... })`（noindex なし）で消える
  - `pageResolver`：`data.noindexParams: ['trip_block_id']` と `trip_block_id` 付きの `state.url` なら `set` に `noindex: true`、付いていなければ `false`、`noindexParams` が無ければ `false`
- [ ] **Step 2: 落ちるのを見る**（3 つの spec を `npx jest --testPathPatterns=<file>` で 1 つずつ）
- [ ] **Step 3: 実装する**。全線時刻表のルートの `data` に `noindexParams: ['trip_block_id']` を足す
- [ ] **Step 4: 3 つの spec と `timetable-all-line.component.spec.ts` が通るのを見る**
- [ ] **Step 5: コミット** `feat: :sparkles: 列車 1 本の全線時刻表を検索から外す`

### Task 2: 実物の確認

- [ ] tsc（`tsconfig.app.json`）と、変えたファイルの eslint が通る
- [ ] 本番ビルドを SSR で立て、本番の api から GET だけを流す。`trip_block_id` 付きの全線時刻表の HTML に `<meta name="robots" content="noindex">` があり、付いていない全線時刻表とトップには無い。ブラウザで全線時刻表（列車 1 本）からトップへ移ると meta が消える
