# 色の役目をそろえる（設計）

- 日付: 2026-12-26
- 枝: `feat/color-roles`

## 目的

ページや部品ごとに色の付け方がバラバラで、サイト全体がまとまって見えない（2026-12-26、ユーザーの指摘）。役目ごとに色を 1 つに決め、全ページをそれにそろえる。見た目が変わるページがあってよい（ユーザーが「案 2」を選んだ）。

## いまの状態（2026-12-26 の全数の洗い出し）

色の付け方が 4 通りある。トークン（`var(--color-*)`・`tw-*-ink` など）、Tailwind の段（`tw-text-red-800`・`tw-bg-grey-100`・`tw-bg-accent-50` など）、16 進や `rgb()` の直書き、Material の `color` 属性である。決まりの外にあるものは次のとおり。ファイルと行は `.context/color-audit/`（手元だけ）にある。

- エラー・失敗・削除の赤が 6 種類ある。Material の warn（#f44336）は白地で 3.68:1 しかない。
- 平日・土休日の帯が Bootstrap の `rgb(66,139,202)`・`rgb(217,83,79)` に白い字で、3.63:1 と 3.96:1 しかない。同じ 2 色が編集画面の帯・行路図・ダイヤグラムにも直書きされている。admin の祝日は `red-700`・`blue-700` で、暦の `--color-sunday`・`--color-saturday` と別の色である。
- 紺の塗りの上の字が `tw-text-white` と `paper` に割れている。列車位置情報の駅の丸が塗り専用の `--color-accent` を紙の上の輪郭に使っている。
- リンクは `.app-link`（`--color-structure`＋下線）が決まりだが、9 か所でしか使っていない。塗りの上の字の `accent-ink` をただのリンクの色にしている所が 9 か所、`primary-500` が 7 か所ある。
- 灰がトークンのほかに `grey-100〜400` の段と直書き（#bdbdbd・#e0e0e0・#eeeeee・#8a8a8a・#9e9e9e・#666666）で付いている。運用表の回送の矢印は 1.88:1 しかない。
- トグル（slide-toggle）とチェックボックスが、紺（`color` なし）とオレンジ（`color="accent"`）に割れている。
- admin の注意書きの `tw-text-orange-800` が 3.08:1 しかない。
- mat-icon-button の 2 か所（時刻表の 2 ページの行の矢羽根）で、`tw-text-muted` が Material の color に負けている疑いがある。
- 効かない class（Tailwind が作らないもの）は 0 件だった。

## やること・やらないこと

やること:

- 役目ごとのトークンを決め、design.md の「Theme」と「色の掟」に書く。
- 全ページの色を役目ごとのトークンへ書き換える。
- トークンの外の色を落とす試験（守り）を足し、あとで足すページも崩れないようにする。

やらないこと:

- 意味を持つ色は変えない。運用の群の色、種別の色、鮮度の赤と緑、裏付けの緑、車両の絵の色表（`pages/records/shared/livery.ts`）がそれにあたる。
- ブランドの 2 色（`--color-structure`・`--color-accent`）の値は変えない（design.md の「改変禁止」）。
- 画面の並びや大きさは変えない。

失敗とみなすこと:

- 意味を持つ色（群・種別・鮮度）が変わる。
- コントラストが今より下がる所が出る。

## 作り方（3 案から A を選んだ）

- **A（採用）: 決まり → 守り → 書き換え。** 先にトークンと決まりを足し、守りの試験を入れてから、役目ごとに書き換える。決まりが無いまま直すと、またずれるため。
- B: ページごとに直す。ページ単位で確かめやすいが、決まりが無いのでページ同士がまたずれる。
- C: 守りの試験だけ先に入れる。安いが、エラーの色のように決まりの無い役目は、寄せる先が決まらない。

PR は 1 本にし、役目ごとにコミットを分ける。

## 役目ごとの色

コントラストは WCAG の式で計算した値（`.context/contrast.mjs`）。design.md に値があるものは、その値と一致している。

