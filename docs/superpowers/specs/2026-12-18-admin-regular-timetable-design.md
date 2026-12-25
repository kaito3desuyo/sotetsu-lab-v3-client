# 定期ダイヤ・運用・祝日の管理の画面 設計

2026-12-18

- API の設計: api の `docs/superpowers/specs/2026-12-18-regular-timetables-design.md`（以下「API 設計」）。口・検査・エラーはそちらが正
- 管理の画面の決まり: `docs/superpowers/specs/2026-12-18-admin-section-design.md`（以下「管理の設計」）。「管理の画面の見た目をそろえる」に従う。「権限の割り当て」は、この設計に合わせて 2026-12-18 の追記で直す（後述）
- ユーザーと決めたこと: api の `.context/regular-design-brief.md` と、この設計の見直しで 2026-12-18 に決めたこと

## 何をするか

管理の設計が「2 つ目」とした、定期ダイヤと運用の画面を作る。あわせて、臨時ダイヤの画面の運転日の書き込みを、API の新しい日付の口に移す。

| URL | 中身 | 開ける人 |
|---|---|---|
| `/admin/regular-timetable` | 定期ダイヤの一覧と、改正を作る・日を動かす・取り消す | editor・manager（改正の操作は manager にだけ出す） |
| `/admin/regular-timetable/:calendarId` | 1 つの定期ダイヤの運用番号と、前のダイヤとの違い | editor・manager |
| `/admin/holidays` | 祝日の一覧と、足す（貼り付けでまとめて）・消す・そろえる | manager |
| `/admin/special-timetable`（今のページ） | 運転日の書き込みを新しい口へ移す。作成・編集・削除・差し替える列車のボタンは manager にだけ出す | editor・manager（今のまま） |

## なぜやるか

- 改正と祝日は、今はユーザーが DB クライアントで手で入れている。次の改正は 2027-03-13 で、列車の打ち直しは 2 週間前から始まるので、改正のダイヤと運用番号はその前に要る。
- 改正ごとに運用番号が増減する。前のダイヤの番号を写して、違う所だけを足し消しできれば、100 行近くを打ち込まずに済む。
- API の日付の書き込みが `/v3/calendars/:id/dates` の 1 つにまとまり、臨時の `PATCH` の `operatingDates` は client を移したあとで消える（API 設計 7.11）。

## 目標

- manager が、始まりの日を入れて「改正を作る」を押すだけで、平日ダイヤと土休日ダイヤの組ができる。
- editor が、定期ダイヤの運用番号を、貼り付けでまとめて足し、選んでまとめて消せる。
- 運用の画面で、前のダイヤから足した番号・消した番号が分かる。
- manager が、祝日を貼り付けでまとめて足し、1 日ずつ消せ、そろっていない日が一覧で分かる。
- 臨時ダイヤの画面で、運転日を足す・外すのが新しい口で動く。

## しないこと

- 列車の写し。列車は列車の入力の画面で打ち直す。
- 終夜運転・JR渋谷駅工事臨時ダイヤ（曜日を持たない古い定期）を臨時ダイヤに作り替えること。
- 使い方のページ（`pages/guide/`）への手順の追加。改正は年に 1 回の manager の作業なので、ヘルプの説明で足りると見る。

## 失敗とみなすこと

- editor が祝日のページを開ける。editor に「改正を作る」や臨時ダイヤの作成・編集のボタンが出る。
- 改正を作ったのに、ほかのページのダイヤの選択肢に新しい組が出ない（`CalendarListState` が古いまま）。
- 運用や祝日をまとめて足したとき、何が足され何が足されなかったかが分からない。
- 422 の理由が「保存できませんでした」としか出ない。
- 祝日の片側だけを書いて止まったのに、画面がそれを知らせない。

## ページ 1: 定期ダイヤの一覧（`/admin/regular-timetable`）

editor にも見せる（設計者の判断。API 設計 8 章）。editor が書ける運用の画面へ行く道を、ここから作るためだ。

### 見た目

