# 引数なしの運用表と全線時刻表をサーバーで今日のダイヤで描く Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `/operation/table` と `/timetable/all-line` を引数なしで開いたとき、サーバーが今日のダイヤで中身まで描き、CDN には次の朝 4 時まで置く。

**Architecture:** キャッシュの長さに `today`（次の 4 時まで）を足す。2 つのルートに、サーバーで `calendar_id` が無いときだけ今日のダイヤを取って長さを `today` にする resolver を足す。ページは、サーバーで `calendar_id` が無いとき、骨組みで返すのをやめて今日のダイヤで取得する（リダイレクトはしない）。

**Tech Stack:** Angular 22 SSR・`@ngrx/signals`・jest 30

**Spec:** `docs/superpowers/specs/2026-12-10-ssr-today-calendar-design.md`

## Global Constraints

- `today` の Cache-Control は `public, max-age=0, s-maxage=<4 時までの秒数>, stale-if-error=3600`。`stale-while-revalidate` は付けない
- 4 時は日本時間（鉄道の日付の変わり目。`railway-day.ts` の `RAILWAY_DAY_BOUNDARY_HOUR`）。サーバーの TZ に頼らない
- 長さの順は long > today > short > no-store（`SsrResponse` は短いほうが勝つ）
- URL は変えない。サーバーでリダイレクトしない。canonical は引数なしのまま
- ブラウザの動きは変えない（今日の `calendar_id` 付きの URL へ `replaceUrl` で移る）
- `calendar_id` が URL にある場合、サーバーの動きは今までどおり（long とダイヤのタグ）
- `/train-diagram` には触らない

## Review Focus

- 4 時ちょうど・4 時直前・0 時〜4 時（鉄道の日付は前日）で秒数が正しいこと → Task 1 の spec
- `calendar_id` が URL にあるときは今日のダイヤを取らず、長さも long のまま → Task 2 の resolver spec
- 全線時刻表で `calendar_id` が無く `trip_direction` だけあるとき・両方無いとき、サーバーは今日のダイヤと上りで描く（`trip_block_id` だけある URL も同じ） → Task 2 のコンポーネント spec
- ブラウザでは resolver が何もせず、ページは今までどおり `replaceUrl` で移る → Task 2 の spec
- 今日のダイヤの取得に失敗したら骨組みで返し、壊れた HTML を CDN に置かない（既存の upstream-error で `no-store` になること） → Task 3 で確かめる

---

### Task 1: キャッシュの長さ `today`

**Files:**
- Modify: `src/app/core/utils/railway-day.ts`（+ spec）
- Modify: `src/app/core/ssr/cache-control.ts`
- Modify: `src/app/core/ssr/ssr-response.ts`（+ `ssr-response.spec.ts`）

**Interfaces:**
- Produces: `secondsUntilRailwayDayEnd(now: Date): number`（railway-day.ts）
- Produces: `type CachePolicy = 'long' | 'today' | 'short' | 'no-store'`
- Produces: `cacheControlFor(policy: CachePolicy, now: Date): string`（cache-control.ts。`today` 以外は `CACHE_CONTROL[policy]` を返す。`CACHE_CONTROL` は long・short・no-store の固定値として残す）
- Produces: `SsrResponse.setCachePolicy('today')`

- [ ] **Step 1: spec を書く**
  - `secondsUntilRailwayDayEnd`：日本時間 2026-12-10 03:59:00 → 60、04:00:00 → 86400、04:00:01 → 86399、23:00:00 → 18000、2026-12-11 00:30:00 → 12600（`Date` は `+09:00` 付きの文字列で作る）
  - `cacheControlFor('today', 日本時間 2026-12-10 22:00:00)` が `public, max-age=0, s-maxage=21600, stale-if-error=3600`。`cacheControlFor('long', …)` は `CACHE_CONTROL.long`
  - `SsrResponse`：`today` を書くと Cache-Control が `cacheControlFor('today', 今)` と同じ形（`s-maxage=` の数は `jest.useFakeTimers().setSystemTime` で固定）。`today` のあとの `long` は無視、`today` のあとの `short` は勝つ、`short` のあとの `today` は無視。ルートの既定が short なら `today` に上書きしない
- [ ] **Step 2: spec が落ちるのを見る**（`npx jest --testPathPatterns=<ファイル>` を 2 つ）
- [ ] **Step 3: 実装する**。秒数は `railwayDayStart(now)` から 28 時間後までを切り上げ、最小 1。`POLICY_RANK` は long 0・today 1・short 2・no-store 3。`#routeDefaultPolicy` は今までどおり固定値と比べる（`today` はルートの既定にならない）
- [ ] **Step 4: spec が通るのを見る**
- [ ] **Step 5: commit** `feat: :sparkles: 次の朝 4 時まで CDN に置く長さを足す`

### Task 2: 引数なしの 2 ページをサーバーで今日のダイヤで描く

