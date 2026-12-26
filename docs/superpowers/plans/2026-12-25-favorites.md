# お気に入り（M15 ①）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 編成と運番をお気に入りに入れると、トップに今日入っている運番・編成が出る。

**Architecture:** お気に入りは `global-states/` の SignalStore に持ち、`withSettingsStorage` で端末に保存する。時刻表の 2 ページの見出しに星のボタンを置く。トップは、お気に入りの番号だけを時刻断面の API（`findManyTimeCrossSectionsByFormationNumbers`・`findManyTimeCrossSectionsByOperationNumbers`）に渡し、純粋関数で行に組んで出す。api は変えない。

**Tech Stack:** Angular 22・@ngrx/signals・Angular Material・Tailwind（`tw-`）・Jest

**Spec:** `docs/superpowers/specs/2026-12-25-favorites-design.md`

## Global Constraints

- 中身は端末に保存する。localforage には `DeviceStorage` を通してだけ触る（`withSettingsStorage` が使う）。
- api には手を入れない。
- 「?」はリアルタイム運用と同じ決まり: 最後の目撃が今日（4 時区切り）でない、または `sightedAsOperation` がある、なら推定。
- 上限は 10 件。入れた順に並べる。
- 編成の行は `['/timetable', 'formation', { formation_number }]`、運番の行は `operationTimetableLink(n, 'today')` へ移る。
- 画面の文言は `docs/style-profile.md` の文体で書き、natural-japanese と yomiyasu で推敲する。
- Tailwind は `tw-` を付ける。border は `tw-border-solid` を添える。灰の字は `tw-text-muted`。カードは隣と同じ `tw-rounded-card tw-bg-white tw-p-4`。
- コンポーネントは OnPush・standalone・`inject()`・private は `#`。
- jest は `npx jest --testPathPatterns=<file>` でファイルごとに流す（全体は流さない）。`TZ=UTC` でも流す。

## Review Focus

1. SSR: トップの HTML は CDN に 1 時間置かれる。サーバーで描いた HTML にお気に入りが焼き込まれない（サーバーでは取得しない・お気に入りのカードを描かない）。→ Task 4 の試験
2. 保存の読み込み前: `settingsReady` が false のあいだに空として扱い、「空のときの案内」を一瞬出したり、空で保存を上書きしたりしない。→ Task 1・Task 4 の試験
3. 時刻断面の API が失敗しても、トップのほかのカードと圏外用の保存（`saveOfflineSnapshot`）に響かない。→ Task 3 の試験
4. 同じ番号を 2 回入れない。前後の空白は落とす。11 件目は入れずに知らせる。→ Task 1 の試験
5. API の結果にその番号が無い（運用が無い・編成が無い）ときは「今日はまだ目撃なし」で出し、落ちない。→ Task 3 の試験

## 決めたこと（Ruling）

- Ruling: spec の図の「07:12 海老名で目撃（2 件）」の駅と件数は出さない — 時刻断面の DTO（`OperationSightingDetailsDto`）に駅も今日の件数も無く、出すには API か取得を足すことになるため。最後の目撃が今日なら「07:12 に目撃」だけを出す — 外れなら、②の設計のときに API を足して足す。
- Ruling: トップのお気に入りのカードは、左の列の先頭（今日の状況のカードの上）に置く — 自分で選んだものが最初に見えるほうが常連に効くため — 外れなら置き場を 1 行動かすだけ。→ 2026-12-26 にユーザーの指示で、今日の状況のカードの下（タイルの上）へ一段下げた。

---

### Task 1: お気に入りのストア

**Files:**
- Create: `src/app/global-states/favorites.state.ts`
- Test: `src/app/global-states/favorites.state.spec.ts`