全幅のカード 1 枚に、改正ごとのまとまりを新しい順に並べる。「改正を作る」はカードの右上に置く（管理の設計「管理の画面の見た目をそろえる」。今の臨時ダイヤの画面 `admin-special-timetable.component.html:29-39` と同じ位置）。

```
┌───────────────────────────────────────────────┐
│                                   [改正を作る] │  ← manager にだけ出す
│ 2027/3/13 改正                            [⋮] │  ← ⋮: 改正の日を変更・取り消し（manager）
│   平日ダイヤ    2027/3/13〜     運用 105・列車 0  › │
│   土休日ダイヤ  2027/3/13〜     運用 94・列車 0   › │
│ ─────────────────────────────────────────── │
│ 2026/3/14 改正                                 │
│   平日ダイヤ    2026/3/14〜2027/3/12  運用 105・列車 1869 › │
│   土休日ダイヤ  2026/3/14〜2027/3/12  運用 94・列車 1609  › │
│ ─────────────────────────────────────────── │
│ 2023/3/18 改正                                 │
│   平日ダイヤ    …                              │
│   2023年11月JR渋谷駅工事臨時ダイヤ  曜日の指定なし …  › │
│   土休日ダイヤ  …                              │
└───────────────────────────────────────────────┘
```

- 1 行を選択すると、そのダイヤの運用の画面（ページ 2）へ移動する。
- まとまりは `startDate` で作る。`dayPattern` が `other` の行（古い疑似臨時）は、同じ `startDate` のまとまりに入れ、「曜日の指定なし」と添える。手元の写しでは 4 行とも、同じ期間の平日・土休日の組と `startDate` が同じだった（API 設計 7.4）。改正の操作は `other` の行に触らない（API 設計 8 章）。
- 「⋮」は、いちばん新しい改正で、始まりの日が今日より後のときだけ manager に出す（API 設計 7.6・7.7 の条件）。
- 行は `GET /v3/calendars?kind=regular` の 1 行に当たる（API 設計 7.3）。

### 改正を作る ダイアログ

```
改正を作る                                        [×]
  始まりの日  [2027/03/13      ]
  [✓] 運用番号を前のダイヤから写す
  [✓] 始まりの日以降の祝日を前のダイヤから写す

  前のダイヤ（平日ダイヤ・土休日ダイヤ 2026/3/14〜）は、
  終わりの日が 2027/3/12 になります。
                                  [キャンセル] [作成]
```

- 始まりの日は今日より後だけを選べる（API 設計 7.5 の検査）。日付を選ぶと、下の文の終わりの日が変わる。
- 名前の欄は置かない。名前は前のダイヤから写すだけで変えない（API 設計 8 章）。
- 2 つのチェックは最初から入れておく。改正の手作業では毎回どちらも写していた（brief）。
- 「作成」で `POST /v3/calendars/revisions`。成功したら「改正を作成しました」と通知し、一覧を読み直し、`CalendarListState` を取り直す（後述「ほかのページへの反映」）。
- 改正をまたぐ臨時ダイヤがあると 422 になる（API 設計 7.15）。API の文をダイアログの中に出す。

### 改正の日を変更 ダイアログ

始まりの日の欄 1 つと、前のダイヤの終わりの日が変わることを示す文だけを置く。`PATCH /v3/calendars/revisions/:startDate`。

### 改正の取り消し

確認のダイアログ（`ConfirmDialogService`。臨時ダイヤの削除と同じ部品。`admin-special-timetable.component.ts:216`）で「2027/3/13 改正を取り消します。平日ダイヤと土休日ダイヤ、その運用と祝日を削除し、前のダイヤの終わりの日を空にします。」と出してから `DELETE /v3/calendars/revisions/:startDate`。列車がある改正では「取り消し」を押せなくしておく（`tripCount` が 1 以上）。押せても API が 422 で断るので、画面の判定は案内のためだけにする。

## ページ 2: 運用（`/admin/regular-timetable/:calendarId`）

### 見た目

ツールバーの題は「定期ダイヤ」（ナビの名前と同じ。管理の設計）。

