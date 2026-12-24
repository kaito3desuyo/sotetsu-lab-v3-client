# 全線時刻表の運転日の行 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 全線時刻表の見出しに「運転日」の行を足して ◆・◇ をそこに出し、押すと運転日（運休日）をダイアログで出す。あわせて ◇ が付かない不具合を直す。

**Architecture:** 日付の組み立ては `shared/special-trip-note/special-trip-note.util.ts` に置き、ページは列車 1 本の中身を util で作ってダイアログに渡す。表の部品は印の枠を押したことを output で知らせるだけにする。

**Tech Stack:** Angular 22（standalone・OnPush・signal）、Angular Material（MatDialog）、Tailwind（`tw-` 接頭辞）、Jest 30

**Spec:** `docs/superpowers/specs/2026-12-24-all-line-run-day-row-design.md`

## Global Constraints

- 運転日の行は「種別」の下。高さ 24px（`tw-h-6`）、見出しの行と同じく sticky（top 72px）。始発駅の行は top 96px、始発時刻の行は `96 + originNameRowHeight()` にずらす。
- 列車番号の左上の ◆（`app-special-trip-mark` の重ね）は外す。全線時刻表の表の下の注記（`app-special-trip-note`）も外す。
- 駅別時刻表と運用表の見た目は変えない（util の直しで ◇ と注記が増えるのは仕様）。
- 運休日は `operationMode` に関係なく、`replacedTripIds` が 1 つ以上ある臨時の運転日から集める。
- 日付の文字列は `formatDateRanges`（今の `buildSpecialTripContext` の `format`）で作る。
- 画面の文言は `docs/style-profile.md` に合わせる。
- jest は全体を流さない。`npx jest --ci --watchAll=false --testPathPatterns=…` で、TZ なしと `TZ=UTC` の両方で流す。
- PR の前に `src/app/design-*.spec.ts`（全部）・button-voice・design-link・design-heading の spec を流す。
- コミットは Conventional Commits＋絵文字の日本語。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`。署名は不要（コントローラーが作り直す）。
- npm install・素の git stash・git rebase -i をしない。

## Review Focus

- ◇ の列車がどの臨時の `replacedTripIds` にも入っていないとき（運休日つきダイヤの列車だが元の臨時が引けない）: ダイアログは運休日のある臨時を全部出す。Task 1 の spec で固定する。
- 1 つの列車を 2 つの臨時が運休させているとき: ダイアログに臨時ごとに名前と日付が並ぶ。Task 1 の spec で固定する。
- 運転日が空の臨時（日付を全部消した臨時）: 日付の欄に「運転日なし」と出す（今の注記と同じ文言）。Task 1 の spec で固定する。
- ダイヤを切り替えた直後（context が前のダイヤのまま）: 印を出さない今の守り（`openCalendarId` の照合）をダイアログの中身にも効かせ、null を返す。Task 1 の spec で固定する。
- 印の無い列車の枠: ボタンにしない（押せる物を増やさない）。Task 2 の spec で固定する。

---

### Task 1: util の直しと、列車 1 本の運転日の中身

**Files:**
- Modify: `src/app/shared/special-trip-note/special-trip-note.util.ts`
- Test: `src/app/shared/special-trip-note/special-trip-note.util.spec.ts`

**Interfaces:**
- Produces:
  - `SpecialTripContext.specials` の要素に `replacedTripIds: readonly string[]` を足す。
  - `interface SpecialTripDetailEntry { calendarName: string; dates: string }`（`dates` は空なら `''`）
  - `interface SpecialTripDetail { mark: SpecialTripMark; entries: SpecialTripDetailEntry[] }`
  - `function describeSpecialTrip(context: SpecialTripContext | null, trip: { tripId: string; calendarId?: string | null }, mark: SpecialTripMark, openCalendarId: string | null): SpecialTripDetail | null`

- [ ] **Step 1: 失敗する spec を書く**（既存の spec の書き方に合わせる）
  - `buildSpecialTripContext`: `operationMode: 'append'` で `replacedTripIds: ['t1']`、`operatingDates: ['2026-03-18']` の臨時だけのとき、`cancelDates` が null でない。`replacedTripIds: []` の append だけなら null のまま。
  - `buildSpecialTripContext`: 自分の列車を持たない `operationMode: 'none'` の臨時で `replacedTripIds: ['t1']` のとき（運休だけさせる臨時）も、`cancelDates` が null でない。
  - `buildSpecialTripMarks`: 上の append＋運休の context で、運休日つきダイヤの列車に `'cancellable'` が付く。
  - `describeSpecialTrip`:
    - ◆: 列車の `calendarId` の臨時 1 件 → `{ mark: 'special', entries: [{ calendarName, dates }] }`。
    - ◇: `tripId` を `replacedTripIds` に含む臨時が 2 つ → その 2 件（context の並び順）。
    - ◇: どの臨時の `replacedTripIds` にも無い → `replacedTripIds` を持つ臨時を全部。
    - 運転日の無い臨時は `dates: ''`。
    - `context` が null、または `context.openCalendarId !== openCalendarId` → null。

- [ ] **Step 2: spec を流して落ちるのを見る**

Run: `npx jest --ci --watchAll=false --testPathPatterns=src/app/shared/special-trip-note/special-trip-note.util.spec.ts`
Expected: 新しい spec が FAIL

- [ ] **Step 3: 実装する**
  - `buildSpecialTripContext` の運休日の filter から `operationMode === 'replace'` を外し、ADR 参照のコメントを今の決まりに直す。`specials` の各要素に `replacedTripIds` を写す。
  - `describeSpecialTrip` を足す。

- [ ] **Step 4: spec を流して通るのを見る**（TZ なしと `TZ=UTC`）。`special-trip-note.service.spec.ts` も流す。
- [ ] **Step 5: コミット** `fix: :bug: 運用を足す臨時でも、運休させる列車に ◇ を付ける`

---

### Task 2: 運転日の行とダイアログ

**Files:**
- Modify: `src/app/pages/timetable/timetable-all-line/components/timetable-all-line-table/timetable-all-line-table.component.html`・`.ts`・`.spec.ts`
- Modify: `src/app/pages/timetable/timetable-all-line/timetable-all-line.component.ts`・`.html`（注記の受け渡しを外し、ダイアログを開く）
- Create: `src/app/pages/timetable/timetable-all-line/components/timetable-all-line-special-days-dialog/timetable-all-line-special-days-dialog.component.ts`（＋ `.spec.ts`）

**Interfaces:**
- Consumes: Task 1 の `describeSpecialTrip`・`SpecialTripDetail`
- Produces:
  - 表の部品: `readonly specialMarkSelect = output<{ tripId: string; tripNumber: string; mark: SpecialTripMark }>()`。`specialNotes` の input は消す。
  - ダイアログ: `MAT_DIALOG_DATA` に `{ tripNumber: string; detail: SpecialTripDetail }` を受ける。

- [ ] **Step 1: 失敗する spec を書く**
  - 表: thead の 4 つ目の行の見出しが「運転日」。`specialMarks` に `'special'` の列車の枠に ◆ のボタン（`aria-label` は「〈列車番号〉の運転日を見る」）、`'cancellable'` の枠に ◇ のボタン（「〈列車番号〉の運休日を見る」）。印の無い列車の枠にボタンが無い。ボタンを押すと `specialMarkSelect` が `{ tripId, tripNumber, mark }` で出る。列車番号の枠に `app-special-trip-mark` が無い。`app-special-trip-note` が無い。
  - ダイアログ: ◆ なら見出し「〈列車番号〉の運転日」、臨時の名前と日付が出る。◇ なら見出し「〈列車番号〉の運休日」で、entries が 2 件なら 2 組出る。`dates: ''` なら「運転日なし」。「閉じる」で閉じる。

- [ ] **Step 2: spec を流して落ちるのを見る**
- [ ] **Step 3: 実装する**
  - 表: 種別の行の後ろに thead の行を足す。見出しの枠は種別と同じ作りで top を `tw-top-[72px]`。列車の枠は印があれば枠いっぱいの `button`（中に `app-special-trip-mark` を置き、背景は透明・枠いっぱいを押せる）。始発駅の行を `tw-top-[96px]`、始発時刻の行を `96 + originNameRowHeight()` に変え、「72px = 24px × 3 段」のコメントを 4 段に直す。
  - ページ: `specialNotes` を外し、`specialMarkSelect` で `describeSpecialTrip` を呼び、null でなければダイアログを開く。ダイアログの開き方は `shared/confirm-dialog` の作りにそろえる。
  - 文言は見出し 2 つ（運転日・運休日）、ダイヤの名前の小見出し「ダイヤ」、日付の小見出し「運転日」/「運休日」、ボタン「閉じる」。
- [ ] **Step 4: spec を流して通るのを見る**（TZ なしと `TZ=UTC`）。全線時刻表の配下の spec と `special-trip-note` の spec、`src/app/design-*.spec.ts`・button-voice・design-link・design-heading の spec も流す。tsc（`npx tsc -p tsconfig.app.json --noEmit` と spec 用）・`npx ng lint`・触ったファイルの prettier も通す。
- [ ] **Step 5: 実物での確認はコントローラーが行う**（手元の DB に臨時の列車を入れて見る）。担当は spec と静的検査までで止める。
- [ ] **Step 6: コミット** `feat: :sparkles: 全線時刻表に運転日の行を足し、印を押すと運転日を出す`

---

### Task 3: ダイアログを暦の形にする（2026-12-24 ユーザーの指示で追加）

設計の「印のある枠を押すと、ダイアログを開く」の節が要件の原典。Task 2 のダイアログ（`timetable-all-line-special-days-dialog`）を作り直す。見本の画像は `/home/seapolis/Projects/sotetsu-lab-v3/.playwright-mcp/mock5-regular.png`（◇）・`mock6-special-1280.png`（◆・PC）・`mock6-special-393.png`（◆・393px）。ただし暦の曜日と色は見本でなく運用の記録の暦に揃える（月曜始まり・土日祝が赤）。

**Files:**
- Move: `src/app/pages/records/shared/holiday-names.util.ts`（＋ spec があれば）→ `src/app/core/utils/holiday-names.util.ts`。records の 2 か所の import を直す。
- Modify: `src/app/shared/special-trip-note/special-trip-note.util.ts`・spec
- Modify: ダイアログの部品と spec、`timetable-all-line.component.ts`・spec
- Modify: `src/app/shared/special-trip-note/special-trip-mark.component.ts`（aria-label）

**Interfaces:**
- `SpecialTripContext.specials` の要素に `operatingDates: readonly string[]`（`YYYY-MM-DD`）を足す。
- `SpecialTripDetailEntry` に `dateKeys: readonly string[]`（`YYYY-MM-DD`・昇順）を足す。`dates`（`formatDateRanges` の文字列）は残す。
- ダイアログの `MAT_DIALOG_DATA`: `{ tripNumber: string; tripClass: <表の種別のチップに渡している型>; origin: { stationName: string; time: string }; destination: { stationName: string; time: string }; detail: SpecialTripDetail; today: string }`。時刻は表の始発時刻・終着時刻と同じ文字列。`today` は `railwayDateKey()`。
- 暦の月の組み立ては純粋関数に分ける: `buildRunDayMonths(dateKeys: readonly string[]): string[]`（`YYYY-MM` の昇順・重複なし）と `initialMonthIndex(months: readonly string[], today: string): number`（今日の月以後で最初の月。無ければ最後の月）。置き場所はダイアログの隣の `utils/`。

- [ ] **Step 1: 失敗する spec を書く**
  - `buildRunDayMonths(['2026-04-04','2026-04-18','2026-05-02'])` → `['2026-04','2026-05']`。
  - `initialMonthIndex(['2026-04','2026-05'], '2026-12-24')` → `1`（今日以後に無いので最後）。`initialMonthIndex(['2026-11','2027-01','2027-03'], '2026-12-24')` → `1`。
  - ダイアログ: 1 行目に「◆ 運転日注意」（◇ なら「◇ 運転日注意」）。列車番号・種別・「かしわ台 439 → 横浜 515」が出る。運転日の日の枠に運転日の印（spec では class か data 属性で見分ける）、運休日の日に運休日の印。凡例は 1 つだけ。臨時ごとの行に日付の並び・「運転」か「運休」・名前。幅 600px 以上で 3 か月、狭いと 1 か月。月が多いと ‹ › で送れ、端では押せない。祝日の日が赤（`calendarDateService.findMany` をスタブして確かめる）。
  - 記号の aria-label: ◆「運転日の限られた列車」、◇「運休日のある列車」。
- [ ] **Step 2: spec を流して落ちるのを見る**
- [ ] **Step 3: 実装する**
  - 暦のマス・曜日の見出し・赤の色・月の見出しの作りは `records-operation-calendar` の html と class を写して揃える（新しい色を作らない。紺は `tw-bg-structure` などの既存の token、斜線は `repeating-linear-gradient` を scss か style で）。
  - 幅は `BreakpointObserver`（`(min-width: 600px)`）で決める。ダイアログの幅は中身に合わせ、`maxWidth: 'calc(100vw - 32px)'`。
  - 祝日は、表示している月の範囲を `calendarDateService.findMany` で取り、`buildHolidayNames` で引く。取れなかったら祝日の赤を付けないだけにする（ダイアログは開く）。
  - 文言は設計のとおり。説明の文を足さない。
- [ ] **Step 4: spec を流して通るのを見る**（TZ なしと `TZ=UTC`。records の spec も流す）。design-*.spec・button-voice・design-link・design-heading、tsc・ng lint・prettier も。
- [ ] **Step 5: コミット** `feat: :sparkles: 運転日注意のダイアログを月の暦で出す`