**Interfaces:**
- Produces:
  - `export type FavoriteKind = 'formation' | 'operation';`
  - `export interface FavoriteItem { kind: FavoriteKind; number: string; }`
  - `export const MAX_FAVORITES = 10;`
  - `export const FavoritesState`（`signalStore({ providedIn: 'root' }, withState({ items: [] as FavoriteItem[] }), …)`）
    - `items(): FavoriteItem[]`・`settingsReady(): boolean`（`withSettingsStorage` から）
    - `has(kind: FavoriteKind, number: string): boolean`
    - `toggle(item: FavoriteItem): 'added' | 'removed' | 'full' | 'ignored'`（空の番号は何もせず `'ignored'`）
    - `remove(item: FavoriteItem): void`
  - `withSettingsStorage({ key: 'FavoritesState', fields: ['items'] })`・`withAppDevtools('FavoritesState')`

- [ ] **Step 1: 試験を書く**（`TestBed.inject(FavoritesState)`。`DeviceStorage` は既存の spec と同じ差し替え方にする。`with-settings-storage.spec.ts` を手本に）

```ts
it('入れた順に並び、もう一度押すと外れる', () => {
    expect(store.toggle({ kind: 'formation', number: '10707' })).toBe('added');
    expect(store.toggle({ kind: 'operation', number: '16K' })).toBe('added');
    expect(store.items()).toEqual([
        { kind: 'formation', number: '10707' },
        { kind: 'operation', number: '16K' },
    ]);
    expect(store.toggle({ kind: 'formation', number: '10707' })).toBe('removed');
    expect(store.has('formation', '10707')).toBe(false);
});
it('前後の空白を落とし、同じ番号を 2 つ入れない', () => {
    store.toggle({ kind: 'formation', number: ' 10707 ' });
    expect(store.has('formation', '10707')).toBe(true);
    expect(store.toggle({ kind: 'formation', number: '10707' })).toBe('removed');
});
it('編成と運番は同じ文字でも別のもの', () => {
    store.toggle({ kind: 'formation', number: '12' });
    expect(store.has('operation', '12')).toBe(false);
});
it('10 件あれば 11 件目は入れず full を返す', () => {
    for (let i = 0; i < 10; i++) store.toggle({ kind: 'formation', number: `${i}` });
    expect(store.toggle({ kind: 'formation', number: 'x' })).toBe('full');
    expect(store.items()).toHaveLength(10);
});
it('空の番号は入れない', () => {
    expect(store.toggle({ kind: 'formation', number: '  ' })).toBe('ignored');
    expect(store.items()).toEqual([]);
});
it('保存から戻した items を読み、items だけを書く', async () => { /* DeviceStorage の getItem が { items: [...] } を返すと items() に入る。toggle のあと setItem が key 'FavoritesState'・value { items } で呼ばれる */ });
```

- [ ] **Step 2: 流して落ちるのを見る** — `npx jest --testPathPatterns=src/app/global-states/favorites.state.spec.ts` → FAIL（ファイルが無い）
- [ ] **Step 3: `favorites.state.ts` を書く**
- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも）
- [ ] **Step 5: コミット** `feat: :sparkles: お気に入りを端末に保存するストアを足す`

### Task 2: 星のボタンを時刻表の 2 ページの見出しに置く

**Files:**
- Create: `src/app/shared/favorite-toggle/favorite-toggle.component.ts`（テンプレートはインライン可）・`.spec.ts`
- Modify: `src/app/pages/timetable/timetable-formation/components/timetable-formation-header/timetable-formation-header.component.{ts,html}`
- Modify: `src/app/pages/timetable/timetable-operation/components/timetable-operation-header/timetable-operation-header.component.{ts,html}`

**Interfaces:**
- Consumes: Task 1 の `FavoritesState`・`FavoriteKind`・`MAX_FAVORITES`
- Produces: `<app-favorite-toggle [kind]="'formation'" [number]="formationNumber()">`（`kind = input.required<FavoriteKind>()`・`number = input<string | null>(null)`。number が空なら何も描かない）