```
┌ 2027/3/13 改正 平日ダイヤ（2027/3/13〜）──────────┐
│                                [まとめて追加]  │  ← カードの右上
│ 前のダイヤ（2026/3/14 改正）との違い             │
│   追加  91K 92K                                │
│   削除  37G                                    │
│ ───────────────────────────────────────────── │
│ [□] すべて選択           選択中 0 件 [選択した運用を削除] │
│ [□] 01K   [□] 02K   [□] 03K   …                │  ← 番号順の格子
│ …                                              │
└───────────────────────────────────────────────┘
```

- 見出しの行に、どの改正のどちらのダイヤかを出す。ページ名と同じ見出しは置かない（管理の設計）。
- 運用番号は `GET /v3/operations/calendar/:calendarId`（今の臨時ダイヤの運用ダイアログと同じ取得。`admin-special-timetable.service.ts:153-158`）で取る。API は並び順を付けずに返す（API 設計 7.8）ので、臨時の運用ダイアログと同じ `localeCompare(…, 'ja', { numeric: true })` で並べる（`admin-special-timetable-operations.component.ts:60-66`）。
- 足した直後の取得は、`CalendarService` の書き込みが `invalidate('timetable')` を呼び（`libs/calendar/usecase/calendar.service.ts:116-119`）、この取得が `requestCache('timetable')` を付けている（`libs/operation/infrastructure/queries/operation.query.ts:77-89`）ので、ブラウザのキャッシュを使わない。API の側も共有キャッシュを通さずに毎回読む（API 設計 7.8）。足した運用はそのまま一覧に出る。
- 100 行を超えるので、1 行 1 番号の縦の並びでなく、チェックボックス付きの格子にする。360px では 3 列、広い幅では列を増やす。
- 「選択した運用を削除」は、入力の最後に押す保存のボタンではないので、右下でなく格子の上の操作の行に置く。押す前に確認を出し、`DELETE /v3/calendars/:calendarId/operations`（body `{ operationIds }`）。

### 前のダイヤとの違い

「前のダイヤ」は、`kind=regular` の一覧のうち、同じ `calendarName` で、`startDate` がこのダイヤより前でいちばん新しいもの（brief「同じ名前の前のダイヤ」）。無ければ、この部分を出さない。

- 追加: このダイヤにあって、前のダイヤに無い番号
- 削除: 前のダイヤにあって、このダイヤに無い番号

両方とも番号順に並べ、どちらも空なら「違いはありません」と出す。計算は I/O を持たない関数にして `utils/` に置く。

### まとめて追加 ダイアログ

```
運用番号をまとめて追加                            [×]
  ┌────────────────────────────┐
  │ 01K 02K 03K               │  ← 複数行の入力欄
  │ 91K                       │
  └────────────────────────────┘
  空白・改行・カンマで区切って入力してください。

  追加する運用 3 件: 02K 03K 91K
  既にある運用 1 件（追加しません）: 01K
  重複 0 件
                                  [キャンセル] [追加]
```

貼り付けた文字列は次の順で整える。

1. Unicode の NFKC で正規化し、英字を大文字にする（全角の「０１Ｋ」を「01K」にそろえる）。
2. 空白（改行・タブを含む）・カンマ・読点で区切る。区切りは今の臨時の運用ダイアログ（`/[\s,、，]+/`。`admin-special-timetable-operations.component.ts:94-98`）と同じにし、空の欄は捨てる。
3. 入力の中の重複は 1 つにまとめ、「重複」として件数と番号を出す。
4. このダイヤに既にある番号は外し、「既にある運用」として出す。
5. 10 文字を超える番号は、エラーとして出し、「追加」を押せなくする（API の DTO が空白なし・10 文字までを受ける。api `add-operations.dto.ts:13-20`）。
6. 残りが 0 件か 200 件を超えるときも「追加」を押せなくする（API 設計 7.8 の上限）。

「01K」と「1K」のような桁の違いはそろえない。運用番号の書き方は群ごとに違い、どちらが正しいかを画面では決められないためだ。プレビューに番号を並べるので、入力した人が目で確かめる。

「追加」で `POST /v3/calendars/:calendarId/operations`。成功したら「運用を N 件追加しました」と通知し、一覧と違いを読み直す。

## ページ 3: 祝日（`/admin/holidays`）

