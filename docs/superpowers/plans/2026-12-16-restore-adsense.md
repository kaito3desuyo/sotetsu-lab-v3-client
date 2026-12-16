# 広告（AdSense）を戻す 実装計画

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 9 ページとトップに、ページごとの広告ユニットで手置きの広告枠を戻す。

**Architecture:** 今ある `shared/ad-placeholder` を広告枠の唯一の部品に育てる。枠は SSR では縞の下地だけを描き、ブラウザで描いたあとに `ng-adsense` を差し込む。`adsbygoogle.js` は枠が初めて描かれたときに 1 回だけ足す。URL が変わる遷移で `ng-adsense` を作り直して広告を取り直し、リアルタイム運用情報と列車位置情報ではそれを止める。

**Tech Stack:** Angular 22（standalone・OnPush・SSR）、Tailwind（`tw-` 接頭辞）、Jest

**Spec:** `docs/superpowers/specs/2026-12-04-restore-adsense-design.md`

## Global Constraints

- 広告ユニットの ID（spec「広告ユニット」）: トップ 7813861593、リアルタイム運用情報 8391993434、駅別時刻表 6036265169、全線時刻表 1363071722、運用表 6887340076、運用行路図 6189336070、編成別時刻表 3292024388、運用別時刻表 8161207689、ダイヤグラム 2108961348、列車位置情報 8830282365
- 広告クライアントは `ca-pub-8923857677281403`（`app.config.ts` の `AdsenseModule.forRoot` にあるもの）
- 自動広告・アンカー広告は使わない。`pageLevelAds` を有効にしない
- 取り直すのは Router の遷移で URL が変わったときだけ。時間・socket・データの取り直しでは取り直さない。リアルタイム運用情報と列車位置情報は入ったときの 1 回だけ
- 枠は高さを先に取る（CLS を出さない）。SSR の HTML に `<ins class="adsbygoogle">` を出さない
- 4 枚のタイル（トップの `app-dashboard-quick-tiles`）のすぐ下に置かない
- 上のページとトップ以外には置かない
- Tailwind は `tw-` 接頭辞。border を付けるなら `tw-border-solid`。余白は 4px 単位
- 画面の文言は `docs/style-profile.md`。docs の文章は natural-japanese と yomiyasu で推敲する
- client の jest は関係する spec だけを `npx jest --testPathPatterns=<path>` で流す。全体を流さない
- 版は minor を上げる（このブランチではしない。出すときに別に許可を取る）

## Review Focus

1. 条件だけを変える遷移（`/timetable/station;station_id=A` → `;station_id=B`）で広告が取り直されること。同じ URL への遷移（同じ条件を選び直す）では取り直さないこと → Task 1 の spec
2. リアルタイム運用情報と列車位置情報で、遷移しても 1 回きりであること → Task 1 の spec（`refreshOnNavigation=false`）と Task 3 の spec
3. SSR の HTML に `ins.adsbygoogle` が無く、ハイドレーションのエラー（NG0500 系・NG0509）が出ないこと → Task 1 の spec（サーバーの platform）と Task 6 の実測
4. 列車位置情報のスマホで、読み込み中の骨組みから本物に替わるときに枠のぶん中身が下がらないこと → Task 3 の spec（骨組みにも 100px の枠を置く）
5. 幅を変えた直後に、先に読んだ広告の iframe が元の幅を持ち越して横スクロールが出る（docs/design.md の既知の挙動）。枠の外にはみ出さないこと → Task 1 で枠に `tw-overflow-hidden` を保つ（今もある）。Task 6 で 1440px → 390px に縮めて横スクロールが無いことを見る

---

### Task 1: 広告枠の部品（ユニット表・ブラウザだけで描く・取り直し・スクリプトの読み込み）

**Files:**
- Create: `src/app/shared/ad-placeholder/ad-slots.ts`
- Create: `src/app/shared/ad-placeholder/adsense-script-loader.ts`
- Modify: `src/app/shared/ad-placeholder/ad-placeholder.component.ts`
- Modify: `src/app/shared/ad-placeholder/ad-placeholder.component.html`
- Test: `src/app/shared/ad-placeholder/ad-placeholder.component.spec.ts`
- Test: `src/app/shared/ad-placeholder/adsense-script-loader.spec.ts`

