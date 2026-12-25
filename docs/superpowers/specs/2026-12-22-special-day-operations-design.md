# 臨時ダイヤの日の運用表と行路図（client）

- 日付: 2026-12-22
- 対象: client（この文書）と api（api の `docs/superpowers/specs/2026-12-22-special-day-operations-design.md`）
- 関連: client ADR-0029、api ADR-0026・0027

## 何のためか

運用表（`/operation/table`）と行路図（`/operation/route-diagram`）で、臨時ダイヤの日の運用を見られるようにする。何を見せるか（どの運用に、どの列車が付くか）は api が決める。理由とユーザーとの決めごとは api の文書にある。client は、ダイヤを選ぶ欄に臨時ダイヤを並べ、選んだ臨時を api の `asSpecial` に渡す。

## ダイヤを選ぶ欄

- 今の欄は `CalendarListState`（定期ダイヤ）を並べている。そこに、親の定期ダイヤごとに、その親を持つ臨時ダイヤを並べる。臨時ダイヤの一覧は `GET /v3/calendars?kind=special` で取る。
- 親が 2 つある臨時は、両方の親の下に 1 回ずつ出す。
- 運用の持ち方が「運用なし」の臨時も出す。
- 臨時の行は、定期の行と見分けがつく書き方にする（たとえば臨時ダイヤの名前を、親の下に字下げして並べる）。文言と並べ方は実装で案を作り、画面の確認で決める。
- 運用表と行路図で、同じ欄の並びを使う。

## URL

- 臨時を選んだら、URL を `calendar_id=<親>;special_id=<S>` にする。定期を選んだら、今と同じ `calendar_id=<親>` だけにする。
- `special_id` が無い臨時、`calendar_id` が S の親でない組、などの読めない組は、今の `readUrlParam` の扱い（読めない URL の扱い）にそろえる。
- 行路図の運用の指定（今の URL のまま）は、`special_id` と並べて持つ。
- URL にダイヤの指定が無いとき（ナビから開いたとき）は、今は今日の定期ダイヤに落としている。今日（4 時区切りの鉄道の日）に運転日がある臨時が 1 つだけなら、その臨時を選ぶ。2 つ以上あるか、1 つも無ければ、今までどおり今日の定期ダイヤにする（2026-12-22 にユーザーが決めた）。

## 取得

- 運用表は `/operations/calendar/:親/trips?asSpecial=<S>`、行路図は `/operations/calendar/:親?asSpecial=<S>` と `/operations/:id/trips?asSpecial=<S>`、前後の運用は `/operations/itinerary-links?calendarId=<親>&asSpecial=<S>` を呼ぶ。
- `QueryCache` のキーに `asSpecial` を入れる。書き込みのあとの `'timetable'` の失効は、今と同じく効く。
- 運用表の SSR の受け渡し（`OPERATION_TABLE_PAYLOAD_KEY`）と、圏外用の保存（`withOfflineSnapshots` の条件）は、`calendarId` に加えて `specialId` も比べ、組が違えば使わない。
- CDN のタグ（`calendarCacheTag`・`core/ssr/cache-control.ts`）は、親と S の両方を付ける。api の書き込みは、どちらかのタグで捨てる。

## 表示

- 表の上の要約（`summaryParts`）に、臨時ダイヤの名前を出す。
- 臨時の列車の印（◆）は、時刻表と同じ印を使う。運用表に印を出すかは、画面の確認で決める。

## 作らないもの

- 日付で選ぶ運用表。
- 運用別時刻表・編成別時刻表・記録・リアルタイムの変更。
