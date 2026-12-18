# 管理の画面を /admin にまとめる 設計

2026-12-18

## 何をするか

editor と manager が使う画面を、URL もソースの置き場所も `/admin` の下にそろえる。ナビの「管理」の見出しの下には、管理の画面をすべて並べる。トップにある「時刻表を投稿する」のパネルは外す。ダイヤと上り下りは、列車の入力の画面（`/admin/timetable/add`）の中で選べるようにする。

これは管理の画面を充実させる仕事の 1 つ目にあたる。このあと、2 つ目に定期ダイヤと運用の画面、3 つ目に編成と車両の画面を、それぞれ別の設計で作る。どちらも `/admin` の下に足す。

## なぜやるか

- 管理の操作が散らばっている。ナビにあるのは投稿管理と臨時ダイヤだけで、列車の追加・コピー・編集は `/timetable/add` などの閲覧用の時刻表の並びに、改造の記録の編集は `/records/formation/edit` に、目撃を投稿者ごとに見る画面は `/moderation/users/:userId` にある。
- これから定期ダイヤと編成の画面を足す。その前に置き場所を決めておかないと、散らばり方がひどくなる。
- トップの「時刻表を投稿する」のパネルは、ログインしていない人も含めて全員に出ている。ところが、押した先の追加画面は `timetableEditGuard` で editor と manager しか通さない。2026-10-23 に時刻表を書ける人を編集者に絞ってからは、ほとんどの人にとって押しても進めないボタンになっている。

## 目標

- 管理の画面の URL は、すべて `/admin/...` になる。
- 管理の画面のソースは、すべて `src/app/pages/admin/` の下にあり、ディレクトリ名・ファイル名・クラス名が URL と対応する。
- ナビの「管理」の下から、管理の画面すべてに 1 回で行ける。
- 古い URL を開くと新しい URL に転送され、matrix param と query param も引き継がれる。ブックマークや開いたままのタブが切れない。

## しないこと

- 定期ダイヤ・運用・編成・車両の新しい画面は作らない。2 つ目と 3 つ目の設計で扱う。
- API は変えない。
- 画面の見た目と動きは変えない。変わるのは URL と、ナビ・トップと、列車の入力の画面の操作帯と色の帯と、次の「管理の画面の見た目をそろえる」に書く所だけ。
- 全線時刻表の列車ごとのボタン（編集・コピー・削除・グループ）は消さない。押した先の URL が変わるだけ。

## 失敗とみなすこと

- 古い URL のブックマークや、編集者が開いたままのタブが 404 になる。
- 列車の入力の下書きが消える。下書きは localforage の `TimetableEditFormDraftStore` のキーで保存しているので、クラス名を変えてもこのキーは変えない。ほかに `withSettingsStorage` や `withOfflineSnapshots` のキーがあれば、同じく変えない。
- editor でも manager でもない人が、新しい URL から管理の画面に入れる。

## 決めたこと

### 入口の並べ方

3 つの案から B を選んだ（ユーザーが選んだ）。

| 案 | 中身 | 選ばなかった理由 |
|---|---|---|
| A | ナビには「管理」を 1 行だけ置き、まとめのページにカードで並べる | 毎日使う画面まで 2 回押すことになる |
| **B** | ナビの「管理」の見出しの下に全部並べる。まとめのページは作らない | （選んだ） |
| C | まとめのページを作り、よく使う 2 つだけナビにも残す | ユーザーが B を選んだ |

`/admin` そのものにはページを置かない。

`/admin/timetable/add`（列車の追加）も、ほかの管理の画面と同じく `/admin` の親ルートの `editorGuard` で守られる（次の「ガード」）。トップのカードにあった「権限がない人への案内」と「ログインしていない人へのログインの入口」の分岐は、カードごと無くなる。ログインしていない人は、ガードがログイン画面へ送る。

### 全線時刻表のボタン

全線時刻表の列車ごとのボタンは残し、押した先だけを `/admin/timetable/...` に変える（ユーザーが選んだ）。直したい列車を時刻表で見つけて、その場で押せる流れを残すため。管理の側に列車を探す一覧を作る案は採らなかった。