| 役目 | トークン | 値 | 使い方 | コントラスト |
|---|---|---|---|---|
| エラー・失敗・削除の字と線 | `--color-danger`（新） | `#b7191c`（`oklch(50% 0.19 27)`） | mat-error・warn のボタン・admin の誤りの文・削除の印。Material の warn のパレットもこの色にする | 白地 6.63:1・paper-2 6.02:1 |
| エラーの帯の地 | `--color-danger-wash`（新） | `#fdecec` | 投稿フォームのエラーの帯・admin の誤りの地。字は `--color-danger` | 5.80:1 |
| 平日の帯 | `--color-band-weekday`（新） | `#1d4ed8`（`--color-saturday` と同じ値） | 平日の帯の地。字は白 | 6.70:1 |
| 土休日の帯 | `--color-band-holiday`（新） | `#b7191c`（`--color-sunday` と同じ値） | 土休日の帯の地。字は白 | 6.63:1 |
| 日曜・祝日・土曜の字 | `--color-sunday`・`--color-saturday`（既存） | 既存のまま | admin の祝日の `red-700`・`blue-700` もこれにする | — |
| 注意（admin の注意書きなど） | `--color-accent-deep`（既存） | `#bc2f00` | `tw-text-orange-800` を置き換える | 白地 5.92:1 |
| 走行中・まもなくの行の地 | `--color-accent-wash`（新） | `#fdefe7`（いまの `accent-50` と同じ値） | `tw-bg-accent-50` を置き換える | ink 15.84:1・muted 4.92:1 |
| リンク | `.app-link`（既存） | `--color-structure`＋下線 | `accent-ink`・`primary-500` のリンクを置き換える。親の色に従う `[color:inherit]` は、種別や札の中のリンクに限って残す | — |
| 紺の塗りの上の字 | `--color-paper`（既存） | — | `tw-text-white` を置き換える | 16.46:1 |
| オレンジの塗りの上の字 | `--color-accent-ink`（既存） | — | いまのまま（色の掟 2） | 6.38:1（design.md） |
| 選択中の印（紙の上） | `--color-accent-deep`（既存） | — | 駅の丸の `outline: var(--color-accent)` を置き換える | 白地 5.92:1 |
| UI の枠・回送の線や矢印 | `--color-rule-strong`（既存） | `#808693` | `grey-400`・`#bdbdbd` の線や矢印を置き換える | 白地 3.65:1 |
| 区切り線・補助線 | `--color-rule`（既存） | — | `grey-200/300`・`#e0e0e0`・`#eeeeee` の線を置き換える（装飾なので 3:1 の対象外） | — |
| 沈める面・灰の地 | `--color-paper-2`・`--color-paper-3`（既存） | — | `tw-bg-grey-100`・`grey-400` の地・`#e0e0e0` の地を置き換える | muted on paper-3 4.63:1 |
| 種別色の無い列車の灰 | `--color-trip-class-fallback`（新） | `#666666` | `#8a8a8a`・`#9e9e9e`・行路図の FALLBACK_COLOR を置き換える。字は白 | 5.74:1 |
| 本文・札の暗い字 | `--color-ink`（既存） | — | 運用番号の札などの `tw-text-black` を置き換える（色の掟 5 の暗色の字） | — |
| アイコンボタンの色 | 各トークン | — | `mat.icon-button-overrides((icon-color: …))` で付ける。`tw-text-*` や `!tw-text-*` で付けない | — |
| トグル・チェックボックス | Material の primary（紺） | — | `color="accent"` を外し、紺にそろえる | — |
| 読み込み中の線（mat-progress-bar） | Material の accent（オレンジ） | — | いまのまま。`color` の無い 1 か所（train-picker）も `color="accent"` にそろえる | 飾りなので対象外 |

### トークンの書き方

- 値が同じトークン（`--color-danger`・`--color-band-holiday`・`--color-sunday`・`--color-recency-today` はどれも `#b7191c`）は、`var()` で互いを参照せず、それぞれに値を書く。意味の違う色を、片方の変更で一緒に動かさないため。同じ値であることはコメントに書く。
- Material の warn は、`mat.m2-define-palette` に渡す自前のパレット（`$sotetsu-lab-v3-client-warn-palette`）にする。500 と 700 を `#b7191c`、ほかの段は同じ色相で明るさを変えた値にし、contrast は白にする。こうすると mat-error の字・warn のボタン・mat-form-field の誤りの下線がまとめて変わる。
- トグルとチェックボックスは `color` を外すと primary（紺 `#001556`、`styles.scss` の primary のパレット）で描かれる。書き換えたあと、実物で色を測る。

### 描画の色

- ダイヤグラムと行路図の SVG のうち、画面に出すだけのものは `var(--color-*)` か `tw-fill-*`・`tw-stroke-*` にする。
- 画像として書き出すもの（行路図の書き出し）は、CSS の変数が書き出し先で効かない恐れがあるので、`src/app/core/constants/drawing-colors.ts` に色の値を集め、対応するトークンの名前をコメントに書く。画面と書き出しを同じ部品で描いているなら、その部品は定数ファイルの値を使う。書き出しの方式（SVG のシリアライズか canvas か）は作る人が確かめる。
- 平日・土休日の帯の色を描画で使う所（編集画面の帯・行路図・ダイヤグラムの凡例）も、この定数ファイルかトークンにそろえる。ダイヤグラムの現在時刻の線は、土休日の帯と同じ値の直書きだが意味が別なので、`--color-danger` でなく描画の定数に「現在時刻」として置く。