祝日は「平日ダイヤの運休日」と「土休日ダイヤの運転日」という 2 つの事実で、API はダイヤごとに日付の口（`/v3/calendars/:id/dates`）で書く（API 設計 7.9・7.10）。このページは、2 つを並べて見せ、2 つの口を順に呼ぶ。

### 見た目

```
┌──────────────────────────────────────────────┐
│ [‹] 2027 年 [›]                      [祝日を追加] │
│ 1/1（金） 元日                              [⋮] │
│ 1/2（土） 年末年始                          [⋮] │
│ …                                              │
│ 3/22（月） 休日   ⚠ 土休日ダイヤのみに登録されています [⋮] │
│ …                                              │
└──────────────────────────────────────────────┘
```

- 年を 1 つ選んで、その年の 1/1〜12/31 を `GET /v3/calendars/holidays?from=&to=` で取る。初めて開いたときは今年を出す。
- 「祝日を追加」はカードの右上（管理の設計）。年の切り替えは同じ行の左に置く。
- そろっていない日（`status` が `aligned` でない日。API 設計 7.9）は、行に警告の記号と理由を出す。理由の文は status ごとに決める（例: `holiday-only` は「土休日ダイヤのみに登録されています」、`type-mismatch` は「平日ダイヤと土休日ダイヤの登録が逆です」、`no-pair` は「この日を含む定期ダイヤの組がありません」）。文言は推敲してから決める。
- 「⋮」には「削除」と、`weekday-only`・`holiday-only` の日だけ「そろえる」を出す。「そろえる」は、欠けている側のダイヤに `POST /v3/calendars/:id/dates` で同じ日を足す。memo は残っている側の memo を写す（設計者の判断。API 設計 8 章）。`type-mismatch` は、逆の側を消してから足し直すよう案内の文だけを出す。

### 祝日を追加 ダイアログ（貼り付けでまとめて）

```
祝日を追加                                        [×]
  ┌────────────────────────────┐
  │ 2028/1/1,元日              │  ← 複数行の入力欄
  │ 2028/1/10,成人の日          │
  │ 2028-02-11 建国記念の日     │
  └────────────────────────────┘
  1 行に 1 日、日付と名前を入力してください。

  追加する日 3 件
    2028/1/1（土） 元日         → 2026/3/14 改正の組
    …
  既に祝日の日 0 件・組の無い日 0 件・読めない行 0 件
                                  [キャンセル] [追加]
```

1 日だけを足すときも、このダイアログに 1 行入れる。

入力の読み方:

1. 1 行を 1 日とする。空の行は捨てる。
2. 行の頭の日付は `YYYY/M/D` と `YYYY-MM-DD` を受ける。内閣府の祝日の CSV の行（`2027/11/23,勤労感謝の日`。api の `db/seeds/data/syukujitsu.csv` と同じ形）を、そのまま貼れるようにする。
3. 日付のあとの区切り（カンマ・タブ・空白）の後ろを名前（memo）とする。名前は省ける。
4. 日付として読めない行は「読めない行」として出し、「追加」を押せなくする。
5. 同じ日が 2 回あれば 1 つにまとめ、件数を出す。

送り方:

- 日付ごとに、その日を期間に含む平日ダイヤと土休日ダイヤを、`kind=regular` の一覧の期間から決める。組が無い日は「組の無い日」として外す。改正をまたいで貼ったときは、組ごとに分けて送る。
- すでに `aligned` の日は「既に祝日の日」として外す。片側だけの日は、欠けている側だけに送る。
- 組ごとに、先に土休日ダイヤへ `POST /v3/calendars/:id/dates`、そのあと平日ダイヤへ同じ日を送る。この順は API 設計 7.15 による（平日ダイヤを先にすると、両方を親にした臨時の運転日が無効になり 422 になる）。
- 途中で失敗したら、そこで止めて、API の文と「一部の日が片側だけに登録されている場合があります。一覧の警告を確認してください」を出し、一覧を読み直す。片側だけの日は一覧に警告として出るので、「そろえる」で直せる。

### 削除