**Interfaces:**
- Produces:
  - `export const AD_SLOTS = { top, realTime, trainLocation, timetableStation, timetableAllLine, timetableFormation, timetableOperation, operationTable, operationRouteDiagram, trainDiagram } as const`（値は Global Constraints の数値）。`export type AdSlotKey = keyof typeof AD_SLOTS`
  - `AdPlaceholderComponent`（selector `app-ad-placeholder`）の input:
    - `adSlot = input.required<number>()`（今のまま）
    - `refreshOnNavigation = input<boolean>(true)`
    - `size = input<'banner' | 'tall'>('banner')`。banner は高さ 100px。tall はスマホ 100px・`lg` 以上 `tw-h-[250px]`（列車位置情報の右の列）。トップは Task 4 で `class` から高さを上書きする
  - `@Injectable({ providedIn: 'root' }) class AdsenseScriptLoader { load(): void }`

- [ ] **Step 1: 失敗する spec を書く**

`adsense-script-loader.spec.ts`:
- `load()` を 2 回呼ぶと、`document.head` の `script[src^="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]` が 1 つだけで、`async` が true、src に `client=ca-pub-8923857677281403` を含み、`crossOrigin` が `anonymous`
- PLATFORM_ID を `'server'` にした TestBed では、`load()` で script を足さない

`ad-placeholder.component.spec.ts`（今の 3 本は残し、「adSlot を ng-adsense に引き継ぐ」は描いたあとの検査に直す）:
- `it('サーバーでは縞の枠だけを描き、ins を出さない')`: PLATFORM_ID `'server'` で `detectChanges` 後、`ins` が null で、文字「広告」はある
- `it('ブラウザでは描いたあとに ins を出し、スクリプトを読み込む')`: `await fixture.whenStable()` 後に `ins[data-ad-slot="12345"]` が 1 つ。`AdsenseScriptLoader.load` の spy が 1 回
- `it('URL が変わる NavigationEnd で ins を作り直す')`: Router の events を差し替えられる Subject で用意し、描いたあとの `ins` を控える。`new NavigationEnd(1, '/a;x=1', '/a;x=1')` のあと `new NavigationEnd(2, '/a;x=2', '/a;x=2')` を流して `detectChanges`。`ins` が控えたものと別の要素になっている
- `it('同じ URL への NavigationEnd では作り直さない')`: 同じ `'/a;x=1'` を 2 回流す。`ins` は控えたものと同じ要素
- `it('refreshOnNavigation が false なら URL が変わっても作り直さない')`
- `it('size=tall で lg の高さのクラスを付ける')`: 枠の要素の class に `lg:tw-h-[250px]` を含む

- [ ] **Step 2: 流して落ちることを見る**

Run: `npx jest --testPathPatterns=src/app/shared/ad-placeholder`
Expected: FAIL（`AdsenseScriptLoader` が無い・`ins` が描く前から出ている など）

- [ ] **Step 3: 実装する**

- `ad-slots.ts`: 上の `AD_SLOTS` と `AdSlotKey`
- `adsense-script-loader.ts`: `DOCUMENT` と `PLATFORM_ID` を inject。ブラウザでだけ、まだ無ければ `<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8923857677281403" crossorigin="anonymous">` を head に足す
- `ad-placeholder.component.ts`:
  - `rendered = signal(false)` を `afterNextRender` で true にする（サーバーとハイドレーション中は false のままなので、SSR の HTML と食い違わない）。true にするときに `AdsenseScriptLoader.load()` を呼ぶ
  - `renderKey = signal(0)`。Router の `events` から `NavigationEnd` を拾い、`urlAfterRedirects` が前回と違うときだけ `renderKey` を 1 増やす。前回の値は、部品ができたときの `router.url` で始める。`refreshOnNavigation()` が false なら増やさない。購読は `takeUntilDestroyed`
- `ad-placeholder.component.html`: 今の縞の枠を保ち、高さのクラスを `size()` で切り替える（banner は `tw-h-[100px]`、tall は `tw-h-[100px] lg:tw-h-[250px]`）。`@if (rendered())` の中で `@for (k of [renderKey()]; track k)` に包んだ `ng-adsense` を描く（key が変わると作り直され、ng2-adsense が `ngAfterViewInit` で push し直す）

- [ ] **Step 4: 流して通ることを見る**

Run: `npx jest --testPathPatterns=src/app/shared/ad-placeholder`
Expected: PASS（今の 3 本を含めて全部）

