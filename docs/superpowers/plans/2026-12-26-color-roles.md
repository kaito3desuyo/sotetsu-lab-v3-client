# 色の役目をそろえる 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 役目ごとに色を 1 つに決め、client の全ページをそのトークンへ書き換え、トークンの外の色を試験で落とす。

**Architecture:** 先に `src/tokens.css` と `docs/design.md` に役目のトークンを足し、Tailwind に別名を置く。次に守りの試験 `src/app/design-color-literal.spec.ts` を入れ、今ある違反は「残り」の一覧（ファイルごとの数）で通す。そのあと役目ごとに書き換え、タスクのたびに残りの数を減らし、最後に一覧を空にする。

**Tech Stack:** Angular 22・Angular Material（M2 テーマ）・Tailwind（接頭辞 `tw-`・preflight なし）・Jest 30。

**Spec:** `docs/superpowers/specs/2026-12-26-color-roles-design.md`

## Global Constraints

- 新しいトークンと値: `--color-danger: #b7191c`・`--color-danger-wash: #fdecec`・`--color-band-weekday: #1d4ed8`・`--color-band-holiday: #b7191c`・`--color-accent-wash: #fdefe7`・`--color-trip-class-fallback: #666666`。
- 値が同じトークンは `var()` で参照し合わず、それぞれに値を書き、同じ値であることをコメントに書く。
- 変えない色: 運用の群の色（`core/pipes/operation-number-color.pipe.ts`）、種別の色、鮮度の赤と緑、裏付けの緑、車両の絵の色表（`pages/records/shared/livery.ts`）、`--color-structure`・`--color-accent` の値。
- 画面の並びと大きさは変えない。コントラストが今より下がる所を作らない。
- トグル・チェックボックスは紺（`color` を外す）。読み込み中の線（mat-progress-bar）はオレンジのまま。平日と土休日の帯は濃い地に明るい字。
- アイコンボタンの色は `mat.icon-button-overrides((icon-color: …))` で付け、`tw-text-*`・`!tw-text-*` で付けない。
- client の jest はサンドボックスの外で、ファイルを絞って流す: `npx jest --testPathPatterns=<file>`。書き換えた部品の試験は `TZ=UTC` でも流す。全体は流さない。
- コミットは署名付き（`git commit -S -F .context/msg-*.txt`）、サンドボックスの外。形式は Conventional Commits＋絵文字の日本語。色の値だけを変えるコミットは `refactor: :lipstick:`、見た目のずれを直すものは `fix: :lipstick:`、試験は `test: :white_check_mark:`、文書は `docs: :memo:`。

## Review Focus

1. Material の warn のパレットを替えると、admin の入力欄の誤りの枠と下線の色も変わる。赤として見分けられ、白地で 3:1 以上あること（Task 3 で実物を測る）。
2. 行路図の画像の書き出しは SVG を文字列にして canvas に描くので、`var(--…)` は解決されない。書き出した SVG に `var(` が残らないこと（Task 7 の試験）。
3. 紺の塗りの上の字を `tw-text-white` から `tw-text-paper` に替えたあとも、ヘッダーや帯で字が読めること（Task 5 で実物を測る）。
4. 運用の群の色と種別の色が変わらないこと。例外に登録したファイルの値を書き換えない（Task 2 の例外の一覧・Task 9 で既存の pipe の試験を流す）。
5. `hover:tw-bg-grey-*` を置き換えた所で、押せる物の hover の差が消えないこと（Task 6 で実物を見る）。

---

### Task 1: 役目のトークン・Tailwind の別名・Material の warn・design.md

**Files:**
- Modify: `src/tokens.css`（新しいトークン 6 つ）
- Modify: `tailwind.config.js`（別名 6 つ）
- Modify: `src/styles.scss:81`（warn のパレット）
- Modify: `docs/design.md`（「Theme」の表と「色の掟」に役目の表を足す）
- Create: `src/app/design-color-literal.spec.ts`