確認を出してから、先に平日ダイヤ、そのあと土休日ダイヤへ `DELETE /v3/calendars/:id/dates`（body `{ dates: [date] }`）を送る。消すのは行のある側だけにする。順は足すときの逆（API 設計 7.15）。

### 過ぎた日

過ぎた日を含めて追加・削除するときは、確認のダイアログで「過去の日付が含まれています。過去の運用情報の表示が変わります」と出す（API は書ける。API 設計 7.16 で `sighting-date` のタグも捨てる）。

## 臨時ダイヤの画面の移し替え

### 運転日の書き込み

今の作成・編集のダイアログは、運転日を `operatingDates` に入れて、作成は `POST /v3/calendars`、編集は `PATCH /v3/calendars/:id` で丸ごと送っている（`admin-special-timetable-form.component.ts:188-200`）。期間と曜日でまとめて入れる補助（`admin-special-timetable-dates-helper`・`utils/expand-operating-dates.util.ts`）も、結果を同じ `operatingDates` の signal に足す（`admin-special-timetable-form.component.ts:123-125`・`:165-186`）。

- 作成は今のまま `POST /v3/calendars` に `operatingDates` を入れて送る。API は作成の `operatingDates` を残す（API 設計 7.11）。
- 編集は、ダイアログを開いたときの運転日と、保存するときの運転日の差を取り、次の順で送る。
  1. 外した日があれば `DELETE /v3/calendars/:id/dates`
  2. 名前・親・運用の扱いが変わっていれば `PATCH /v3/calendars/:id`（`operatingDates` を入れない）
  3. 足した日があれば `POST /v3/calendars/:id/dates`
- この順にするのは、親を外すときは先にその親の日を外し、親を足すときはあとでその親の日を足す必要があるため（どの親も有効でない日は API が 422 にする。API 設計 7.10）。
- 途中で失敗したら、そこで止めて API の文を出し、臨時ダイヤの一覧を読み直す。ダイアログは閉じず、読み直した運転日で差を取り直せるようにする。
- 補助（期間と曜日でまとめて入れる）の計算は変えない。結果をダイアログの中の運転日に足すところまでは今のまま、保存のときだけ上の口に分けて送る。

この移し替えを出したあと、API の別の PR で `PATCH` の `operatingDates` が消える（API 設計 7.11）。client を先に出す。

### ボタンの出し分け

臨時ダイヤの作成・編集・削除・差し替える列車は manager だけになる（API 設計 7.12）。今の一覧（`admin-special-timetable.component.html:29-39`・`:89-173`）で、次のように出し分ける。判定は `UserState.isManager`（`global-states/user.state.ts:45`）。

| ボタン | editor | manager |
|---|---|---|
| 臨時ダイヤを作成 | 出さない | 出す |
| 編集・置き換える列車・削除 | 出さない | 出す |
| 上り・下りの列車を追加、運用の割り当て | 出す | 出す |
| 運用（ダイアログ。足す・消す・親の運用を写す） | 出す | 出す |

ページの開ける人（`editorGuard`）は変えない。editor も一覧を見て、列車の追加と運用の画面に進める。

## ルートとガード

`pages/admin/admin.route.ts` の子に 3 つ足す。`/admin` の親の `editorGuard`（`admin.route.ts:10-15`）はそのまま効く。

```ts
{ path: 'regular-timetable/:calendarId', loadChildren: … ADMIN_REGULAR_TIMETABLE_DETAIL_ROUTES },
{ path: 'regular-timetable', loadChildren: … ADMIN_REGULAR_TIMETABLE_ROUTES },
{ path: 'holidays', canActivate: [managerGuard], loadChildren: … ADMIN_HOLIDAYS_ROUTES },
```

- 祝日は `managerGuard` を重ねる（改造の記録と同じ。`admin.route.ts:67-74`）。`managerGuard` の通知「この画面を開く権限がありません」（`core/guards/role.guard.ts:55-59`）はそのまま使える。
- 一覧のページの改正の操作は、ガードでなく `UserState.isManager` で出し分ける。API が 403 で断るので、出し分けは案内のためだけにする。
- `:calendarId` は UUID の形でなければ「見つかりません」の空の表示にする。存在しない id や定期でない id も同じ（`GET /v3/calendars/:id` の `kind` が `regular` でなければ）。