- [ ] **Step 1: 試験を書く**
  - 押すと `FavoritesState.has` が true になり、`aria-pressed="true"`・アイコンが `star` になる。もう一度押すと戻り、アイコンは `star_border`
  - aria-label は、入っていなければ「お気に入りに入れる」、入っていれば「お気に入りから外す」（文言は推敲で変えてよい。変えたら試験も合わせる）
  - `toggle` が `'full'` を返したら、`MatSnackBar.open('お気に入りは 10 件までです', 'OK')` を呼ぶ（`MAX_FAVORITES` から文字を組む）
  - `settingsReady()` が false のあいだは `disabled`
  - number が null なら何も描かない
- [ ] **Step 2: 流して落ちるのを見る**
- [ ] **Step 3: 部品を書く** — `mat-icon-button`。押せる範囲は 40px 以上（時刻表の行の矢羽根と同じ大きさ）
- [ ] **Step 4: 2 つの見出しに置く** — 番号（編成番号の span・運番の `app-operation-number-tag`）のすぐ右。見出しの spec に「星のボタンがある」試験を 1 つずつ足す
- [ ] **Step 5: 流して通るのを見る**（部品・見出し 2 つの spec。`npm run lint` も）
- [ ] **Step 6: コミット** `feat: :sparkles: 編成別・運用別時刻表にお気に入りの星を置く`

### Task 3: トップの行を組む純粋関数と取得

**Files:**
- Create: `src/app/pages/dashboard/utils/build-favorite-rows.util.ts`・`.spec.ts`
- Modify: `src/app/pages/dashboard/stores/dashboard.store.ts`（`favoriteRows: FavoriteRow[]`・`favoritesFailed: boolean` と書き込みメソッド。圏外用の保存の `select` には入れない）
- Modify: `src/app/pages/dashboard/services/dashboard.service.ts`（`fetchFavorites(items: readonly FavoriteItem[]): Observable<void>`）・その spec

**Interfaces:**
- Consumes: Task 1 の `FavoriteItem`
- Produces:
  - ```ts
    export interface FavoriteRow {
        kind: FavoriteKind;
        number: string;
        /** 編成なら今日の運番、運番なら今日の編成番号。分からなければ null */
        counterpart: string | null;
        inferred: boolean;
        /** 最後の目撃が今日なら 'HH:mm'、ほかは null */
        sightedAt: string | null;
        link: readonly unknown[];
    }
    export function buildFavoriteRows(
        items: readonly FavoriteItem[],
        byFormation: Record<string, OperationSightingTimeCrossSectionDto>,
        byOperation: Record<string, OperationSightingTimeCrossSectionDto>,
    ): FavoriteRow[];
    ```
  - `DashboardStore.favoriteRows()`・`favoritesFailed()`

- [ ] **Step 1: `buildFavoriteRows` の試験を書く**（今日の目撃の時刻は `new Date()` 基準で作る。`calculateDayCountFromToday` と同じ 4 時区切り）
  - 編成: `expectedSighting.operation.operationNumber` が counterpart。今日の目撃で `sightedAsOperation` が無ければ `inferred: false`・`sightedAt` に HH:mm
  - 運番: `expectedSighting.formation.formationNumber` が counterpart
  - 最後の目撃が昨日なら `inferred: true`・`sightedAt: null`
  - `sightedAsOperation` があれば、今日の目撃でも `inferred: true`
  - 最後の目撃が無く expected だけあれば `inferred: true`
  - 結果にその番号が無い、または expected が無ければ `counterpart: null`・`inferred: false`
  - 並びは items の順。link は Global Constraints のとおり
