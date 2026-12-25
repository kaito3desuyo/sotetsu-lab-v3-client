# 管理の画面を /admin にまとめる 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** editor と manager が使う画面の URL とソースを `/admin` の下にそろえ、ナビの「管理」から全部に 1 回で行けるようにする。

**Architecture:** `pages/admin/admin.route.ts` を新しく作り、`app.route.ts` の `admin` に `maintenanceGuard` と共通の `editorGuard` を付けて読み込む。既存の 5 つの画面はディレクトリごと `pages/admin/admin-*` に移して名前を付け替え、古い URL には matrix param と query param を引き継ぐ関数の `redirectTo` を置く。トップの「時刻表を投稿する」のカードは `/admin/timetable`（列車の追加）のページになる。

**Tech Stack:** Angular 22（standalone・SSR）・NgRx SignalStore・Angular Material・Tailwind（`tw-` 接頭辞）・Jest

**Spec:** `docs/superpowers/specs/2026-12-18-admin-section-design.md`

## Global Constraints

- 新しい URL: `/admin/timetable`・`/admin/timetable/add`・`/admin/timetable/copy`・`/admin/timetable/update`・`/admin/special-timetable`・`/admin/moderation`・`/admin/moderation/users/:userId`・`/admin/formation-modifications`。`/admin` そのものにはページを置かない。
- 移す先と名前（ディレクトリ・ファイル・クラス・セレクタ・ストア・ルート定数を同じ規則で付け替える）:
  - `pages/timetable/timetable-edit-form/` → `pages/admin/admin-timetable-edit-form/`（`TimetableEditForm*` → `AdminTimetableEditForm*`・`app-timetable-edit-form*` → `app-admin-timetable-edit-form*`）
  - `pages/timetable/timetable-special/` → `pages/admin/admin-special-timetable/`（`TimetableSpecial*` → `AdminSpecialTimetable*`）
  - `pages/moderation/moderation-recent/` → `pages/admin/admin-moderation/`（`ModerationRecent*` → `AdminModeration*`）
  - `pages/moderation/moderation-user/` → `pages/admin/admin-moderation-user/`（`ModerationUser*` → `AdminModerationUser*`）
  - `pages/moderation/utils/` → `pages/admin/utils/`
  - `pages/records/records-formation-edit/` → `pages/admin/admin-formation-modifications/`（`RecordsFormationEdit*` → `AdminFormationModifications*`）
  - `shared/timetable-post-card/` → `pages/admin/admin-timetable/`（`TimetablePostCardComponent` → `AdminTimetableComponent`）
- localforage のキー `'TimetableEditFormDraftStore'`（`withSettingsStorage` の `key`）は文字列のまま変えない。クラス名が変わってもこの値を残す。
- 画面の見た目と動きは変えない（変わるのは URL・ナビ・トップ・列車の追加のページだけ）。全線時刻表の列車ごとのボタンは残し、行き先だけ変える。
- 権限: `/admin/**` は editor と manager、`/admin/formation-modifications` は manager だけ。
- ナビの「管理」の並び: 投稿管理（`/admin/moderation`）・列車の追加（`/admin/timetable`）・臨時ダイヤ（`/admin/special-timetable`）・改造の記録（`/admin/formation-modifications`・manager だけ）。見出しと各行は、その人が開ける画面だけ出す。
- ガードの通知: `editorGuard` は「管理の画面を開く権限がありません」、`managerGuard` は「この画面を開く権限がありません」。
- `app.routes.server.ts`: 管理の行は `admin/**`（`RenderMode.Client`・`NO_STORE`）1 行にまとめ、古い URL の行も `RenderMode.Client`・`NO_STORE` で残す。サーバーから 30x は返さない。
- client の jest は全体を流さない。`npx jest --testPathPatterns=<変えたファイルの spec>` で関係する spec だけ流す。`npm install` はしない。
- コミットは `-F` でメッセージを渡し、GPG 署名のためサンドボックスの外で行う。末尾に `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`。
- 画面の文言は `docs/style-profile.md` の文体。

## Review Focus

1. 古い URL に matrix param が付いたまま開かれる（`/timetable/update;calendar_id=…;trip_block_id=…`）→ 新しい URL に全部の値が残って着く。Task 2 の spec で押さえる。
2. ログインしていない人が古い URL を開く → 転送のあと `editorGuard` が `return_to=/admin/...`（新しい URL）付きで /login へ送る。Task 3 の spec で押さえる。
3. 移したあとの画面の中のリンク（投稿者ページの「戻る」、過去の運用情報の投稿者リンク、臨時ダイヤの ⋮、全線時刻表の編集・コピー、編成の記録の「改造の記録を編集」）が古い URL を指したまま残る → Task 7 の grep で 0 件にする。
4. 名前の付け替えで下書きのキーが変わる → Task 4 の spec でキーの文字列を確かめる。
5. viewer・reporter・ゲストに「管理」の見出しが出る → Task 7 の sidenav の spec で押さえる。