**Files:**
- Create: `src/app/core/resolvers/todays-calendar-on-server.resolver.ts`（+ spec）
- Modify: `src/app/pages/operation/operation-table/operation-table.route.ts`
- Modify: `src/app/pages/timetable/timetable-all-line/timetable-all-line.route.ts`
- Modify: `src/app/pages/operation/operation-table/operation-table.component.ts:173-176`（+ spec）
- Modify: `src/app/pages/timetable/timetable-all-line/timetable-all-line.component.ts`（`calendarId` が無いときと `if (this.#isServer) return;` の 217 行あたり。+ spec）
- Modify: `docs/adr/0014-ssr-rendering-rules.md`（「サーバーは、引数の足りない URL を今日・今で補わない」の項に追記）

**Interfaces:**
- Consumes: `SsrResponse.setCachePolicy('today')`（Task 1）・`urlHasParam(url, keys)`（`core/ssr/canonical-url.ts`）・`TodaysCalendarListState.fetch()` と `todaysCalendarId()`
- Produces: `todaysCalendarOnServerResolver: ResolveFn<boolean>`。サーバーで `state.url` に `calendar_id` が無いときだけ、`TodaysCalendarListState.fetch()` を待ち、`setCachePolicy('today')` を呼ぶ。ブラウザ、または `calendar_id` があるときは何もせず true を返す。取得の失敗は投げ直さない（握って true。ページは今日のダイヤが無いので骨組みで返す。`no-store` は upstream-error の interceptor が付ける）

- [ ] **Step 1: resolver の spec を書く**：(a) サーバー・`/operation/table` → fetch が 1 回呼ばれ、`setCachePolicy('today')`。(b) サーバー・`/operation/table;calendar_id=x` → fetch も setCachePolicy も呼ばれない。(c) ブラウザ・`/operation/table` → どちらも呼ばれない。(d) サーバーで fetch が失敗 → true を返し、`setCachePolicy('today')` は呼ばれない
- [ ] **Step 2: コンポーネントの spec を書く**（既存の `PLATFORM_ID: 'server'` の spec にならう）
  - 運用表：サーバー・`calendar_id` なし・`todaysCalendarId()` が `'cal-today'` → store に `'cal-today'` が入って取得し、`router.navigate` は呼ばれず、`calendar:cal-today` のタグが付く。`todaysCalendarId()` が undefined → 今までどおり取得しない
  - 全線時刻表：サーバー・`calendar_id` も `trip_direction` もなし → `'cal-today'` と上り（`ETripDirection.INBOUND`）で取得し、navigate しない。`trip_direction=1` だけある → `'cal-today'` と 1。ブラウザ・`calendar_id` なし → 今までどおり（取得せず、`replaceUrl` で移る）
- [ ] **Step 3: spec が落ちるのを見る**
- [ ] **Step 4: 実装する**。resolver を 2 つのルートの `resolve` に `todaysCalendar: todaysCalendarOnServerResolver` として足す。ページは、サーバーで URL の `calendar_id` が無いとき、`todaysCalendarId()` があればその値で（全線時刻表は向きが無ければ上りで）取得まで進む。navigate はしない。値が無ければ今までどおり骨組みで返す
- [ ] **Step 5: ADR-0014 に追記**：「2026-12-10 追記:」で、運用表と全線時刻表だけは、サーバーが今日のダイヤ（全線時刻表は上りも）で補って描くこと、長さは `today`（次の 4 時まで・`stale-while-revalidate` なし）、URL と canonical は変えないこと、理由（sitemap の入口が検索に載らない）を書く。ADR の既存の追記と同じ書き方・常体
- [ ] **Step 6: 関係する spec が通るのを見る**（resolver・運用表・全線時刻表。全体は流さない）。tsc（`tsconfig.app.json`）と eslint
- [ ] **Step 7: commit** を 2 つ：`feat: :sparkles: 引数なしの運用表と全線時刻表をサーバーで今日のダイヤで描く` と `docs: :memo: ADR-0014 に今日のダイヤで描く例外を書く`

### Task 3: 本番ビルドの SSR で確かめる

- [ ] **Step 1:** `npm run build:ssr-check`（サンドボックス外）。`TZ=Asia/Tokyo PORT=4310 node dist/sotetsu-lab-v3-client/server/server.mjs` を立てる（API は本番を読むだけ）
- [ ] **Step 2:** curl で次を確かめる
  - `/operation/table` と `/timetable/all-line`：`<main>` に中身（運用表のカード・全線時刻表の列車）。`Cache-Control` が `today` の形で、`s-maxage` が次の 4 時までの秒数。`Cache-Tag` に `calendar:<今日の id>`
  - `/operation/table;calendar_id=<id>` と `/timetable/all-line;calendar_id=<id>;trip_direction=1`：long のまま
  - `/train-diagram` と `/timetable/station`：今までどおり（骨組み・long）
- [ ] **Step 3:** Playwright（`serviceWorkers: 'block'`・API は本番へ GET だけ）で 2 ページを開き、console に NG05xx が出ず、URL が `calendar_id` 付きに変わり、ページの API を取り直していない（transfer cache で答えた）ことを確かめる
- [ ] **Step 4:** 今日のダイヤの取得に失敗したときは、手元で API を落として確かめない。resolver の spec (d) と、既存の `upstream-error.interceptor.spec.ts`（失敗した応答で `no-store` にする）が通っていることで代える
