# 運用番号をダイヤの見出し付きのマルチセレクトで選ぶ Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 列車の編集画面の運用番号の欄を、ダイヤごとの見出しで選択肢を分けたマルチセレクトにし、`operation_calendar_id` と全線時刻表の割り当て中の表示を無くす。

**Architecture:** 編集画面のサービスが、開いたダイヤから「運用の選択肢のまとまり」（`OperationOptionGroup[]`）を組んでストアに置く。フォームは運番を 1 つ（`operationId`）でなく配列（`operationIds`）と、運番ごとの「次の運用」（`nextByOperationId`）で持ち、保存のときに区間（trip_operation_lists）へ組み直す。api は変えない（送られなかった区間は消えるので、選択肢に無い運番の区間は今と同じく送り返す）。

**Tech Stack:** Angular 22・Angular Material（mat-select multiple・mat-optgroup）・NgRx SignalStore・Jest

**Spec:** `docs/superpowers/specs/2026-12-24-edit-form-operations-per-calendar-design.md`

## Global Constraints

- api は変えない。
- 運番は複数選べる。数の上限も、ダイヤごとに 1 つという縛りも置かない。
- 運番 `'100'` は選択肢に出さない（今と同じ）。並びは `generateOperationSortNumber` の順（今と同じ）。
- 臨時の見出しは、運転日が今日（`railwayDateKey()`・4 時区切り）以後に残る臨時と、その列車にすでに運番を付けている臨時だけを既定で出す。残りは「ほかの臨時ダイヤも出す」で出す。
- 新しく選んだ運番の区間は、列車の始発から終着まで。すでにある運番の区間（途中で交代する区間・同じ運番の重なり）は、id・区間・行の数を変えずに送り返す。選択を外した運番の区間だけ消す。
- 「次の運用」は選んだ運番ごと。候補はその運番のダイヤの運用から探す。区間が 2 つ以上ある運番は「次の運用」を変えない。
- `operation_calendar_id` は URL から無くす。古い URL に付いていても無視する（エラーにしない）。
- 画面の文言は `docs/style-profile.md` に合わせ、新しい文言は natural-japanese と yomiyasu で推敲する。
- 灰の文字は `tw-text-muted`（`tw-text-grey-*` は `design-text-color.spec.ts` が落とす）。
- client の jest は全体を流さない。関係する spec を `npx jest --ci --watchAll=false --testPathPatterns=…` で、TZ なしと `TZ=UTC` の両方で流す。最後のタスクでは `src/app/design-*.spec.ts`・`button-voice`・`design-link`・`design-heading` も流す。jest はサンドボックスの外で流す。
- コミットは GPG 署名・サンドボックスの外・メッセージは `.context/` のファイルから `-F`。形式は Conventional Commits＋絵文字・日本語。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`。

## Review Focus

1. 途中で交代する運番（区間が始発〜終着でない）を持つ列車を開き、何も変えずに保存する → 区間の id・駅・次の運用がそのまま送られる（Task 2 の spec）。
2. 同じ運番が 2 行ある列車（本番の 63K）を開いて保存する → 2 行のまま送られる（Task 2 の spec）。
3. 運休日つきのダイヤの列車を開く → 親の定期の見出しに今の運番が選ばれて出る。運番が選択肢から消えて保存で落ちることがない（Task 1 の spec）。
4. 選択肢に無いダイヤの運番が付いた列車（例: 見出しに出ない過去の臨時の運番が付いている）→ その臨時は既定で見出しに出る。出なくても区間は送り返される（Task 1・2 の spec）。
5. 古い `operation_calendar_id` 付きの URL と、古い下書き（`operationCalendarId` 付き）で開く → エラーにならず、同じ画面になる（Task 4 の spec）。

---

### Task 1: 運用の選択肢のまとまりを組む

**Files:**
- Create: `src/app/pages/admin/admin-timetable-edit-form/utils/operation-option-groups.util.ts`
- Test: `src/app/pages/admin/admin-timetable-edit-form/utils/operation-option-groups.util.spec.ts`
- Modify: `src/app/pages/admin/admin-timetable-edit-form/services/admin-timetable-edit-form.service.ts`（`fetchOperations`）
- Modify: `src/app/pages/admin/admin-timetable-edit-form/stores/admin-timetable-edit-form.store.ts`（`operationGroups` を足す）
- Test: `src/app/pages/admin/admin-timetable-edit-form/services/admin-timetable-edit-form.service.spec.ts`

**Interfaces:**
- Produces:
  ```ts
  export interface OperationOptionGroup {
      calendarId: string;
      /** 見出しの文言。定期・運休日つきの親はダイヤ名、臨時は「<ダイヤ名>の日」 */
      label: string;
      kind: 'regular' | 'special';
      /** 臨時だけ。'yyyy-MM-dd' の昇順 */
      operatingDates: string[];
      operations: OperationDetailsDto[]; // '100' を除き、generateOperationSortNumber の順
  }
  export function isGroupShownByDefault(
      group: OperationOptionGroup,
      today: string,            // railwayDateKey()
      selectedOperationIds: ReadonlySet<string>,
  ): boolean;
  ```
  ストア: `operationGroups: OperationOptionGroup[]`（`setOperationGroups(groups)`）。既存の `operations`（全まとまりの運用を平らにしたもの）と `editableOperationIds`（同じく全部の id）は残し、`setOperationGroups` が一緒に入れる。

- [ ] **Step 1: `isGroupShownByDefault` の spec を書く**
  - 定期は常に true。
  - 臨時で `operatingDates` に `today` 以後の日がある → true。
  - 臨時で運転日が全部過去・選んだ運番がその臨時の運用に無い → false。
  - 臨時で運転日が全部過去でも、`selectedOperationIds` にその臨時の運用がある → true。
- [ ] **Step 2: `fetchOperations` の spec を書く（サービス）。まとまりの組み方**
  - 開いたダイヤが定期（`findOne` が `kind: 'regular'`）→ 先頭にその定期。続けて `findManySpecial({ parentCalendarId })` の臨時のうち `operationMode` が `'none'` でなく、運用が 1 つ以上あるものを、最初の運転日の順に。
  - 運休日つき（`kind: 'cancellable'`）→ 親ごとに定期のまとまりと、その親の臨時のまとまり。開いたダイヤ自身のまとまりは作らない。
  - 臨時（`kind: 'special'`）→ 臨時自身。`operationMode` が `'replace'` でなければ続けて親の定期。親の臨時のまとまりは作らない。
  - 同じ運用が 2 つのまとまりに出ない（先に出たほうに残す）。
- [ ] **Step 3: 流して落ちることを確かめる**
  Run: `npx jest --ci --watchAll=false --testPathPatterns='operation-option-groups' 'admin-timetable-edit-form.service'`
- [ ] **Step 4: 実装する。** ダイヤの種別は `calendarService.findOne` の `kind`・`parentCalendarIds` から読む（今の `toSpecialCalendar` の応答と同じ取得）。`operation_calendar_id` による分岐はこのタスクで消す。
- [ ] **Step 5: 流して通す（TZ なしと `TZ=UTC`）**
- [ ] **Step 6: コミット** `feat: :sparkles: 編集画面の運用の選択肢をダイヤごとのまとまりで組む`

### Task 2: フォームを運番の配列で持ち、保存で区間に組み直す

**Files:**
- Modify: `src/app/pages/admin/admin-timetable-edit-form/utils/admin-timetable-edit-form-trip-form.util.ts`
- Modify: `src/app/pages/admin/admin-timetable-edit-form/utils/admin-timetable-edit-form-to-trip-dtos.util.ts`
- Modify: `src/app/pages/admin/admin-timetable-edit-form/interfaces/admin-timetable-edit-form.interface.ts`
- Modify: `src/app/pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-trips/admin-timetable-edit-form-trips.component.ts`（下書きの戻しと `#editableOperationIdSet`）
- Test: 上の 2 つの util の spec と trips の spec