ソースの置き場所は管理の設計の並べ方に合わせる。

| ページ | ディレクトリ |
|---|---|
| 一覧 | `pages/admin/admin-regular-timetable/` |
| 運用 | `pages/admin/admin-regular-timetable-detail/` |
| 祝日 | `pages/admin/admin-holidays/` |

`data.title` はナビの名前と同じ「定期ダイヤ」「定期ダイヤ」「祝日」にする（管理の設計「ツールバーの題は、ナビの名前と同じにする」）。`description` は今の臨時ダイヤ（`admin-special-timetable.route.ts:16-20`）にならって 1 文書く。臨時ダイヤの `description`（「臨時ダイヤを作成・編集し、…」）は、editor も開くページなので、そのままでよいかを推敲のときに見る。

## ナビ

`layout/components/sidenav/sidenav.component.html:157-193` の「管理」の下を、次の順にする。

1. 投稿管理（editor・manager）
2. 列車の追加（editor・manager）
3. 定期ダイヤ（`/admin/regular-timetable`・editor・manager）
4. 臨時ダイヤ（editor・manager）
5. 祝日（`/admin/holidays`・manager だけ）
6. 改造の記録（manager だけ）

定期ダイヤは臨時ダイヤの上に置く（私の判断。列車を入れる前に要るものから並べる）。祝日は `isManager()` の `@if` の中、改造の記録の前に置く。定期ダイヤの行は `routerLinkActive` を既定（前方一致）のままにし、`/admin/regular-timetable/:calendarId` でも選ばれた見た目にする。

## API の取得と、ほかのページへの反映

`libs/calendar/` に足すもの:

- `CalendarService`: `findManyRegular`・`createRevision`・`moveRevision`・`cancelRevision`・`findHolidays`・`addDates`・`removeDates`・`removeOperations`（まとめて消す）。運用の追加と 1 つの削除は今の `addOperations`・`removeOperation`（`libs/calendar/usecase/calendar.service.ts:93-106`）をそのまま使う。
- `updateSpecial` の body の型から `operatingDates` を外す（`libs/calendar/usecase/dtos/special-calendar-details.dto.ts` の `UpdateSpecialCalendarDto`）。作成の型は残す。
- 書き込みのあとは、今の臨時と同じく `QueryInvalidator.invalidate('timetable')` を呼ぶ（同 `:116-119`）。
- body 付きの DELETE は `HttpClient.delete(url, { body })` で送る。

`CalendarListState`（`global-states/calendar-list.state.ts:36-51`）は、起動時に 1 回だけ `CalendarQuery.findMany` で取る。`findMany` は `'timetable'` で捨てる取得の一覧（`libs/calendar/infrastructure/queries/calendar.query.ts:26-31`）に入っておらず、`requestCache('timetable')` も付いていない（同 `:53-78`）。このままでは、改正を作っても、ほかのページのダイヤの選択肢に新しい組が出ない。API の `MASTER`（`private, max-age=3600`）のため、ブラウザも 1 時間古い一覧を返す。

そこで次の 2 つを直す。

- `findMany` を `TIMETABLE_METHODS` に足し、`cache: this.#invalidator.requestCache('timetable')` を付ける。
- 改正の書き込み（作る・日を動かす・取り消す）が成功したら、`CalendarListState.fetch()` を呼び直す。

今日のダイヤ（`TodaysCalendarListState`）は、`'timetable'` の失効を受けて `TodaysListsRefresher` が取り直す（`global-states/todays-lists-refresher.ts:10-30`）。祝日や改正の書き込みも `invalidate('timetable')` を呼ぶので、今日にかかる書き込みはこれで反映される。`CalendarListState` も同じ失効で取り直す形にできるが、取り直しの置き場所は作る人に任せる。

## エラーの出し方