- [ ] **Step 5: コミット**

`feat: :sparkles: 広告枠を SSR では描かず、URL が変わる遷移で取り直す`

---

### Task 2: 操作帯（絞り込み）のすぐ下に置く 7 ページ

**Files（各ページの `.component.html` と `.component.ts` の imports）:**
- `src/app/pages/timetable/timetable-all-line/` — `</app-timetable-all-line-route-filter>` の直後（現 113 行）。`AD_SLOTS.timetableAllLine`
- `src/app/pages/operation/operation-route-diagram/` — `</app-operation-route-diagram-route-filter>` の直後（現 119 行）。`AD_SLOTS.operationRouteDiagram`
- `src/app/pages/timetable/timetable-station/` — `</app-control-band>` の直後（現 146 行）。`AD_SLOTS.timetableStation`
- `src/app/pages/operation/operation-table/` — `</app-control-band>` の直後（現 33 行）。`AD_SLOTS.operationTable`
- `src/app/pages/timetable/timetable-formation/` — `</app-control-band>` の直後（現 40 行）。`AD_SLOTS.timetableFormation`
- `src/app/pages/timetable/timetable-operation/` — `</app-control-band>` の直後（現 31 行）。`AD_SLOTS.timetableOperation`
- `src/app/pages/train-diagram/` — `</app-control-band>` の直後（現 39 行）。`AD_SLOTS.trainDiagram`
- Test: 各ページの既存の spec のうち、ページ全体を描くもの

**Interfaces:**
- Consumes: Task 1 の `AdPlaceholderComponent`（`[adSlot]`）と `AD_SLOTS`

置く要素は全ページ同じ形にする:

```html
<app-ad-placeholder
    class="tw-block tw-w-full tw-shrink-0 lg:tw-mx-auto lg:tw-max-w-[728px]"
    [adSlot]="adSlots.timetableStation"
></app-ad-placeholder>
```

`adSlots = AD_SLOTS` を各コンポーネントに `protected readonly` で持つ。`tw-shrink-0` は、画面の高さに収める 3 ページ（全線時刻表・運用行路図・ダイヤグラム）で枠が潰れないため。上限 728px は私の判断（AdSense の横長の標準の幅）で、Task 6 の実物で見直す。`main` の `gap` が上下の間を作るので、枠に余白は足さない。ダイヤグラムは `[flush]="true"` の帯なので、左右の余白をほかのカードと見比べ、要るなら `tw-px-4` などで合わせる。

- [ ] **Step 1: 失敗する spec を足す**

ページ全体を描く spec がある各ページに 1 本:
`it('操作帯のすぐ下に、このページの広告ユニットの枠を置く')` — `app-ad-placeholder` が 1 つあり、その直前の要素が `app-control-band`（全線時刻表・運用行路図はそれぞれの route-filter）であること。描いたあとの `ins` の `data-ad-slot` がこのページの ID であること。
ページ全体を描く spec が無いページは、このステップを飛ばしてよい（Task 6 の実物で見る）。

- [ ] **Step 2: 流して落ちることを見る**

Run: `npx jest --testPathPatterns=<そのページのディレクトリ>`（ページごと）
Expected: 足した 1 本が FAIL

- [ ] **Step 3: 7 ページに上の要素を置き、`AdPlaceholderComponent` を imports に足す**

ページの spec が `ADSENSE_TOKEN` 無しで落ちるようになったら、providers に `{ provide: ADSENSE_TOKEN, useValue: { adClient: 'ca-pub-test', fullWidthResponsive: false } }` を足す（e84f1e62 で駅別時刻表の integration spec から消した 4 行と同じ形）。

- [ ] **Step 4: 7 ページの spec を流して通ることを見る**

Run: `npx jest --testPathPatterns=src/app/pages/timetable src/app/pages/operation/operation-table src/app/pages/operation/operation-route-diagram src/app/pages/train-diagram`
Expected: PASS

- [ ] **Step 5: コミット**

`feat: :sparkles: 時刻表・運用表など 7 ページの操作帯の下に広告枠を置く`

---

### Task 3: リアルタイム運用情報と列車位置情報

**Files:**
- Modify: `src/app/pages/operation/operation-real-time/operation-real-time.component.html`・`.ts`
- Modify: `src/app/pages/train-location/train-location.component.html`・`.ts`
- Test: 両ページの既存の spec