- [ ] **Step 2: 流して落ちるのを見る**
- [ ] **Step 3: `buildFavoriteRows` を書く**（`sightedAt` の HH:mm は既存の時刻の書式の util を使う。無ければ date-fns の `format(parseISO(t), 'HH:mm')`）
- [ ] **Step 4: `fetchFavorites` の試験を書く**
  - 編成が無ければ編成番号の API を呼ばない。運番が無ければ運番の API を呼ばない。items が空なら何も呼ばず `favoriteRows` を空にする
  - 成功したら `favoriteRows` を書き、`favoritesFailed` を false にする
  - 失敗したら `favoritesFailed` を true にし、`favoriteRows` は前の中身のまま。Observable はエラーにせず完了する（トップのほかの取得に響かせない）
- [ ] **Step 5: 書いて通す**（`forkJoin` に空の配列を渡さない。片方が要らないときは `of({})`）
- [ ] **Step 6: コミット** `feat: :sparkles: トップにお気に入りの今日の割り当てを取る`

### Task 4: トップのお気に入りのカード

**Files:**
- Create: `src/app/pages/dashboard/components/dashboard-favorites/dashboard-favorites.component.{ts,html}`・`.spec.ts`
- Modify: `src/app/pages/dashboard/dashboard.component.{ts,html}`

**Interfaces:**
- Consumes: Task 1 の `FavoritesState`、Task 3 の `DashboardStore.favoriteRows()`・`favoritesFailed()`・`DashboardService.fetchFavorites`

- [ ] **Step 1: 試験を書く**
  - 行ごとに、番号（編成は「10707 編成」、運番は「運番 16K」）・「今日は 54K」・推定なら「?」・`sightedAt` があれば「07:12 に目撃」を出す。counterpart が null なら「今日はまだ目撃なし」
  - 行は Task 3 の link へのリンク。各行に外すボタン（aria-label「〇〇をお気に入りから外す」）があり、押すと `FavoritesState.remove`
  - items が空で `settingsReady()` が true なら、星で入れられることの案内を 1 行出す。`settingsReady()` が false なら、案内もカードも出さない
  - `favoritesFailed()` が true なら「今日の割り当てを取れませんでした」を 1 行出す
- [ ] **Step 2: 流して落ちるのを見る**
- [ ] **Step 3: 部品を書く** — 札は `app-operation-number-tag`（`[inferred]`）を使う。「?」と太字・下線はリアルタイム運用のカードと同じ見せ方にする
- [ ] **Step 4: トップに置く** — 左の列の今日の状況のカードの下（Ruling。当初は先頭）。`dashboard.component.ts` では、ブラウザでだけ、`settingsReady()` が true になり `items()` が変わるたびに `fetchFavorites(items)` を呼ぶ（`effect` か `toObservable`＋`switchMap`）。サーバーでは呼ばない。既存の `fetchData` と圏外用の保存には混ぜない
- [ ] **Step 5: dashboard の spec に足す** — サーバー（`PLATFORM_ID = 'server'`）では `fetchFavorites` を呼ばず、お気に入りのカードも描かない
- [ ] **Step 6: 流して通るのを見る**（触った spec をファイルごと・`TZ=UTC` でも・`npm run lint`・`npx tsc --noEmit -p tsconfig.app.json`）
- [ ] **Step 7: 文言を推敲する** — 画面の文を natural-japanese（`docs/style-profile.md`）と yomiyasu にかけ、変えたら試験も合わせる
- [ ] **Step 8: コミット** `feat: :sparkles: トップにお気に入りのカードを出す`

### Task 5: 実物で確かめる

- [ ] **Step 1:** 手元の api（本番の写しの DB）と `ng serve` で、編成別時刻表と運用別時刻表で星を押し、トップに行が出ることを見る。リロードしても残る
- [ ] **Step 2:** 360px と 1280px で写真を撮り、隣のカードと角・余白・字の大きさがそろっているか見比べる。「?」が付く行と付かない行を両方出す
- [ ] **Step 3:** 本番ビルドを SSR で直接開き、HTML にお気に入りのカードが無いこと、ハイドレーションのエラー（NG05xx）がコンソールに出ないことを見る