### トップのパネル

トップのアコーディオンから「時刻表を投稿する」を外す（ユーザーが了承した）。

### 列車の追加

ダイヤと上り下りを選ぶだけのページは作らず、列車の入力の画面（`/admin/timetable/add`）の中で選ぶ（2026-12-18 にユーザーが決めた）。選ぶだけのページを挟むと、入力までに 1 画面増えるため。

- 追加のときだけ、入力の画面の上に操作帯を置き、ダイヤの選択と上り・下りの切り替えを並べる。形は全線時刻表の操作帯にそろえる。ダイヤの選択肢は「定期ダイヤ」と「臨時ダイヤ」に分ける（臨時ダイヤは `CalendarService.findManySpecial` で取る）。
- 選び替えると、`/admin/timetable/add` の matrix param（`calendar_id`・`trip_direction`）を書き換える。入力の画面は今も matrix param が変わるたびに読み直すので、その動きを使う。下書きは直近の 1 件だけを、ダイヤと向きの組と一緒に持つ。選び替えた先で何も入力しなければ、元の組に戻ったときに戻せる。選び替えた先で入力すると、元の組の下書きは上書きされる（今の作りのまま）。
- URL に `calendar_id` が無いときは、操作帯だけを出し、入力のフォームは出さない（ユーザーが選んだ）。今日のダイヤを最初から選んでおく案は、違うダイヤに入力してしまうおそれがあるので採らなかった。
- コピーと編集（`copy`・`update`）にも同じ操作帯を置き、3 つの画面の構成をそろえる（2026-12-18 にユーザーが決めた）。
  - コピーは、いまある列車（`trip_block_id`）を初期値にして、`calendar_id` のダイヤに新しい列車を足す画面。コピー元は別のダイヤの列車でもよい。だからコピーでは足す先のダイヤを選べる。向きはコピー元の列車で決まるので、切り替えは出すが押せなくする。
  - 編集は、いまある列車を直す画面なので、ダイヤも向きも出すだけにして押せなくする。
- 入力のカードの上にあった、ダイヤと向きを出す色の帯（`app-calendar-band`）は 3 つの画面とも消す。操作帯の要約の行が同じことを出すため。平日は青・土休日は赤の色分けは、要約の行の左に同じ色の細い印を付けて残す（ユーザーが了承した）。
- `/admin/timetable` にはページを置かず、`/admin/timetable/add` へ転送する。
- 臨時ダイヤの画面の「上りの列車を追加」「下りの列車を追加」は、今と同じく `calendar_id` 付きで開く。
- 入力の途中（フォームに手で入力した内容がある）で操作帯のダイヤや向きを選び替えたら、切り替える前に確認を出す（ユーザーが決めた）。下書きは直近の 1 件だけなので、切り替えた先で入力すると元の入力が消えるため。入力が無ければ確認は出さない。

### 管理の画面の見た目をそろえる

管理の画面は作った時期がばらばらで、カードの幅・説明文・ボタンの位置・題の付け方がそろっていなかった。次の形にそろえる（2026-12-18 にユーザーが決めた）。

- 中身は全幅のカードに入れる。ページ名と同じ見出しはカードに置かない。
- ページの説明文は画面に置かず、ツールバーの「?」のヘルプに任せる（ユーザーが決めた）。公開しているページと同じ形にするため。投稿管理にあった説明文も消し、ヘルプの無かった改造の記録にはヘルプを足す。列車の入力のヘルプには、操作帯でダイヤと向きを選ぶことを書き足す。
- 作る・追加するボタンはカードの右上に置く（臨時ダイヤの今の形）。保存のように入力の最後に押すボタンは右下に置く。
- ツールバーの題は、ナビの名前と同じにする。臨時ダイヤ（今は「臨時ダイヤの管理」）、改造の記録（今は「改造の記録の編集」）、列車の追加（今は「列車を追加する」）。ナビに無いコピーと編集も同じ形にそろえ、列車のコピー・列車の編集にする（私の判断）。