---

### Task 1: 共通のガード

**Files:**
- Create: `src/app/core/guards/role.guard.ts`・`role.guard.spec.ts`
- Modify: `src/app/core/guards/manager.guard.ts`（`createRoleGuard` で作り直す）・`manager.guard.spec.ts`
- Delete: `src/app/core/guards/timetable-edit.guard.ts`（と spec）・`src/app/pages/moderation/guards/`（Task 3 で使う所を差し替えるまで残し、Task 3 で消す）

**Interfaces:**
- Produces: `createRoleGuard(options: { allow: (user: InstanceType<typeof UserState>) => boolean; deniedMessage: string }): CanActivateFn`、`editorGuard: CanActivateFn`（`userState.canEditTimetable()` で通す）、`managerGuard: CanActivateFn`（`userState.isManager()`）。どちらも `core/guards/role.guard.ts` から export し、`manager.guard.ts` は `managerGuard` の再 export だけにするか消して import 先を直す。

- [ ] **Step 1: spec を書く。** 今の `manager.guard.spec.ts` の 5 つのテスト（ゲストは `return_to` 付きで /login・取得失敗はゲスト扱い・権限が無ければ案内を出して /・通す人は通す・直接開いた直後でも取ってから判定）を、`editorGuard`（reporter を断り editor と manager を通す）と `managerGuard`（editor を断り manager を通す）の両方で書く。断るときの通知は Global Constraints の文で確かめる。
- [ ] **Step 2: 流して落ちることを確かめる。** `npx jest --testPathPatterns=src/app/core/guards/role.guard.spec.ts` → `role.guard` が無くて FAIL。
- [ ] **Step 3: `createRoleGuard` と 2 つのガードを書く。** 中身は今の `manager.guard.ts` と同じ流れ（`TokenState`・`UserState` を `ROUTE_CHECK_MAX_AGE_MS` で取る → `allow` → ゲストは `/login` に `return_to: safeReturnTo(state.url)` → それ以外は通知して `/`）。
- [ ] **Step 4: 流して通す。** 同じコマンドで PASS。`timetableEditGuard` を使っている `timetable.route.ts` は Task 4・5 で消えるので、ここでは import 先だけ `editorGuard` に替えてビルドを通す。
- [ ] **Step 5: コミット。** `refactor: :recycle: 権限のガードを 1 つの作りにまとめる`

### Task 2: 古い URL を送る関数

**Files:**
- Create: `src/app/core/routing/legacy-redirect.ts`・`legacy-redirect.spec.ts`

**Interfaces:**
- Produces: `legacyRedirect(commands: (params: Params) => unknown[]): RedirectFunction`。`inject(Router).createUrlTree([...commands(params)], { queryParams, fragment })` を返す。matrix param は `params` に入っているので、`commands` が最後に付ける。

- [ ] **Step 1: spec を書く。** `provideRouter` に `{ path: 'old', redirectTo: legacyRedirect((p) => ['/new', p]) }`・`{ path: 'old/:id', redirectTo: legacyRedirect(({ id, ...rest }) => ['/new/x', id, rest]) }`・`{ path: 'new', component: Dummy }`・`{ path: 'new/x/:id', component: Dummy }` を置き、`router.navigateByUrl` のあとの `router.url` で確かめる。
  - `/old;calendar_id=c1;trip_direction=1` → `/new;calendar_id=c1;trip_direction=1`
  - `/old;calendar_id=c1;trip_block_id=b1` → `/new;calendar_id=c1;trip_block_id=b1`
  - `/old?formation=4114` → `/new?formation=4114`
  - `/old/abc` → `/new/x/abc`
- [ ] **Step 2: 落ちることを確かめる。** `npx jest --testPathPatterns=src/app/core/routing/legacy-redirect.spec.ts` → FAIL。
- [ ] **Step 3: `legacyRedirect` を書く。**
- [ ] **Step 4: 通す。** 同じコマンドで PASS。
- [ ] **Step 5: コミット。** `feat: :sparkles: 古い URL を値ごと新しい URL へ送る関数を足す`

### Task 3: /admin の土台と投稿管理を移す

**Files:**
- Create: `src/app/pages/admin/admin.route.ts`・`admin.route.spec.ts`
- Move: `pages/moderation/moderation-recent/` → `pages/admin/admin-moderation/`、`moderation-user/` → `admin-moderation-user/`、`utils/` → `pages/admin/utils/`（`git mv` のあと名前を付け替える）
- Delete: `pages/moderation/moderation.route.ts`・`pages/moderation/guards/`
- Modify: `src/app/app.route.ts`（`admin` を足し、`moderation` を転送に替える）・`app.route.spec.ts`

