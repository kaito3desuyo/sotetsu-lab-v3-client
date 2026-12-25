# 定期ダイヤの一覧の改修と週の始まりの統一 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 月の暦を日曜始まりにそろえて土日の色を分け、定期ダイヤの一覧に状態の札・曜日の升・名前の付いた値を足す。

**Architecture:** 週の組み方 `buildMonthWeeks` を日曜始まりにし、曜日の色の決め方 `weekdayTone` を同じファイルに置いて、運用の記録・編成の記録・全線時刻表の運転日の暦の 3 つが使う。定期ダイヤの一覧は、改正の状態を `groupRevisions` が返し、曜日の升は新しい util が組む。api は変えない。

**Tech Stack:** Angular 22・Tailwind（`tw-` 接頭辞）・Jest

**Spec:** `docs/superpowers/specs/2026-12-24-admin-regular-timetable-list-design.md`

## Global Constraints

- 作業の場所は `/home/seapolis/Projects/sotetsu-lab-v3/wt-client-regtt`（ブランチ `feat/admin-regular-timetable-list`）。npm install をしない（node_modules はリンク済み）。
- jest はファイルを指定して流す: `timeout 900 npx jest --ci --watchAll=false --testPathPatterns=<spec のパス>` を TZ なしと `TZ=UTC` の両方で。全体を流さない。サンドボックスの外で流す。
- 整形は `npx prettier --write <変えたファイル>`（ファイル単位）。`npx tsc -p tsconfig.app.json --noEmit` と `npx ng lint` も通す。
- Tailwind は `tw-` 接頭辞。灰の字は `tw-text-muted`（grey は design-text-color.spec が落とす）。枠は `tw-border-solid` を付ける。
- コミットは Conventional Commits＋絵文字、日本語。署名は付けない（あとでまとめて付ける）。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt` を付け、メッセージは `-F` で渡す。
- 画面の文言は spec のとおりにする: 「N 件」「予定」「運転中」「終了」「期間」「運用」「列車」「N 本」「曜日の指定なし」「走る曜日: 月・火・水・木・金」。
- 色: 日曜と祝日 `tw-text-sunday`、土曜 `tw-text-saturday`（どちらも太字）。札は運転中 `tw-border-orange-800 tw-text-orange-800`・予定 `tw-border-blue-700 tw-text-blue-700`・終了 `tw-border-muted tw-text-muted`。升の塗りは `tw-bg-structure tw-text-white tw-border-structure`。

## Review Focus

- 改正の日が今日と同じ改正は「運転中」になる（「予定」にしない）。→ Task 3 の spec に入れる。
- 今の改正の行に終わりの日が付いた直後（次の改正を作った）でも、今日がその終わりの日以前なら「運転中」のまま。→ Task 3。
- 1 日が土曜の月（2026-08）は 1 週目の先頭に空きが 6 つ並び、6 週になる。→ Task 1。
- 平日の列にある祝日は赤（`sunday`）で、土曜の祝日も赤になる（祝日を土曜の青より先に見る）。→ Task 1 と Task 2。
- `dayPattern` が `other` でも曜日の値が立っている行は、値のとおりに塗り、「曜日の指定なし」は出す。→ Task 4。

---

### Task 1: 週を日曜始まりにし、曜日の色の決め方を共通にする

**Files:**
- Modify: `src/app/pages/records/shared/records-month.util.ts`
- Modify: `src/app/pages/records/shared/records-month.util.spec.ts`
- Modify: `src/app/pages/timetable/timetable-all-line/components/timetable-all-line-special-days-dialog/timetable-all-line-special-days-dialog.component.ts`

**Interfaces:**
- Produces: `buildMonthWeeks(month: string): (string | null)[][]`（日曜始まりに変える。形は今と同じ）
- Produces: `export type WeekdayTone = 'sunday' | 'saturday' | 'weekday';` と `export function weekdayTone(column: number, isHoliday: boolean): WeekdayTone`（column は日曜 0〜土曜 6。祝日か column 0 なら sunday、column 6 なら saturday、ほかは weekday）

- [ ] **Step 1: spec を書き直す。** 今の「月曜始まり」の 2 件を次に置き換え、`weekdayTone` の describe を足す。
  - `it('2026-11 は日曜始まりで 5 週になり、各週は 7 日分になる')`: 長さ 5、各週 7。
  - `it('2026-11 の 1 週目は 11/1（日曜）が先頭に入る')`: `weeks[0]` が `['2026-11-01', '2026-11-02', …, '2026-11-07']`。
  - `it('1 日が土曜の 2026-08 は先頭に空きが 6 つ並び、6 週になる')`: `weeks[0]` が null 6 つと `'2026-08-01'`、長さ 6、最後の週の末尾は `'2026-08-31'` のあと null。
  - `weekdayTone`: `(0,false)→'sunday'`、`(6,false)→'saturday'`、`(3,false)→'weekday'`、`(3,true)→'sunday'`、`(6,true)→'sunday'`。
- [ ] **Step 2: spec を流して落ちることを確かめる。**
- [ ] **Step 3: `buildMonthWeeks` の先頭の空きを `getDay(start)` そのものにし、JSDoc を「日曜始まり」に直す。`WeekdayTone` と `weekdayTone` を足す。**
- [ ] **Step 4: 運転日の暦の dialog から `buildSundayWeeks` と `dayTone` を消し、`buildMonthWeeks` と `weekdayTone` を使う。** dialog の spec（`timetable-all-line-special-days-dialog.component.spec.ts`）は変えずに通ること。
- [ ] **Step 5: 2 つの spec を TZ なしと UTC で流し、通ることを確かめる。**
- [ ] **Step 6: コミット。** `refactor: :recycle: 月の暦の週を日曜始まりにし、曜日の色の決め方を共通にする`

### Task 2: 運用の記録・編成の記録の暦を日曜始まりにし、土日の色を分ける

**Files:**
- Modify: `src/app/pages/records/records-operation/components/records-operation-calendar/records-operation-calendar.component.{ts,html,spec.ts}`
- Modify: `src/app/pages/records/records-formation/components/records-formation-calendar/records-formation-calendar.component.{ts,html,spec.ts}`

**Interfaces:**
- Consumes: Task 1 の `buildMonthWeeks`・`weekdayTone`・`WeekdayTone`
- Produces: 2 つの部品の見出しと日のマスが `isRed: boolean` の代わりに `tone: WeekdayTone` を持つ。日の数字の `data-red` をやめ、`data-tone` に tone を出す。

- [ ] **Step 1: 2 つの spec を書き直す。**
  - 見出し: `['日', '月', '火', '水', '木', '金', '土']`。見出しの 1 列目に `tw-text-sunday`、7 列目に `tw-text-saturday`、2 列目に `tw-text-muted`。
  - 今の「土曜・日曜・祝日の数字に赤の印」の it を `it('日曜と祝日は赤、土曜は青の印を付け、祝日名を添える')` に変える。2026-11 で `data-tone` が 11/03（祝日・火曜）`'sunday'`、11/07（土曜）`'saturday'`、11/08（日曜）`'sunday'`、11/04 `'weekday'`。11/07 の数字に `tw-text-saturday`、11/08 に `tw-text-sunday` のクラス。祝日名の字に `tw-text-sunday`。
  - `it('1 日（日曜）は 1 列目に置く')`: 2026-11-01 のマスが 1 週目の 1 列目にある（今の spec の格子の数え方に合わせる）。
- [ ] **Step 2: 流して落ちることを確かめる。**
- [ ] **Step 3: 実装する。** `WEEKDAYS` を日曜始まりにし、見出しは `tone: weekdayTone(index, false)`、日のマスは `tone: weekdayTone(column, holidayName !== null)`。今日でないマスの数字のクラスは、`sunday` → `tw-font-bold tw-text-sunday`、`saturday` → `tw-font-bold tw-text-saturday`、`weekday` → 今と同じ `tw-text-muted`。見出しの色も同じ対応（平日は今の見出しのクラスのまま）。祝日名の `tw-text-accent-deep` を `tw-text-sunday` に。「月曜始まりなので、右の 2 列が土曜・日曜」のコメントは消す。今日の印のクラスは変えない。
- [ ] **Step 4: 2 つの spec を TZ なしと UTC で流し、通ることを確かめる。** `src/app/pages/records` の下のほかの spec で `data-red` を見ているものがあれば、`grep -rn "data-red" src/app` で探して同じく直す。
- [ ] **Step 5: コミット。** `fix: :lipstick: 運用の記録・編成の記録の暦を日曜始まりにし、日曜を赤・土曜を青にする`

### Task 3: 改正の状態を求める

**Files:**
- Modify: `src/app/pages/admin/admin-regular-timetable/utils/group-revisions.util.ts`
- Modify: `src/app/pages/admin/admin-regular-timetable/utils/group-revisions.util.spec.ts`

**Interfaces:**
- Produces: `export type RevisionStatus = 'planned' | 'running' | 'ended';` と `RevisionGroup.status: RevisionStatus`。`groupRevisions(rows, today)` の引数は変えない。

- [ ] **Step 1: spec を足す。** today を `'2026-03-14'` として、
  - 改正の日 `'2026-04-01'`（終わりの日なし）→ `'planned'`
  - 改正の日 `'2026-03-14'`（終わりの日なし）→ `'running'`
  - 改正の日 `'2025-03-15'`、行の終わりの日が `'2026-03-14'` → `'running'`
  - 改正の日 `'2025-03-15'`、行の終わりの日が `'2026-03-13'` → `'ended'`
  - 改正の日 `'2025-03-15'`、行の 1 つだけ終わりの日が無い → `'running'`
- [ ] **Step 2: 落ちることを確かめる。**
- [ ] **Step 3: 実装する。** startDate > today なら planned。そうでなく、行の endDate がすべてあって、すべて today より前なら ended。ほかは running。日付は `'YYYY-MM-DD'` の文字列のまま比べる。
- [ ] **Step 4: TZ なしと UTC で流して通す。**
- [ ] **Step 5: コミット。** `feat: :sparkles: 定期ダイヤの改正の状態（予定・運転中・終了）を求める`

### Task 4: 定期ダイヤの一覧に件数・札・曜日の升・名前の付いた値を出す

**Files:**
- Create: `src/app/pages/admin/admin-regular-timetable/utils/weekday-strip.util.ts`
- Create: `src/app/pages/admin/admin-regular-timetable/utils/weekday-strip.util.spec.ts`
- Modify: `src/app/pages/admin/admin-regular-timetable/admin-regular-timetable.component.{ts,html,spec.ts}`

**Interfaces:**
- Consumes: Task 3 の `RevisionGroup.status`
- Produces: `export interface WeekdayStrip { cells: { label: string; on: boolean }[]; ariaLabel: string }` と `export function buildWeekdayStrip(day: Pick<CalendarDetailsDto, 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday'>): WeekdayStrip`。cells は月・火・水・木・金・土・日の 7 つ。ariaLabel は立っている曜日を「・」でつないで「走る曜日: 」を前に付ける。1 つも無ければ「曜日の指定なし」。

- [ ] **Step 1: util の spec を書く。** 月〜金が true → labels `['月','火','水','木','金','土','日']`、on `[t,t,t,t,t,f,f]`、ariaLabel `'走る曜日: 月・火・水・木・金'`。土日 → on `[f,f,f,f,f,t,t]`、`'走る曜日: 土・日'`。全部 false → `'曜日の指定なし'`。
- [ ] **Step 2: 落ちることを確かめ、util を書き、通す。**
- [ ] **Step 3: 部品の spec を足す。** 今の `ROWS` を使い、today に依らないよう改正の日を固定する（必要なら過去・未来の日を ROWS に入れる。今の it を壊さない）。
  - `[data-testid="revision-count"]` の字が `'<改正の数> 件'`。
  - `[data-testid="revision-status"]` が改正ごとにあり、`data-status` が status、字が `予定`・`運転中`・`終了`。
  - 行の `[data-testid="weekday-strip"]` に `aria-label` が ariaLabel、`[data-testid="weekday-cell"]` が 7 つで、立っている升に `data-on="true"`。
  - 行の `[data-testid="regular-meta"]` に `期間`・`運用`・`列車` と `本` が出る。
  - 今の it「曜日の指定なしの行に『曜日の指定なし』を添える」はそのまま通る。
- [ ] **Step 4: テンプレートと部品を直す。**
  - カードの上の行（「改正を作る」ボタンの行）の左に `<span data-testid="revision-count" class="tw-flex-1 tw-text-sm tw-text-muted">{{ groups().length }} 件</span>`。ボタンの出し方は変えない。
  - 改正の見出し（h2）の右に札。形は臨時ダイヤの一覧の `special-mode` の札と同じクラス（`tw-box-border tw-inline-flex tw-h-5 tw-shrink-0 tw-items-center tw-rounded tw-border tw-border-solid tw-px-1.5 tw-text-xs tw-font-bold`）に、Global Constraints の札の色。
  - 行の 1 段目: 升の並び（`role="img"`・`[attr.aria-label]`）→ `dayPattern === 'other'` なら「曜日の指定なし」→ ダイヤの名前。`tw-flex-wrap` で 360px では升の行が名前の上に折り返す。升は 20px 四方（`tw-box-border tw-inline-flex tw-h-5 tw-w-5 tw-items-center tw-justify-center tw-rounded-sm tw-border tw-border-solid tw-text-[11px] tw-font-bold`）、間は `tw-gap-0.5`。on は Global Constraints の塗り、off は `tw-border-rule tw-bg-white tw-text-muted tw-opacity-50`。
  - 行の 2 段目: `data-testid="regular-meta"`、`tw-flex tw-flex-row tw-flex-wrap tw-gap-x-4 tw-gap-y-0.5 tw-text-sm`。各値は `<span class="tw-whitespace-nowrap"><span class="tw-text-muted">期間</span> {{ period(row) }}</span>`、運用は `{{ row.operationCount }}`、列車は `{{ row.tripCount }} 本`。
  - 行のリンクを横並びにし、右端に `mat-icon` の `chevron_right`（`tw-text-muted`・`aria-hidden="true"`）を置く。
- [ ] **Step 5: 部品と util の spec、`src/app/design-*.spec.ts`（ある分すべて）を TZ なしと UTC で流して通す。** `npx tsc -p tsconfig.app.json --noEmit`、`npx ng lint`、変えたファイルの prettier も通す。
- [ ] **Step 6: 実物を確かめる。** 手元の ng serve（4203 は master なので使わない。この worktree で別のポートを立てる。サンドボックスの外・proxy は `../wt-client-adsense/.context/proxy.local.json`）で `/admin/regular-timetable` を 1280px と 360px で撮る。見本 `/home/seapolis/Projects/sotetsu-lab-v3/.playwright-mcp/regtt-mock4-A-1280.png`・`regtt-mock4-A-360.png` と見比べる。升と札の縦の中心が名前の字と合っているかを測る。運用の記録（`/records/operation;operation_number=11;month=2026-11`）・編成の記録（`/records/formation;formation_number=10701;month=2026-11`）・全線時刻表の運転日の暦も撮り、11/1 が日曜の列にあることと色を確かめる。
- [ ] **Step 7: コミット。** `feat: :sparkles: 定期ダイヤの一覧に件数・改正の状態・曜日の升・名前の付いた値を出す`