臨時ダイヤの `specialErrorMessage`（`pages/admin/admin-special-timetable/utils/special-error-message.util.ts:7-16`）と同じ形の関数を、4 つのページで使う。422 は API の `message` をそのまま出し（API の `UseCaseErrorFilter` は `message` だけを返す）、403 と 404 は画面ごとの文にする。403 の文が「臨時ダイヤを編集する権限がありません」と臨時に決め打ちなので、関数を `pages/admin/utils/` に移し、403 の文を引数で渡せるようにする。

主な 422 と、画面での受け方:

| 場面 | API が返す理由の例 | 画面 |
|---|---|---|
| 運用をまとめて削除 | 列車か目撃が残っている運用は削除できません: 71, 72K | 通知に出す。何も消えていないので、選択はそのまま残す |
| 運用を追加 | 同じ番号が既にある・追加の臨時と番号が同じ | 通知に出し、ダイアログは閉じない |
| 改正を作る | 改正をまたぐ臨時ダイヤがある（API 設計 7.15） | ダイアログの中に出す |
| 祝日・運転日を追加・削除 | 既に登録されている日・登録の無い日・期間の外の日・臨時の運転日が有効でなくなる | 祝日は止めた所までを案内に出す（ページ 3）。臨時はダイアログの中に出す |

まとめて足す・消す口は、1 つでも断る条件に当たると何も書かない（API 設計 8 章）。そのため、1 回の呼び出しの中で「何件書けたか」を数え直す必要は無い。数え直しが要るのは、祝日のように 2 つの口を順に呼ぶ所だけで、それは一覧を読み直して警告で見せる。

## ヘルプ・SSR・sitemap

- `layout/page-help/page-help.ts` の表に `/admin/regular-timetable` と `/admin/holidays` を足す。`/admin/regular-timetable/:calendarId` は id を含むので、投稿者のページと同じく `findPageHelp` と `toHelpPage` で前方一致を見て、GA には `/admin/regular-timetable/:calendarId` を送る（`page-help.ts:199-229`）。
- 文の中身（推敲してから決める）
  - 一覧: 定期ダイヤを改正ごとに表示すること、行を選択すると運用の画面へ移動すること、「改正を作る」と「⋮」は manager 権限を持つ利用者のみに表示されること、写す運用と祝日のこと。
  - 運用: 運用番号をまとめて追加・削除できること、貼り付けの区切り、列車か目撃が残っている運用は削除できないこと、前のダイヤとの違いの見方。
  - 祝日: 平日ダイヤと土休日ダイヤの両方に登録されること、貼り付けの書き方（内閣府の CSV の行をそのまま貼れること）、警告の付いた日の意味と「そろえる」。
  - 臨時ダイヤ（今の文。`page-help.ts:147-153`）: 「編集の権限を持つ利用者のみが利用できます」を、作成・編集・削除・置き換える列車は manager 権限を持つ利用者のみ、列車の追加と運用は編集の権限を持つ利用者も、という形に直す。
- SSR は `app.routes.server.ts:19-21` の `admin/**`（`RenderMode.Client`・`NO_STORE`）にそのまま入る。行は足さない。
- sitemap（`src/sitemap.xml`）には入れない。今の管理の画面も入っていない。ガードの奥でサーバーは殻だけを返すので、`noindexParams` も付けない（今の管理の画面と同じ）。

## 管理の設計への追記（2026-12-18）

`docs/superpowers/specs/2026-12-18-admin-section-design.md` の「権限の割り当て」の末尾に、2026-12-18 の追記を書いた（もとの表と段落は残した）。中身は次の 4 つ。

- 臨時ダイヤの行を 2 つに分けた。作成・編集・削除・運転日・差し替える列車は manager だけ、臨時と定期の運用番号は editor も。
- 祝日を含むダイヤの日付は manager だけが書く。
- 「祝日の登録に使う `POST /calendar-dates` は…editor にも開いている」の段落がコードと合っていなかったことと、これからは `/v3/calendars/:id/dates` で書くこと（API 設計 7.10〜7.12）。
- 一覧のページは editor にも見せ、manager だけの操作のボタンは manager にだけ出すこと。ナビに定期ダイヤと祝日が加わること。

## 文言