**Interfaces:**
- Consumes: Task 1 の `editableOperationIds`（全まとまりの運用 id）
- Produces: フォームのコントロール
  - `operationIds: FormControl<string[]>`（今の `operationId` を置き換える。選択肢にある運番だけを入れる）
  - `nextByOperationId: FormControl<Record<string, string | null>>`（今の `nextTripOperationListId` を置き換える。区間が 1 つの運番だけ入れる）
  - `tripOperationLists`（元の区間・表示しない）は今のまま残す。`editable` の印も今のまま。

- [ ] **Step 1: 組み直しの spec を書く（to-trip-dtos）**
  - 運番 1 本の列車で何も変えない → 区間は今と同じ（id・駅・次の運用）。
  - `operationIds` に 1 本足す → 足した運番の区間が始発駅〜終着駅で 1 行増える。`nextByOperationId[足した運番]` があればそれが `nextTripOperationListId`。
  - 途中で交代する区間（始発〜終着でない）を持つ運番は、選んだままなら id・駅・次の運用を変えずに送る。
  - 同じ運番の区間が 2 行 → 選んだままなら 2 行とも変えずに送る（Review Focus 2）。
  - 選択を外した運番の区間は送らない。
  - 選択肢に無い運番の区間（`editable: false`）は今と同じく送る（Review Focus 4）。
  - 区間が 1 つの運番は、`nextByOperationId` の値でその区間の `nextTripOperationListId` を上書きする。区間が 2 つ以上の運番は上書きしない。