**Interfaces:**
- Consumes: Task 1 の `AdPlaceholderComponent`（`[adSlot]`・`[refreshOnNavigation]`・`[size]`）と `AD_SLOTS`

リアルタイム運用情報: `app-operation-real-time-legend` の直後、`@if (partialFailure())` の前に、Task 2 と同じ class で `[adSlot]="adSlots.realTime" [refreshOnNavigation]="false"` を置く。

列車位置情報: 本物の格子（`@else` の中の `tw-grid`）で、`app-train-location-station-panel` を新しい `div` で包み、`lg:tw-sticky lg:tw-top-0 lg:tw-col-start-2 lg:tw-row-start-1` を panel からこの `div` へ移す。`div` は `tw-flex tw-flex-col tw-gap-3`。その中に枠を `[adSlot]="adSlots.trainLocation" [refreshOnNavigation]="false" size="tall"`、class `tw-block tw-w-full lg:tw-order-last` で置く。スマホでは枠・駅のパネル・路線図の順（操作帯のすぐ下が枠）、PC では右の列で駅のパネルの下になる。骨組みの格子（`data-testid="train-location-skeleton"`）でも、駅のパネルの骨組みの前に `tw-h-[100px]` の `app-skeleton-bar` を `lg:tw-hidden` で置く（本物に替わるときにスマホで中身が下がらないため）。

- [ ] **Step 1: 失敗する spec を足す**

- リアルタイム運用情報: `it('凡例のすぐ下に、取り直さない広告枠を置く')` — `app-ad-placeholder` の直前の要素が `app-operation-real-time-legend`、`ins` の `data-ad-slot` が `8391993434`
- 列車位置情報: `it('駅のパネルと同じ列に、取り直さない広告枠を置く')` — 枠と `app-train-location-station-panel` が同じ親を持ち、枠の class に `lg:tw-order-last`、`ins` の `data-ad-slot` が `8830282365`
- 列車位置情報: `it('骨組みにもスマホの枠の高さを取っておく')` — 骨組みの中に `lg:tw-hidden` の 100px の骨組みがある

- [ ] **Step 2: 流して落ちることを見る**

Run: `npx jest --testPathPatterns=src/app/pages/operation/operation-real-time src/app/pages/train-location`
Expected: 足した 3 本が FAIL

- [ ] **Step 3: 上のとおりに置き、imports と（要れば）spec の `ADSENSE_TOKEN` を足す**

- [ ] **Step 4: 流して通ることを見る**

Run: Step 2 と同じ
Expected: PASS

- [ ] **Step 5: コミット**

`feat: :sparkles: リアルタイム運用情報と列車位置情報に広告枠を置く`

---

### Task 3b: ng2-adsense をやめ、自前の広告の要素にする（2026-12-16 ユーザー了承「置き換えてよい」）

ng2-adsense は 14.0.0（2024-04-18）から更新が無く、Angular 17 の頃の作り（`NgModule.forRoot`・コンストラクタの `@Inject`）のまま。使っているのは `<ins>` を描いて `adsbygoogle.push({})` を 1 回呼ぶ所だけなので、自前にする。

**Files:**
- Create: `src/app/shared/ad-placeholder/adsense-unit.component.ts`（テンプレートはインラインでよい）
- Test: `src/app/shared/ad-placeholder/adsense-unit.component.spec.ts`
- Modify: `src/app/shared/ad-placeholder/ad-slots.ts`（`export const AD_CLIENT = 'ca-pub-8923857677281403'` を足す）
- Modify: `src/app/shared/ad-placeholder/adsense-script-loader.ts`（`AD_CLIENT` を使う。script の URL の前半を定数 1 つにまとめ、src と重複の確かめの両方で使う）
- Modify: `src/app/shared/ad-placeholder/ad-placeholder.component.ts`・`.html`（`ng-adsense` を `app-adsense-unit` に替える。`AdsenseModule` の import を消す。コメントの「ng-adsense」も直す）
- Modify: `src/app/shared/ad-placeholder/ad-placeholder.component.spec.ts`（`ADSENSE_TOKEN` を消す）
- Modify: `src/app/app.config.ts`（`AdsenseModule.forRoot(...)` と import を消す。`importProvidersFrom` に残る `LoggerModule.forRoot` はそのまま）
- Modify: `package.json`・`package-lock.json`（`npm uninstall ng2-adsense --package-lock-only`。node_modules は本体の作業場所へのリンクなので、node_modules を触る形で流さない）
- Modify: Task 2 で `ADSENSE_TOKEN` を足した spec 4 本（`operation-route-diagram.component.spec.ts`・`timetable-formation.component.spec.ts`・`timetable-operation.component.spec.ts`・`timetable-station.component.integration.spec.ts`）から providers と import を消す
- `src/styles.scss` の `.adsbygoogle { text-align: center; }` は残す（自前の `ins` にも同じクラスを付ける）