### 私（Claude）が決めたこと

ユーザーは作り方 A を選び、次の 3 つは私の推しのまま進めてよいと受け取った。違えば直す。

1. トグルとチェックボックスは紺にそろえる。オレンジは「主な操作」と「選択中のチップ」に取っておく。
2. 読み込み中の線はオレンジのまま残す。
3. 平日と土休日の帯は、地を濃くして白い字を読めるようにする。いまの「色の帯」の印象を残せるため。

ほかに私が決めたこと:

- エラーの赤は鮮度の赤・日曜の赤と同じ値を使う。サイトの赤を 1 色にするため。ただしトークンの名前は分け、意味を取り違えないようにする。
- 種別色の無い列車の灰は `#666666` にする（白い字で 5.74:1）。muted（`#60697a`）は字の色なので、塗りには使わない。
- SVG の描画（ダイヤグラム・行路図）も、画面だけに出すものは `var(--color-*)` か `tw-fill-*`・`tw-stroke-*` にする。画像として書き出す行路図は CSS の変数が効かないので、色の値を 1 つの定数ファイルに集め、トークンと同じ値をコメント付きで置く。

## 守りの試験

`src/app/design-color-literal.spec.ts` を足す（`design-text-color.spec.ts` と同じ形）。`src/app/**/*.{ts,html,scss}`（`*.spec.ts` を除く）と `src/styles.scss` を読み、次のものがあれば落とす。色の直書きは `.component` でない util（例: 行路図の `operation-route-diagram-build-band-view-models.util.ts` の FALLBACK_COLOR）にもあるので、ファイル名で絞らない。

- Tailwind のパレットの段の色: `tw-(text|bg|border|fill|stroke|ring|outline|decoration)-(grey|gray|red|blue|orange|green|yellow)-\d+`（`!`・`hover:` などの接頭辞つきも）。
- `tw-text-white`・`tw-text-black`・`tw-bg-black`。
- 16 進・`rgb()`・`rgba()`・`hsl()` の直書き。
- `color="accent"`。例外は `mat-progress-bar` だけ。
- `tw-bg-accent-50`・`tw-bg-primary-50` など、トークンに無い段のブランド色（`accent-500`・`primary-500` は塗りとして残す）。

例外は spec の中に、ファイルの名前と理由を添えて並べる。数の上限は置かない。初めから例外にしてよいのは次のものに限り、ほかは書き換えて消す。

- `src/tokens.css`（トークンの定義そのもの）
- `src/styles.scss` の M2 パレットの定義
- `pages/records/shared/livery.ts`（車両の絵の色表。描画データ）
- 新しく作る描画用の色の定数ファイル `src/app/core/constants/drawing-colors.ts`（下の「描画の色」）
- 運用の群の色（`shared/operation-number-tag` の `operationNumberColor` の色表）と種別の色の定義
- `src/index.html` の `theme-color`（HTML のメタ）

## 作る人に任せること

- 役目ごとのコミットの分け方と順番。先にトークンと design.md、次に守りの試験（初めは例外の一覧で通す）、そのあと役目ごとに書き換えて例外を減らす、の順を勧める。
- 運用の群の色・種別の色の定義がどのファイルにあるかの確認と、例外への登録。
- `[color:inherit]` を残すリンクの見極め。
- 書き換えたページを、360px と 1280px で前後を撮って見比べること。ロック済みのページ（client の memory「ロック済みページの基準」）に触るときは、その基準を先に読む。
- 時刻表の 2 ページの矢羽根の `tw-text-muted` は、負けているかどうかに関わらず `mat.icon-button-overrides` に切り替える（アイコンボタンの色の決まりにそろえるため）。

## 確かめ方

- 守りの試験と、既存の `design-*.spec`・`button-voice.spec` がすべて通る。
- 書き換えた部品の試験が端末の時刻帯と UTC の両方で通る。
- 主なページ 12 枚（トップ・リアルタイム運用・運用表・編成別時刻表・運用別時刻表・全線時刻表・駅別時刻表・編成の記録・運用の記録・列車位置情報・ダイヤグラム・過去の運用情報）と admin の各ページを 360px で撮り、前後を見比べる。意味を持つ色が変わっていないことも見る。
- 表の「コントラスト」の列の組み合わせ（字の色と地の色）を、書き換えたあとの実物で getComputedStyle で測り、`.context/contrast.mjs` で比を出して表の値と合うことを見る。機械の試験にはしない。