**Interfaces:**
- Consumes: `editorGuard`（Task 1）・`legacyRedirect`（Task 2）
- Produces: `ADMIN_ROUTES: Routes`。親 `{ path: '', canActivate: [editorGuard], runGuardsAndResolvers: 'always', children: [...] }`。子は `moderation/users/:userId`・`moderation` をこの Task で足し、Task 4〜6 がほかの子を足す。`app.route.ts` の `admin` は今の `moderation` と同じく `canActivate: [maintenanceGuard]`。

- [ ] **Step 1: spec を書く。** `admin.route.spec.ts` で、ゲストが `/moderation` を開くと `/login?return_to=%2Fadmin%2Fmoderation` に、`/moderation/users/u1` は `/admin/moderation/users/u1` に着くこと、reporter が `/admin/moderation` を開くと `/` に戻ること。
- [ ] **Step 2: 落ちることを確かめる。**
- [ ] **Step 3: 移して付け替える。** `app.route.ts` の `moderation` は `children: [{ path: 'users/:userId', redirectTo: legacyRedirect(({ userId, ...rest }) => ['/admin/moderation/users', userId, rest]) }, { path: '', pathMatch: 'full', redirectTo: legacyRedirect((p) => ['/admin/moderation', p]) }]` の形にする。投稿管理の画面の中の `'/moderation'` へのリンクと、`operation-past-time-table.component.ts` の `['/moderation/users', userId]` を新しい URL にする。
- [ ] **Step 4: 通す。** `admin.route.spec.ts`・`app.route.spec.ts`・移した 2 画面の spec・`operation-past-time-table.component.spec.ts` を流して PASS。
- [ ] **Step 5: コミット。** `refactor: :truck: 投稿管理を /admin/moderation に移す`

### Task 4: 列車の入力を移す

**Files:**
- Move: `pages/timetable/timetable-edit-form/` → `pages/admin/admin-timetable-edit-form/`
- Modify: `pages/admin/admin.route.ts`（子 `timetable/add`・`timetable/copy`・`timetable/update`）、`pages/timetable/timetable.route.ts`（`add`・`copy`・`update` を転送に）、`timetable-all-line.component.ts`（編集・コピーの遷移先）、`timetable-special.component.ts`（⋮ の追加の遷移先。Task 5 で移す前でもここで直す）

**Interfaces:**
- Produces: `ADMIN_TIMETABLE_EDIT_FORM_ADD_ROUTES`・`_COPY_ROUTES`・`_UPDATE_ROUTES`、`AdminTimetableEditFormComponent`、`AdminTimetableEditFormDraftStore`（`key: 'TimetableEditFormDraftStore'` のまま）

- [ ] **Step 1: spec を足す。** 下書きのストアの spec に、`withSettingsStorage` に渡すキーが `'TimetableEditFormDraftStore'` であること（`DeviceStorage` に書かれたキーで確かめる）。`admin.route.spec.ts` に、`/timetable/update;calendar_id=c1;trip_block_id=b1` が `/admin/timetable/update;calendar_id=c1;trip_block_id=b1` に着くこと（add と copy も 1 本ずつ）。
- [ ] **Step 2: 落ちることを確かめる。**
- [ ] **Step 3: 移して付け替え、遷移先を `['/admin/timetable', 'add' | 'copy' | 'update', {...}]` にする。** `timetable.route.ts` の 3 つは `{ path: 'add', redirectTo: legacyRedirect((p) => ['/admin/timetable/add', p]) }` の形。
- [ ] **Step 4: 通す。** 移した画面の spec 全部・`timetable-all-line`・`timetable-special` の spec・`admin.route.spec.ts` を流して PASS。
- [ ] **Step 5: コミット。** `refactor: :truck: 列車の入力を /admin/timetable に移す`

### Task 5: 臨時ダイヤを移す

**Files:**
- Move: `pages/timetable/timetable-special/` → `pages/admin/admin-special-timetable/`
- Modify: `admin.route.ts`（子 `special-timetable`）、`timetable.route.ts`（`special` を転送に）

**Interfaces:**
- Produces: `ADMIN_SPECIAL_TIMETABLE_ROUTES`・`AdminSpecialTimetableComponent`

- [ ] **Step 1: spec を足す。** `/timetable/special` → `/admin/special-timetable`。
- [ ] **Step 2〜4:** 落ちる → 移して付け替える → 移した画面の spec と `admin.route.spec.ts` で PASS。
- [ ] **Step 5: コミット。** `refactor: :truck: 臨時ダイヤの管理を /admin/special-timetable に移す`