- [ ] **Step 2: フォームを作る spec を書く（trip-form）**
  - UPDATE で、元の区間の運番のうち選択肢にあるものが `operationIds` に入る（重なりは 1 つにまとめて入れる。区間はまとめない）。
  - `nextByOperationId` は、区間が 1 つの運番だけ、その区間の `nextTripOperationListId` で入る。
  - `operationIds` は disabled にしない（今の「区間が複数なら変えない」は無くす）。
- [ ] **Step 3: 流して落ちることを確かめる**
- [ ] **Step 4: 実装する。** 下書き（`draft.tripOperationLists`）を戻すときの「扱える区間の組が変わったら次の運用を付け直す」も、運番ごとの `nextByOperationId` で同じ考え方にする。
- [ ] **Step 5: 流して通す（`admin-timetable-edit-form` 一式を TZ なしと `TZ=UTC`）**
- [ ] **Step 6: コミット** `feat: :sparkles: 編集画面の運番を複数持てるようにし、保存で区間を組み直す`

### Task 3: 運用番号のマルチセレクトと、運番ごとの「次の運用」

**Files:**
- Modify: `src/app/pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-grid/admin-timetable-edit-form-grid.component.{ts,html}`
- Modify: `src/app/pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-next-segment/admin-timetable-edit-form-next-segment.component.ts`
- Modify: `src/app/pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-trips/admin-timetable-edit-form-trips.component.html`（入力の受け渡し）
- Test: grid と next-segment の spec

**Interfaces:**
- Consumes: Task 1 の `OperationOptionGroup[]` と `isGroupShownByDefault`、Task 2 の `operationIds`・`nextByOperationId`
- Produces: grid の入力 `operationGroups = input<OperationOptionGroup[]>([])`。next-segment の入力は `operationId: string`（必須）・`calendarId: string`（必須・候補を探すダイヤ）・`stationId`・`arrivalTime`。`operationCalendarId` の入力は消す。

- [ ] **Step 1: spec を書く（grid）**
  - `mat-select` が `multiple` で、まとまりごとに `mat-optgroup`（`label` は `group.label`）が出る。
  - 既定で出ない臨時のまとまりは出ず、「ほかの臨時ダイヤも出す（N）」のボタンが欄の下に出る。押すと全部出る。出ないまとまりが無ければボタンは出ない。
  - 閉じた欄の表示（`mat-select-trigger`）は、選んだ運番を選択肢の並びの順に「・」でつなぐ。括弧は添えない（臨時の運番は「16K(変)」のように名前で見分けられる）。例「54・16K(変)」。
  - 選んだ運番の中に同じ運番号が 2 つ以上あるとき（別の臨時ダイヤの「12K(変)」など）だけ、その運番の後ろにダイヤの直近の運転日を「（M/D）」で添える。直近の運転日は、今日（`railwayDateKey()`）以後で最も早い運転日。今日以後に無ければ、過去で最も遅い運転日。定期の運番には添えない。例「12K(変)（3/18）・12K(変)（4/4）」。
  - 「次の運用」の行は、選んだ運番のうち区間が 0 か 1 の運番ごとに、セルの中に縦に並べる。各欄の `mat-label` は「次の運用（54）」。区間が 2 つ以上の運番には出さない。
  - 「区間が複数あるため、ここでは変更できません」のヒントは消す。
- [ ] **Step 2: spec を書く（next-segment）**
  - 候補は `findManyNextSegmentCandidates({ calendarId: <入力の calendarId>, … })` で引く。
  - 選んだ値は `nextByOperationId[operationId]` に入る。ほかの運番の値は変えない。
  - 新しく選んだ運番（区間がまだ無い）は、終着駅と到着時刻で候補を探す。途中で交代する区間を持つ運番は、その区間の終わりの駅と、その駅の到着時刻で探す。