画面の文言は `docs/style-profile.md` に従い、natural-japanese で書いて yomiyasu で推敲してから決める。この設計の画面の略図にある文は仮の文。ナビの名前「定期ダイヤ」「祝日」と、ボタンの「改正を作る」は、ユーザーの決めた語（brief）として変えない。

## 書くテスト

- `admin.route.spec.ts`: editor は `/admin/regular-timetable` と `/:calendarId` に入れて、`/admin/holidays` には入れない。manager はどれにも入れる。
- サイドナビの spec: editor には「定期ダイヤ」が出て「祝日」が出ない。manager には両方が出る。並び順。
- `page-help.spec.ts`: 3 つの URL で説明が引け、`/admin/regular-timetable/<uuid>` の GA のパスが `/admin/regular-timetable/:calendarId` になる。
- 運用番号の貼り付けの util の spec: 全角、改行・タブ・カンマ・読点、空の欄、重複、既にある番号、10 文字超え、200 件超え。
- 祝日の貼り付けの util の spec: `YYYY/M/D` と `YYYY-MM-DD`、内閣府の CSV の行、名前なし、読めない行、重複、既に祝日の日、片側だけの日（欠けている側だけ送る）、組の無い日、改正をまたいだときの組ごとの分け方。
- 祝日の送り方の spec: 足すときは土休日ダイヤが先、消すときは平日ダイヤが先。途中の失敗で止まり、一覧を読み直すこと。「そろえる」が残っている側の memo を写すこと。
- 前のダイヤとの違いの util の spec: 前のダイヤの選び方（同じ名前・直前の `startDate`・`other` を選ばない）、追加・削除、前のダイヤが無いとき。
- 改正の一覧の util の spec: `startDate` でのまとめ方、`other` の行の入り方、「⋮」を出す条件。
- 祝日の status ごとの文の spec。
- 臨時ダイヤの編集の spec: 運転日の差から DELETE・PATCH・POST をこの順に呼ぶこと、`PATCH` の body に `operatingDates` が入らないこと、差の無いときに日付の口を呼ばないこと、途中の失敗でダイアログが閉じないこと。
- 臨時ダイヤの一覧の spec: editor に作成・編集・置き換える列車・削除が出ず、列車の追加と運用は出ること。
- `calendar.query.spec.ts`: 新しい口の URL と body（DELETE の body を含む）、`findMany` が `'timetable'` で捨てられること。
- 一覧のページの spec: manager にだけ「改正を作る」が出る。作成のあとに `CalendarListState.fetch` が呼ばれる。
- 流すのは関係する spec だけにする（client の jest は全体を流さない）。手元の画面で、本番の写しの DB に 2027-03-13 の改正を作り、運用・違い・祝日の表示を 360px と広い幅で確かめる。

## ADR

client の `docs/adr/` に 1 つ書く（番号は書くときの次の番号。今は 0029）。

- 仮題「ダイヤの日付をサブリソースの口で書き、定期ダイヤの一覧を書き込みで捨てる」: 臨時の運転日を差分で `/v3/calendars/:id/dates` に送るようにしたこと、祝日を 2 つのダイヤへ土休日ダイヤから順に送ること、`CalendarQuery.findMany` を `'timetable'` の失効に入れ、改正のあとに `CalendarListState` を取り直すこと。ADR-0002（ブラウザの `cache: 'reload'` の窓）に、定期ダイヤの一覧も窓に入ったことを 1 行足す。

画面の作り（ページ・ナビ・ガード・ボタンの出し分け）は管理の設計の決まりの中なので、ADR にしない。

## 作る人に任せること

- 運用の格子の列の数と、チェックボックスの大きさ（押せる範囲は 40px 以上にする）。
- 一覧と運用の画面で、ストアを分けるか 1 つにするか。
- 日付の欄の部品（今の臨時ダイヤの作成ダイアログの部品を使えるか）。
- `CalendarListState` を取り直す置き場所。
- PR を分けるかどうかは、着手前にユーザーに聞く。臨時ダイヤの移し替えは、API の `operatingDates` を消す PR より先に出す。

ユーザーに聞くことは API 設計の 12 章にまとめた。この画面にかかわるのは 1（改正をまたぐ臨時のときの「改正を作る」の 422）。