### Task 6: 改造の記録を移す

**Files:**
- Move: `pages/records/records-formation-edit/` → `pages/admin/admin-formation-modifications/`
- Modify: `admin.route.ts`（子 `formation-modifications` に `canActivate: [managerGuard]`）、`pages/records/records.route.ts`（`formation/edit` を転送に）、`records-formation-info.component.ts`（ボタンの遷移先）と spec

**Interfaces:**
- Produces: `ADMIN_FORMATION_MODIFICATIONS_ROUTES`・`AdminFormationModificationsComponent`

- [ ] **Step 1: spec を足す。** 今の画面が受けている query param 付きで `/records/formation/edit?…` → `/admin/formation-modifications?…`（値は今の `records-formation-info` が付けているものを使う）。editor が `/admin/formation-modifications` を開くと「この画面を開く権限がありません」が出て `/` に戻ること。
- [ ] **Step 2〜4:** 落ちる → 移して付け替える → 移した画面・`records-formation-info`・`records.route.spec.ts`・`admin.route.spec.ts` で PASS。
- [ ] **Step 5: コミット。** `refactor: :truck: 改造の記録の編集を /admin/formation-modifications に移す`

### Task 7: 列車の追加のページ・ナビ・トップ・周りの直し

**Files:**
- Move: `shared/timetable-post-card/` → `pages/admin/admin-timetable/`（ページにする。`admin-timetable.route.ts` を足し、title は「列車の追加」）
- Modify: `admin.route.ts`（子 `timetable`。`timetable/add` などより後ろに `pathMatch: 'full'` で置く）、`dashboard-collapsible-cards.component.{html,ts,spec}`（「時刻表を投稿する」のパネルを外す）、`layout/components/sidenav/sidenav.component.{html,ts,spec}`、`layout/page-help/page-help.ts`・spec、`pages/guide/guide.component.html`、`app.routes.server.ts`、`group-names.spec.ts`・`button-voice.spec.ts` など古いパスや部品名を持つ spec

**Interfaces:**
- Consumes: Task 3〜6 の URL
- Produces: `ADMIN_TIMETABLE_ROUTES`・`AdminTimetableComponent`

- [ ] **Step 1: spec を書く。**
  - `admin-timetable.component.spec.ts`: ダイヤの選択肢に定期ダイヤと臨時ダイヤの両方が出る（`mat-optgroup` の「定期ダイヤ」「臨時ダイヤ」に分ける）。臨時ダイヤと「下り」を選んで進むと `['/admin/timetable', 'add', { calendar_id: <臨時の id>, trip_direction: 1 }]` に遷移する。権限の案内とログインの入口は無い。
  - `sidenav.component.spec.ts`: editor には「管理」の下に 投稿管理・列車の追加・臨時ダイヤ の 3 行、manager には改造の記録を足した 4 行、reporter・viewer・ゲストには「管理」の見出しが無い。各行の `href` が Global Constraints の URL。
  - `dashboard-collapsible-cards` の spec: 「時刻表を投稿する」のパネルが無い。
  - `page-help.spec.ts`: 新しい URL で今と同じヘルプが出る。
- [ ] **Step 2: 落ちることを確かめる。**
- [ ] **Step 3: 作る。** 臨時ダイヤは、まず手元の API で `CalendarListState.fetch()` の結果に入るかを見て、入らなければ `CalendarService.findManySpecial` で取って足す。`app.routes.server.ts` は Global Constraints のとおり。使い方の `/timetable/special` へのリンクと、トップの「時刻表を投稿する」に触れた文を直す。直した画面の文言は `natural-japanese` と `yomiyasu` で推敲する。
- [ ] **Step 4: 古い URL が残っていないことを確かめる。** `git grep -n -E "'/(moderation|timetable/(add|copy|update|special)|records/formation/edit)|'(add|copy|update|special)'" -- src/app` の結果が、転送の行と `ETimetableEditFormMode` の値と spec の転送の確かめだけになる。
- [ ] **Step 5: 通す。** この Task で変えたファイルの spec を流して PASS。続けて `npm run lint` と `npm run build:prod` が通る。
- [ ] **Step 6: 手元で確かめる。** `ng serve`（サンドボックスの外・proxy は localhost:3011）で editor と manager のテスト利用者でログインし、ナビの 4 行・列車の追加（定期と臨時）・コピー・更新・臨時ダイヤ・投稿管理・投稿者ページ・改造の記録を開く。下書きが前と同じく戻ること、古い URL のブックマーク 7 つが新しい URL に着くことを見る。スクリーンショットをユーザーに送る。
- [ ] **Step 7: コミット。** `feat: :sparkles: 管理の画面をナビの「管理」にまとめ、列車の追加のページを作る`