**Interfaces:**
- Produces: `AdsenseUnitComponent`（selector `app-adsense-unit`、OnPush・standalone）。input `adSlot = input.required<number>()`。描くのは `<ins class="adsbygoogle" style="display:block" [attr.data-ad-client]="AD_CLIENT" [attr.data-ad-slot]="adSlot()" data-ad-format="auto" data-full-width-responsive="false">`（今の forRoot の `fullWidthResponsive: false` と ng2-adsense の既定 `adFormat: 'auto'`・`display: 'block'` に合わせる）
- `AdPlaceholderComponent` の input（`adSlot`・`refreshOnNavigation`・`size`）と外から見える動きは変えない。`@if (rendered())` と `@for (k of [renderKey()]; track k)` の中身を `app-adsense-unit` に替えるだけ

- [ ] **Step 1: 失敗する spec を書く**

`adsense-unit.component.spec.ts`:
- `it('ins に広告クライアントとユニットの ID を付ける')`: `adSlot` 12345 で、`ins.adsbygoogle` の `data-ad-client` が `ca-pub-8923857677281403`、`data-ad-slot` が `12345`、`data-ad-format` が `auto`、`data-full-width-responsive` が `false`
- `it('描いたあとに adsbygoogle へ 1 回だけ push する')`: `window.adsbygoogle` を空配列にしてから描き、`whenStable` 後に長さ 1。もう一度 `detectChanges` しても 1 のまま
- `it('push が投げても部品は壊れない')`: `window.adsbygoogle = { push: () => { throw new Error('blocked'); } }` で描いても例外が外に出ない（広告ブロッカーで push が投げることがある）
- `it('サーバーでは push しない')`: PLATFORM_ID `'server'` で `window.adsbygoogle` が増えない

- [ ] **Step 2: 流して落ちることを見る**

Run: `npx jest --testPathPatterns=src/app/shared/ad-placeholder`
Expected: 新しい spec が FAIL（部品が無い）

- [ ] **Step 3: 実装する**

`afterNextRender` の中で、ブラウザのときだけ `(window.adsbygoogle = window.adsbygoogle || []).push({})` を `try` で包んで呼ぶ。`catch` では何もしないが、理由（広告ブロッカー）をコメントに書く。`window.adsbygoogle` の型は、このファイルの中で `declare global` するか、局所の型で受ける。そのあと上の Files のとおりに差し替え、依存を外す。

- [ ] **Step 4: 流して通ることを見る**

Run: `npx jest --testPathPatterns=src/app/shared/ad-placeholder src/app/pages/operation/operation-route-diagram src/app/pages/timetable/timetable-formation src/app/pages/timetable/timetable-operation src/app/pages/timetable/timetable-station`
Expected: PASS。`grep -rn "ng2-adsense\|ADSENSE_TOKEN\|AdsenseModule" src` が何も返さない。`npx tsc -p tsconfig.app.json --noEmit` が通る

- [ ] **Step 5: コミット**

`refactor: :recycle: ng2-adsense をやめ、広告の要素を自前で描く`

---

### Task 4: トップ

**Files:**
- Modify: `src/app/pages/dashboard/dashboard.component.html`・`.ts`
- Test: `src/app/pages/dashboard/dashboard.component.spec.ts`（無ければ作る）

**Interfaces:**
- Consumes: Task 1 の `AdPlaceholderComponent` と `AD_SLOTS.top`

`app-dashboard-latest-sightings` を `div class="tw-flex tw-flex-col tw-gap-4"` で包み、その中で目撃情報の後ろに枠を置く。目撃情報の class（`tw-flex tw-flex-col [&>section]:tw-flex-grow`）に `tw-flex-grow` を足し、PC でもカードが左のタイルの高さまで伸びたままにする。枠の class は `tw-block tw-w-full tw-shrink-0 lg:[&>div]:tw-h-[178px]`（PC の高さ 178px は 12/16 に撮った試作の値。カードの下の空き 210px から gap 16px を引いた内側）。こうすると、スマホでは目撃情報と折りたたみの一覧の間、PC では右の列でカードの下になり、4 枚のタイルの隣には来ない。