**Interfaces:**
- Produces: CSS 変数 `--color-danger`・`--color-danger-wash`・`--color-band-weekday`・`--color-band-holiday`・`--color-accent-wash`・`--color-trip-class-fallback`。Tailwind の色 `danger`・`danger-wash`・`band-weekday`・`band-holiday`・`accent-wash`・`trip-class-fallback`（例 `tw-text-danger`・`tw-bg-accent-wash`・`tw-fill-trip-class-fallback`）。

- [ ] **Step 1: 試験を書く**（`design-color-literal.spec.ts` の `describe('役目のトークン')`）

```ts
const TOKENS: [string, string][] = [
    ['--color-danger', '#b7191c'],
    ['--color-danger-wash', '#fdecec'],
    ['--color-band-weekday', '#1d4ed8'],
    ['--color-band-holiday', '#b7191c'],
    ['--color-accent-wash', '#fdefe7'],
    ['--color-trip-class-fallback', '#666666'],
];
it.each(TOKENS)('tokens.css に %s: %s がある', (name, value) => {
    expect(tokensCss).toContain(`${name}: ${value};`);
});
it.each(TOKENS)('tailwind.config.js に %s の別名がある', (name) => {
    const alias = name.replace('--color-', '');
    expect(tailwindConfig).toMatch(new RegExp(`['"]?${alias}['"]?:\\s*'var\\(${name}\\)'`));
});
it('warn のパレットは自前のもので、500 が #b7191c', () => {
    expect(stylesScss).toMatch(/\$sotetsu-lab-v3-client-warn-palette:\s*\([^)]*500:\s*#b7191c/s);
    expect(stylesScss).not.toContain('mat.$m2-red-palette');
});
```

- [ ] **Step 2: 流して落ちるのを見る**

Run: `npx jest --testPathPatterns=src/app/design-color-literal.spec.ts`
Expected: FAIL（トークンが無い）

- [ ] **Step 3: トークン・別名・パレットを書く**

- `tokens.css` の「暦」の節の後に「役目（エラー・帯・行の地・種別色なし）」の節を作り、6 つを書く。同じ値のもの（danger・band-holiday・sunday・recency-today、band-weekday・saturday、accent-wash・旧 accent-50）にはコメントでそう書く。
- `tailwind.config.js` の別名の並び（`saturday` の後）に `'danger': 'var(--color-danger)'` の形で 6 つ。
- warn のパレット（値はこのとおり）。`mat.m2-define-palette($sotetsu-lab-v3-client-warn-palette, 500, 100, 500)` にし、既定と暗い色を `#b7191c` にする。

```scss
$sotetsu-lab-v3-client-warn-palette: (
    50: #fdecec, 100: #f9cfd0, 200: #f0a3a4, 300: #e46f71, 400: #d1393c,
    500: #b7191c, 600: #a71619, 700: #961315, 800: #851114, 900: #6a0d0f,
    A100: #ff8a8c, A200: #ff5255, A400: #f0272b, A700: #d4161a,
    contrast: (
        50: rgba(black, 0.87), 100: rgba(black, 0.87), 200: rgba(black, 0.87), 300: white,
        400: white, 500: white, 600: white, 700: white, 800: white, 900: white,
        A100: rgba(black, 0.87), A200: white, A400: white, A700: white,
    ),
);
```

- `docs/design.md` の「色の掟」の最後に「色の掟 8: 役目ごとの色」を足し、設計書の「役目ごとの色」の表をそのまま写す（コントラストの列も）。「Theme」のトークンの表にも 6 行足す。文は natural-japanese の lint と yomi を通す。

- [ ] **Step 4: 流して通るのを見る**

Run: `npx jest --testPathPatterns=src/app/design-color-literal.spec.ts`
Expected: PASS

- [ ] **Step 5: コミット**

`feat: :lipstick: 色の役目のトークンを足す`（tokens.css・tailwind.config.js・styles.scss・spec）と `docs: :memo: 色の掟に役目ごとの色を書く`（design.md）の 2 つに分ける。

---

### Task 2: 守りの試験（トークンの外の色）とリンクの守り

**Files:**
- Modify: `src/app/design-color-literal.spec.ts`
- Modify: `src/app/design-link.spec.ts`

**Interfaces:**
- Consumes: Task 1 の spec ファイル。
- Produces: spec の中の `PENDING: Record<string, number>`（`src/app/` からの相対パス → 違反の数）。Task 3〜8 は、書き換えたファイルの数をこの表で減らし、0 になった行を消す。`EXCEPTIONS: Record<string, string>`（パス → 理由）。

- [ ] **Step 1: 試験を書く**（`describe('トークンの外の色')`）

読むファイル: `src/app/**/*.{ts,html,scss}`（`*.spec.ts` と `testing/` の下を除く）と `src/styles.scss`。読む前に `/* … */`・`<!-- … -->`・行頭か空白の後の `// …` を消す。数える決まり（5 つ）:

```ts
const RULES: Record<string, RegExp> = {
    palette: /tw-(?:[a-z-]+:)?!?(?:text|bg|border|fill|stroke|ring|outline|decoration)-(?:grey|gray|red|blue|orange|green|yellow)-\d+/g,
    whiteBlack: /\btw-(?:text-white|text-black|bg-black)\b/g,
    literal: /#[0-9a-fA-F]{3,8}\b(?![\w-])|\brgba?\(|\bhsla?\(/g,
    accentAttr: /<(?!mat-progress-bar\b)[a-z-]+\b[^>]*\scolor="accent"/g,
    brandStep: /tw-(?:[a-z-]+:)?!?(?:text|bg|border)-(?:accent|primary)-(?:50|100|200|300|400|600|700|800|900)\b/g,
};
```

`literal` は、HTML のテンプレート参照（`#name`）・`href`・`routerLink`・`fragment` の行の `#…` を数えない。

```ts
it('例外と残りの一覧の外に、トークンの外の色が無い', () => {
    expect(countViolations()).toEqual(PENDING);
});
```

`countViolations()` は `EXCEPTIONS` のファイルを除き、違反が 1 つ以上あるファイルだけを `{ path: 数 }` で返す。

`EXCEPTIONS`（理由を添える）: `../styles.scss` のうちパレットの定義の範囲（先頭からタイポグラフィの定義まで。パレットの範囲だけを切り出して数えから外す）・`pages/records/shared/livery.ts`・`core/pipes/operation-number-color.pipe.ts`・`core/constants/drawing-colors.ts`（Task 7 で作る）・`layout/animations/layout.animation.ts`（半透明の重ね。色の役目でない）。種別の色の定義が別のファイルにあれば、ここに足す。

`PENDING` は、この時点の数をそのまま書く（下調べでは 58 ファイル前後・styles.scss の帯の 2 か所を含む）。

- [ ] **Step 2: リンクの守りを書く**（`design-link.spec.ts`）

```ts
it('下線の付いた文字の色に accent-ink と primary-500 を使わない（.app-link にする）', () => {
    expect(underlinedNonStructureLinks()).toEqual(LINK_PENDING);
});
```

`underlinedNonStructureLinks()` は、テンプレートの 1 つの class の値（`class="…"` と `[class.…]` は除く）に `tw-underline` と `tw-text-accent-ink`・`tw-text-primary-500` が両方あるものを `パス:行` で返す。`LINK_PENDING` は今の一覧（records の 7 か所・timetable の見出し 3 か所・admin-moderation・admin-moderation-user 2 か所・my-page）。

- [ ] **Step 3: 流して通るのを見る**（残りの一覧で今の状態が通る）

Run: `npx jest --testPathPatterns="src/app/design-(color-literal|link).spec.ts"`
Expected: PASS。続けて、試しに `src/app/shared/calendar-band/calendar-band.component.ts` に `tw-text-black` を 1 つ足して FAIL になるのを見てから戻す。

- [ ] **Step 4: コミット** `test: :white_check_mark: トークンの外の色と下線のリンクの色を試験で見張る`

---

### Task 3: エラーと注意の色

**Files:**
- Modify: `shared/operation-post-card/operation-post-form.component.html`・`pages/admin/admin-moderation-user/admin-moderation-user.component.html`・`pages/admin/admin-regular-timetable/admin-regular-timetable.component.ts`・`pages/admin/admin-special-timetable/admin-special-timetable.component.{ts,html}`・`pages/admin/admin-special-timetable/components/admin-special-timetable-{form,replaced-trips}/*.html`・`pages/admin/admin-regular-timetable/components/admin-regular-timetable-revision-form/*.html`・`pages/admin/admin-regular-timetable-detail/components/*-add/*.html`・`pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-grid/*.html`・`pages/admin/admin-formation-modifications/components/modification-row-form/*.html`・`pages/admin/admin-trips/admin-trips.component.html`
- Modify: `src/app/design-color-literal.spec.ts`（`PENDING`）

**置き換え方**（設計書の表）: 誤り・失敗・削除の赤の字と線 → `tw-text-danger`・`tw-border-danger`。赤の帯の地（`red-50`・`red-100`）→ `tw-bg-danger-wash`。注意のオレンジの字（`orange-800` など）→ `tw-text-accent-deep`。成功の緑・情報の青など、この表に無い役目のものが出たら、近い既存のトークン（`corroborated`・`structure`）にし、`Ruling:` に残す。この Task で触るのは赤とオレンジの役目だけで、同じファイルの灰は Task 6 に回す。

- [ ] **Step 1: 書き換える**（試験は Task 2 の守りが担う。数を先に減らして FAIL を見る）

`PENDING` の該当ファイルの `palette` 分を、赤とオレンジの数だけ減らす → `npx jest --testPathPatterns=src/app/design-color-literal.spec.ts` が FAIL になるのを見てから、テンプレートを書き換える。

- [ ] **Step 2: 守りと部品の試験を流す**

Run: `npx jest --testPathPatterns="src/app/design-color-literal.spec.ts|operation-post-form|admin-moderation-user|admin-regular-timetable|admin-special-timetable|admin-timetable-edit-form-grid|modification-row-form|admin-trips"`、続けて `TZ=UTC` を付けて同じもの。
Expected: PASS。部品の試験が class 名（`tw-text-red-…`）を見ていたら、新しい class 名に直す。

- [ ] **Step 3: 実物を測る**（ng serve・360px）: 投稿フォームのエラーの帯、admin の誤りの文、admin の入力欄の誤りの枠（warn）。getComputedStyle で `color` / `border-color` / `background-color` を取り、`.context/contrast.mjs` で白地 3:1（線）・4.5:1（字）以上を確かめる。

- [ ] **Step 4: コミット** `refactor: :lipstick: エラーと注意の色を役目のトークンにそろえる`

---

### Task 4: 暦の色と平日・土休日の帯

**Files:**
- Modify: `src/styles.scss`（`.weekday`・`.holiday`）・`shared/calendar-band/calendar-band.component.ts`・`pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-calendar-band/admin-timetable-edit-form-calendar-band.component.ts`・`pages/admin/admin-holidays/admin-holidays.component.{ts,html}`・`pages/admin/admin-holidays/components/admin-holidays-add/admin-holidays-add.component.html`・`pages/timetable/timetable-all-line/…/timetable-all-line-special-days-dialog.component.html`
- Modify: `docs/design.md`（帯の色を書いているロック済みの節があれば、新しいトークン名に直す）
- Modify: `src/app/design-color-literal.spec.ts`（`PENDING`）

**置き換え方:** `.weekday` の地 → `var(--color-band-weekday)`、`.holiday` の地 → `var(--color-band-holiday)`。帯の上の字 `tw-text-white` → `tw-text-paper`（Ruling: 白の代わりに paper。paper は白に近く、band-weekday の上で 6 以上）。admin の祝日の `red-700`・`blue-700` → `tw-text-sunday`・`tw-text-saturday`。行路図とダイヤグラムの帯の色は Task 7 で扱う。

- [ ] **Step 1: `PENDING` を減らして FAIL を見る → 書き換える**
- [ ] **Step 2: 流す** `npx jest --testPathPatterns="src/app/design-color-literal.spec.ts|calendar-band|admin-holidays|special-days-dialog"`（TZ=UTC でも）。Expected: PASS
- [ ] **Step 3: 実物を測る**: 運用表・リアルタイム・編集画面の帯で、地と字の色を測り 4.5:1 以上。360px で前後を撮って見比べる。
- [ ] **Step 4: コミット** `fix: :lipstick: 平日と土休日の帯を濃い地にして字を読めるようにする`

---

### Task 5: リンクと塗りの上の字

**Files:**
- Modify: Task 2 の `LINK_PENDING` に並べたテンプレートすべて・`layout/components/header/header.component.html`・`pages/operation/operation-table/components/operation-table-card/operation-table-card.component.html`・`pages/records/records-{formation,operation}/components/records-*-calendar/*.html`・`pages/timetable/timetable-station/components/timetable-station-table/*.html`・`shared/operation-number-tag/operation-number-tag.component.html`・`shared/train-picker/train-picker.component.html`・`shared/trip-class-chip/trip-class-chip.component.ts`・`pages/admin/admin-regular-timetable/admin-regular-timetable.component.ts`
- Modify: `src/app/design-color-literal.spec.ts`・`src/app/design-link.spec.ts`

**置き換え方:** 下線のリンクの `tw-text-accent-ink tw-underline`・`tw-text-primary-500 tw-underline` → `app-link`（下線と色は `.app-link` が付けるので、`tw-underline`・`tw-underline-offset-*` も外す）。ただし種別や札の中で親の色に従うリンクは触らない。紺やオレンジ以外の暗い塗りの上の `tw-text-white` → `tw-text-paper`、紺の塗りの上も `tw-text-paper`。札の暗い字 `tw-text-black` → `tw-text-ink`。種別色チップの白い字（色の掟 4 の例外・縁取りつき）は `tw-text-paper` にし、縁取りは変えない。

- [ ] **Step 1: `PENDING`・`LINK_PENDING` を減らして FAIL を見る → 書き換える**
- [ ] **Step 2: 流す** `npx jest --testPathPatterns="src/app/design-(color-literal|link).spec.ts|records-|timetable-(formation|operation)-header|my-page|admin-moderation|header.component|operation-table-card|operation-number-tag|train-picker|trip-class-chip|admin-regular-timetable"`（TZ=UTC でも）。Expected: PASS。`LINK_PENDING` は空（`[]`）。
- [ ] **Step 3: 実物を測る**: ヘッダー・運用番号の札・種別チップ・運用表のカードの字の色。
- [ ] **Step 4: コミット** `refactor: :lipstick: リンクを .app-link に、塗りの上の字をトークンにそろえる`

---

### Task 6: 灰・線・行の地

**Files:**
- Modify: `pages/operation/operation-table/components/operation-table-card/operation-table-card.component.{html,ts}`・`pages/operation/operation-table/components/operation-table-filter/operation-table-filter.component.scss`・`pages/operation/operation-real-time/components/operation-real-time-{formation,operation}-card/*.html`・`pages/operation/operation-past-time/components/operation-past-time-table/*.ts`・`shared/filter-chips/filter-chips.component.scss`・`shared/ad-placeholder/ad-placeholder.component.{html,scss}`・`pages/train-diagram/components/train-diagram-info-panel/train-diagram-info-panel.component.ts`・`pages/admin/**` の灰（Task 3 で残したもの）・`brandStep` のファイル（`timetable-{formation,operation}-trip-list`・`train-location-card`・`train-location-station-panel`・`records-formation-group-days`・`admin-trips`）
- Modify: `src/app/design-color-literal.spec.ts`

**置き換え方:** UI の枠・回送の線や矢印（`grey-400`・`#bdbdbd`・`#9e9e9e`）→ `rule-strong`。区切り線（`grey-200/300`・`#e0e0e0`・`#eeeeee`）→ `rule`。灰の地（`grey-100`・`#eeeeee` の地）→ `paper-2`、それより濃い地（`grey-200/300/400` の地）→ `paper-3`。`tw-bg-accent-50` → `tw-bg-accent-wash`。`tw-bg-primary-50` など紺の薄い地 → `paper-3`（Ruling として残す）。`operation-table-filter.component.scss` の白字 on オレンジ → 字を `var(--color-accent-ink)`。hover の地も同じ置き換えで、hover の前後で色が変わるのを保つ。

- [ ] **Step 1: `PENDING` を減らして FAIL を見る → 書き換える**
- [ ] **Step 2: 流す**（触った部品の spec と守り、TZ=UTC でも）。Expected: PASS
- [ ] **Step 3: 実物を見る**: 運用表の回送の矢印（白地 3:1 以上を測る）、走行中の行の地、絞り込みのチップ、hover の差。
- [ ] **Step 4: コミット** `fix: :lipstick: 灰と線を面と罫のトークンにそろえる`

---

### Task 7: 種別色の無い灰と描画の色

**Files:**
- Create: `src/app/core/constants/drawing-colors.ts`
- Modify: `pages/operation/operation-route-diagram/components/operation-route-diagram-drawing/operation-route-diagram-drawing.component.{ts,html,scss}`・`pages/operation/operation-route-diagram/utils/operation-route-diagram-build-band-{rows,view-models}.util.ts`・`pages/train-diagram/components/train-diagram-{chart,legend}/*.html`・`pages/train-diagram/utils/build-{chain-diagram-lines,diagram-model}.util.ts`・`pages/train-location/utils/build-{station-arrivals,train-location-cards}.util.ts`・`shared/train-picker/{build-pickable-trains.util,pickable-train.interface}.ts`・`shared/trip-class-chip/trip-class-chip.component.ts`
- Test: `operation-route-diagram-drawing.component.spec.ts`
- Modify: `src/app/design-color-literal.spec.ts`・`docs/design.md`（行路図・ダイヤグラムのロック済みの節の色の名前）

**Interfaces:**
- Produces: `export const DRAWING_COLORS = { ink, structure, paper, ruleStrong, rule, bandWeekday, bandHoliday, tripClassFallback, outsideHeader, currentTime } as const`（値は 16 進。各行のコメントに対応するトークン名）。値: ink・paper・ruleStrong・rule は tokens.css の oklch をブラウザで getComputedStyle に通して 16 進にした値（当て推量で書かない）・structure `#001556`・bandWeekday `#1d4ed8`・bandHoliday `#b7191c`・tripClassFallback `#666666`・outsideHeader（旧 #9e9e9e。白い字が乗るので `#666666` と同じ値にし、Ruling に残す）・currentTime `#b7191c`。

**置き換え方:**
- 行路図（画像に書き出す）: 直書きの色はすべて `DRAWING_COLORS` から取る。`#212121` → ink、`#001556` → structure、帯の `rgb(217,83,79)`・`rgb(66,139,202)` → bandHoliday・bandWeekday、FALLBACK_COLOR → tripClassFallback。scss の `rgba(255,255,255,0.87)` → `var(--color-paper)`（画面だけの字なら）。
- ダイヤグラム（画面だけ）: SVG の属性には `var()` が効かないので、`stroke="#eeeeee"` は `class="tw-stroke-rule"`（`tailwind.config.js` の別名は `stroke` にも効く）、`#bdbdbd` → `tw-stroke-rule-strong`、凡例の `#8a8a8a` → `tw-stroke-trip-class-fallback`、`#ffffff` → `tw-stroke-paper`、現在時刻の線と凡例の見本 `rgb(217,83,79)` → `tw-stroke-danger`・`tw-bg-danger`（Ruling: 現在時刻は画面だけなのでトークンでよい。設計書の「描画の定数に置く」は書き出すものに限ると読む）。
- そのほかの util の種別色なしの灰（`#8a8a8a`・`#9e9e9e`）→ 画面だけなら `'var(--color-trip-class-fallback)'`、行路図に渡る値なら `DRAWING_COLORS.tripClassFallback`。

- [ ] **Step 1: 試験を書く**（行路図の書き出し）

```ts
it('書き出す SVG の文字列に CSS の変数が残らない', () => {
    // 既存の書き出しの試験と同じ用意で、XMLSerializer に渡る文字列を受け取る
    expect(serializedSvg).not.toContain('var(');
});
```

既存の spec に書き出しの用意が無ければ、`XMLSerializer.prototype.serializeToString` を `jest.spyOn` で包み、渡った要素の `outerHTML` を見る。

- [ ] **Step 2: 流して落ちる / 通るのを見る**。今は 16 進なので通ってしまう。そのため先に `drawing-colors.ts` を作り、行路図の 1 か所を `'var(--color-ink)'` にして FAIL を見てから、`DRAWING_COLORS.ink` に直す。
- [ ] **Step 3: `PENDING` を減らし、書き換える**
- [ ] **Step 4: 流す**（`operation-route-diagram|train-diagram|train-location|train-picker|trip-class-chip|design-color-literal`、TZ=UTC でも）。Expected: PASS
- [ ] **Step 5: 実物を見る**: 行路図を画面と書き出した PNG の両方で、ダイヤグラムを画面で見る。
- [ ] **Step 6: コミット** `refactor: :lipstick: 描画の色を定数とトークンにそろえる`

---

### Task 8: Material の部品（トグル・チェックボックス・読み込みの線・アイコンボタン）と選択中の印

**Files:**
- Modify: `pages/operation/operation-real-time/components/operation-real-time-controller/*.html`・`pages/operation/operation-past-time/components/operation-past-time-search-form/*.html`・`shared/timetable-search-card/timetable-search-card.component.html`・`pages/admin/admin-timetable-edit-form/components/admin-timetable-edit-form-grid/*.html`・`shared/train-picker/train-picker.component.html`（mat-progress-bar に `color="accent"`）
- Modify: `pages/timetable/timetable-{formation,operation}/components/timetable-*-trip-list/*.{html,scss}`（矢羽根）
- Modify: 列車位置情報の駅の丸の `outline: var(--color-accent)` があるファイル（`grep -rn "outline.*--color-accent)" src/app`）
- Modify: `src/app/design-color-literal.spec.ts`

**置き換え方:** トグル・チェックボックスの `color="accent"` を外す（紺）。mat-progress-bar はすべて `color="accent"`。矢羽根の `tw-text-muted` を外し、部品の scss の `:host` に `@include mat.icon-button-overrides((icon-color: var(--color-muted)))`（`@use '@angular/material' as mat;`）。駅の丸の outline → `var(--color-accent-deep)`。

- [ ] **Step 1: `PENDING` を減らして FAIL を見る → 書き換える**
- [ ] **Step 2: 流す**（触った部品の spec と守り・`loading-bar-label.spec.ts`、TZ=UTC でも）。Expected: PASS
- [ ] **Step 3: 実物を測る**: トグルとチェックボックスの on の色が紺（`#001556`）、矢羽根の `color` が muted、駅の丸の outline が accent-deep。
- [ ] **Step 4: コミット** `fix: :lipstick: トグルとチェックボックスを紺に、アイコンボタンの色を overrides にそろえる`

---

### Task 9: 仕上げ

**Files:**
- Modify: `src/app/design-color-literal.spec.ts`（`PENDING` を消す）

- [ ] **Step 1: `PENDING` を空にする**。試験を `expect(countViolations()).toEqual({})` にし、`PENDING` の定義を消す。
- [ ] **Step 2: 守りの試験を全部流す**

Run: `npx jest --testPathPatterns="src/app/design-|button-voice|loading-bar-label|operation-number-color"`（TZ=UTC でも）
Expected: PASS

- [ ] **Step 3: 型と lint**: `npx tsc --noEmit -p tsconfig.app.json`・`npx tsc --noEmit -p tsconfig.spec.json`・`npx eslint <触ったファイル>`。Expected: 0 件
- [ ] **Step 4: 撮って見比べる**: 設計書の「確かめ方」の 12 ページと admin の各ページを 360px で撮り、master の 4203 番と並べる。群・種別・鮮度の色が変わっていないこと。ロック済みのページは design.md の基準と見比べる。
- [ ] **Step 5: 表のコントラストを実物で測る**: 設計書の表の組み合わせを getComputedStyle で取り、`.context/contrast.mjs` で表の値と合うこと。
- [ ] **Step 6: コミット** `test: :white_check_mark: トークンの外の色を残りなしで見張る`