### ガード

今の 3 つのガード（`timetableEditGuard`・`moderationGuard`・`managerGuard`）は、トークンと profile を取る、通す人かを見る、ログインしていなければ `return_to` を付けてログイン画面へ送る、それ以外は通知を出してトップへ戻す、という同じ流れで、違うのは通す人と通知の文だけだった。これを共通にする（ユーザーが了承した）。

- `core/guards/role.guard.ts` に、通す条件と通知の文を受け取ってガードを返す関数を 1 つ置く。
- それで `editorGuard`（editor と manager）と `managerGuard`（manager だけ）を作る。`timetableEditGuard` と `moderationGuard` は消す。
- `editorGuard` は `/admin` の親ルートに 1 回だけ付ける。新しい管理の画面を足すときに付け忘れない。manager だけの画面には `managerGuard` を重ねて付ける。
- 通知の文は、`editorGuard` が「管理の画面を開く権限がありません」、`managerGuard` が今の「改造の記録を編集する権限がありません」を、manager だけの画面が増えても通じる文に直したもの（文言は推敲してから決める）。
- `UserState` の `canEditTimetable` と `canModerate` は中身が同じ判定だが、ナビや全線時刻表のボタンの出し分けに使っているので、今回は触らない。

### 権限の割り当て

サイト全体の土台になるマスタは manager だけ、日々の入力は editor も書き換えられる、という線で分ける（ユーザーが了承した）。今あるものは変えない。2 つ目と 3 つ目の設計で足す画面も、この表に従う。

| 書き換えるもの | editor | manager | 状態 |
|---|---|---|---|
| 列車の追加・編集・コピー・削除 | ○ | ○ | 今のまま |
| 臨時ダイヤ（作成・編集・削除・運転日・運用・差し替える列車） | ○ | ○ | 今のまま |
| 投稿管理（新着・投稿者ごとの一覧・目撃の無効化と取り消し） | ○ | ○ | 今のまま |
| 投稿者の BAN・解除・手がかりの表 | × | ○ | 今のまま |
| 改造の記録 | × | ○ | 今のまま |
| 定期ダイヤの作成と、前のダイヤの終わりの日付 | × | ○ | 2 つ目で作る |
| 定期ダイヤの運用 | ○ | ○ | 2 つ目で作る |
| 祝日 | × | ○ | 2 つ目で作る |
| 編成と車両（追加・廃車・組成） | × | ○ | 3 つ目で作る |

祝日の登録に使う `POST /calendar-dates` は、臨時ダイヤの運転日と同じ口なので、今の API では editor にも開いている。祝日を manager だけにするには、API で運転日と祝日を見分けて別々に守る必要がある。これは 2 つ目の設計で扱う。

ナビの「管理」の下には、その人が開ける画面だけを出す。今回の 4 行のうち、改造の記録は manager にだけ出る。

### URL

| 今 | 新しい URL |
|---|---|
| （新） | `/admin/timetable`（ページは置かず `/admin/timetable/add` へ転送） |
| `/timetable/add` | `/admin/timetable/add` |
| `/timetable/copy` | `/admin/timetable/copy` |
| `/timetable/update` | `/admin/timetable/update` |
| `/timetable/special` | `/admin/special-timetable` |
| `/moderation` | `/admin/moderation` |
| `/moderation/users/:userId` | `/admin/moderation/users/:userId` |
| `/records/formation/edit` | `/admin/formation-modifications` |

`calendar_id`・`trip_direction`・`trip_block_id` は今と同じく matrix param で受ける。

### ナビ

「管理」の見出しの下に、次の順で並べる。

1. 投稿管理（`/admin/moderation`・editor と manager）
2. 列車の追加（`/admin/timetable/add`・editor と manager）
3. 臨時ダイヤ（`/admin/special-timetable`・editor と manager）
4. 改造の記録（`/admin/formation-modifications`・manager だけ）