- [ ] **Step 3: 流して落ちることを確かめる**
- [ ] **Step 4: 実装する。** 選択肢の一覧は `panelWidth` を指定し、393px と 1280px のどちらでも臨時ダイヤの名前が 2 行以内に収まる幅にする（1280px で今は 3 行に折り返す）。運番が属するダイヤは `operationGroups` から引く。
- [ ] **Step 5: 流して通す（TZ なしと `TZ=UTC`）**
- [ ] **Step 6: 手元の画面で確かめる。** 手元の api と ng serve（4201）で土休日ダイヤの列車を開き、393px と 1280px で、選択肢の見出し・閉じた欄の表示・「次の運用（…）」の欄が、はみ出さずに出ることを見る。撮った画像の場所を報告に書く。
- [ ] **Step 7: コミット** `feat: :sparkles: 運用番号をダイヤの見出し付きのマルチセレクトにし、次の運用を運番ごとに選ぶ`

### Task 4: `operation_calendar_id` と割り当て中の表示を外す

**Files:**
- Modify: `src/app/pages/admin/admin-timetable-edit-form/admin-timetable-edit-form.component.{ts,html}`・`stores/admin-timetable-edit-form.store.ts`（`operationCalendarId` と `setOperationCalendarId` を消す）
- Modify: `src/app/pages/admin/admin-timetable-edit-form/stores/admin-timetable-edit-form-draft.store.ts`（照合から `operationCalendarId` を外す。型の欄は古い下書きを読むため optional のまま残してよい）
- Modify: `src/app/shared/trip-edit/trip-edit-commands.ts`（`operation_calendar_id` を付けない。使わなくなった引数は消し、呼び出し元の `admin-trips.component.ts`・`trip-label.component.ts` を直す）
- Modify: `src/app/pages/timetable/timetable-all-line/timetable-all-line.component.{ts,html}`・`stores/timetable-all-line.store.ts`・`components/timetable-all-line-table/timetable-all-line-table.component.ts`（割り当て中の案内・「やめる」・`assigningCalendarId`・`operation_calendar_id` の読み取りを消す。編集ボタンは `editTripCommands` と同じ行き先にする）
- Modify: `src/app/pages/admin/admin-special-timetable/admin-special-timetable.component.{ts,html}`（⋮ の「運用を割り当てる」と `assignOperations` を消す。区切り線のまとまりが空にならないようにする）
- Test: 上のそれぞれの spec（`operation_calendar_id` を期待している spec は、付かないことを確かめる形に直す）

- [ ] **Step 1: spec を直す・足す**
  - 編集画面を `operation_calendar_id=X` 付きで開いても、付けずに開いたときと同じ選択肢が出る（Review Focus 5）。
  - 下書きに `operationCalendarId: 'special-1'` があっても、ほかが合えば戻せる。
  - `editTripCommands` は、運休日つきの列車でも `operation_calendar_id` を付けない。
  - 全線時刻表を `operation_calendar_id` 付きで開いても、割り当て中の案内が出ない。
  - 臨時ダイヤのメニューに「運用を割り当てる」が無い。
- [ ] **Step 2: 流して落ちることを確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 流して通す。** `admin-timetable-edit-form`・`trip-edit`・`trip-label`・`admin-trips`・`timetable-all-line`・`admin-special-timetable`・`page-help`・`guide` を TZ なしと `TZ=UTC`。
- [ ] **Step 5: コミット** `refactor: :recycle: 運用のダイヤの目印と全線時刻表の割り当て中の表示を外す`

### Task 5: 文言・ヘルプ・ADR と、見た目の規則の spec

**Files:**
- Modify: 使い方のページ（`guide.component.html`）とヘルプ（`page-help.ts`）の、全線時刻表で運用を割り当てる説明があれば、編集画面の運用番号の欄で選ぶ説明に直す（`grep -rn "割り当て" src/app/pages/guide src/app/core` で探す）
- Create: `docs/adr/0032-edit-form-operations-multi-select.md`（なぜ・決めたこと・`operation_calendar_id` を無くしたこと。spec の「決めたこと」を元にする）

- [ ] **Step 1: 文言を直し、natural-japanese（quick・文体プロファイル `docs/style-profile.md`）と yomiyasu で推敲する**
- [ ] **Step 2: ADR を書く**（natural-japanese の lint を通す）
- [ ] **Step 3: 見た目の規則の spec を流す。** `src/app/design-*.spec.ts`（全部）・`button-voice`・`design-link`・`design-heading`・`page-help`・`guide` を TZ なしと `TZ=UTC`。`tsc`（app と spec）・`ng lint`・変えたファイルの prettier も通す。
- [ ] **Step 4: コミット**（docs と ADR は `docs: :memo: …`）