- [ ] **Step 1: 失敗する spec を足す**

`it('最新の目撃情報の後ろに、トップの広告ユニットの枠を置く')` — `app-ad-placeholder` の直前の要素が `app-dashboard-latest-sightings`、`ins` の `data-ad-slot` が `7813861593`。
`it('4 枚のタイルと同じ列には置かない')` — `app-dashboard-quick-tiles` の親の中に `app-ad-placeholder` が無い。

- [ ] **Step 2: 流して落ちることを見る**

Run: `npx jest --testPathPatterns=src/app/pages/dashboard/dashboard.component`
Expected: FAIL

- [ ] **Step 3: 上のとおりに置く**

- [ ] **Step 4: 流して通ることを見る**

Run: Step 2 と同じ
Expected: PASS

- [ ] **Step 5: コミット**

`feat: :sparkles: トップの最新の目撃情報の下に広告枠を置く`

---

### Task 5: プライバシーポリシーと docs/design.md

**Files:**
- Modify: `src/app/pages/privacy-policy/` のテンプレート
- Modify: `docs/design.md`（246 行「広告は一旦外している」・343 行「ダッシュボードには当面広告枠を置かない」・548 行の表「広告枠 なし（当面）」・各ページの変更履歴）

- [ ] **Step 1: プライバシーポリシーに広告の節を足す**

書く中身は spec のとおり 2 点だけ: Google などの第三者が Cookie を使って広告を配信すること。利用者は Google の広告設定（https://adssettings.google.com/）で、個人に合わせた広告を止められること。既存の節の見出しと文体に合わせる。足したら natural-japanese（quick）と yomiyasu にかける。最後の確認はユーザー。

- [ ] **Step 2: docs/design.md を書き直す**

246 行の項は「広告は 2026-12 に戻した。置き場所とユニットは spec」に、343 行と 548 行はトップに置いたことに直す。各ページの変更履歴に「2026-12 — 広告枠を戻した」を足す。natural-japanese と yomiyasu にかける。

- [ ] **Step 3: プライバシーポリシーの spec があれば流す**

Run: `npx jest --testPathPatterns=src/app/pages/privacy-policy`
Expected: PASS

- [ ] **Step 4: コミット（画面の文言と docs は分ける）**

`feat: :memo: プライバシーポリシーに広告の節を足す`
`docs: :memo: 広告を戻したことを design.md に書く`

---

### Task 6: 実物で確かめる

コードは変えない。見つけたずれは、持ち主の Task に戻して直す。

- [ ] **Step 1: 置き場所と横スクロール**

`ng serve`（サンドボックス外・proxy は localhost:3011）で 10 か所を 390px と 1440px で開き、撮る。見ること: 枠が spec の場所にある、PC で最大幅 728px・真ん中、ダイヤグラムの左右の余白がカードとそろう、トップの PC でカードの下に収まり左右の列の高さが変わらない、列車位置情報の PC で図の高さが変わらない。1440px で開いてから 390px に縮め、`document.documentElement.scrollWidth <= innerWidth` を確かめる。

- [ ] **Step 2: 取り直し**

駅別時刻表で駅を替える・同じ駅を選び直す、リアルタイム運用情報で日付を替える。`ins.adsbygoogle` の要素が、前者は替わり、後の 2 つは替わらないことを `browser_evaluate` で確かめる。

- [ ] **Step 3: SSR とハイドレーション**

本番のビルドを SSR で直接開き、HTML に `ins.adsbygoogle` と `adsbygoogle.js` が無いこと、コンソールに NG0500 系・NG0509 が出ないことを見る。

- [ ] **Step 4: LCP と TBT**

駅別時刻表とトップで、master（広告なし）とこのブランチの LCP と TBT を Playwright の `PerformanceObserver` で 3 回ずつ測って並べる。spec の「読み込み方は測って決める」に当たる。ブラウザで後から足す今の方式で大きく悪くなっていなければそのまま、悪ければユーザーに数字を見せて相談する。数字は spec の「枠の作り」に書き足す。