改造の記録は、今は編成の記録のページのボタンからしか行けない。ナビに足しても、編成の記録のページのボタンは残す。

### ソースの置き場所と名前

ユーザーの指示で、URL に合わせてディレクトリとクラスの名前も変える。`pages/<feature>/<feature>-<sub>/` という今の並べ方に合わせ、次のようにする。

| 今 | 移した先 |
|---|---|
| （新） | `pages/admin/admin.route.ts` |
| `shared/timetable-post-card/` | 消す（「列車の追加」） |
| `pages/timetable/timetable-edit-form/` | `pages/admin/admin-timetable-edit-form/` |
| `pages/timetable/timetable-special/` | `pages/admin/admin-special-timetable/` |
| `pages/moderation/moderation-recent/` | `pages/admin/admin-moderation/` |
| `pages/moderation/moderation-user/` | `pages/admin/admin-moderation-user/` |
| `pages/records/records-formation-edit/` | `pages/admin/admin-formation-modifications/` |
| `pages/moderation/guards/`・`utils/` | `pages/admin/` の下の同じ名前のディレクトリ |

中のファイル・クラス・セレクタ・ストアの名前も、ディレクトリ名に合わせて付け替える（例: `TimetableSpecialComponent` → `AdminSpecialTimetableComponent`、`app-timetable-special` → `app-admin-special-timetable`）。保存のキーだけは変えない（「失敗とみなすこと」）。動かす画面で localforage のキーを持つのは、列車の入力の下書き（`TimetableEditFormDraftStore`）だけだった（2026-12-18 に `key: '` を検索して確かめた）。名前を付け替えたあとも、キーの文字列がこの値のままであることを spec で確かめる。

### 古い URL の転送

古い URL は、それぞれの今のルートの位置に `redirectTo` を置いて新しい URL へ送る。matrix param と query param を落とさないよう、関数の `redirectTo`（Angular の `RedirectFunction`）で組み直す。`/timetable/add;calendar_id=…;trip_direction=1` は `/admin/timetable/add;calendar_id=…;trip_direction=1` に、`/moderation/users/abc` は `/admin/moderation/users/abc` に着く。

### SSR とヘッダー

`app.routes.server.ts` の管理の行（`timetable/add` など）を `admin/**` の 1 行（`RenderMode.Client`・`NO_STORE`）にまとめる。古い URL の行も `RenderMode.Client`・`NO_STORE` のまま残し、転送はブラウザの中の `redirectTo` に任せる（私の判断）。サーバーは 200 で殻を返し、ブラウザで新しい URL に移る。管理の画面は sitemap に無く、検索に出す必要も無いので、サーバーから 301 や 302 を返す作りにはしない。

### そのほか直す所

- `layout/page-help/page-help.ts` のパスのキーを新しい URL にする。
- 使い方（`pages/guide/`）の `/timetable/special` へのリンクと、トップの「時刻表を投稿する」に触れた文があれば直す。
- 全線時刻表・臨時ダイヤ・過去の運用情報など、管理の画面へ遷移しているコードの行き先を新しい URL にする。

## 作る人に任せること

- 転送のルートをどこに書くか（各ページの route ファイルか `app.route.ts` か）。
- 古い URL の `redirectTo` を、`loadChildren` の外の今のルートの位置に置けるか、ルートを分け直すか。
- PR を分けるかどうかは、着手前にユーザーに聞く。

## 確かめ方

- 動かしたファイルに対応する spec だけを流す（client の jest は全体を流さない）。
- 古い URL 7 つそれぞれについて、matrix param か query param を付けて開き、新しい URL に同じ値で着くことを spec で確かめる。
- editor・manager・一般の利用者・ログインしていない人で、ナビの「管理」の並びと、新しい URL に入れるかどうかを確かめる。
- 手元の画面で、列車の追加・コピー・更新・臨時ダイヤ・投稿管理・改造の記録を一通り開き、下書きが前と同じように戻ることを確かめる。
- `npm run lint` と `npm run build:prod` が通る。
