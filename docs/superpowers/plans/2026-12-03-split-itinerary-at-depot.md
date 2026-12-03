# 編成別時刻表・運用別時刻表を途中入出庫で区切る Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 運用の 1 日を途中入出庫で区切り、目撃した編成をその区切りの中にだけ出す。編成別時刻表には「HH:mm の目撃により X から差し替え」の行を出す。

**Architecture:** 区切りの判定は `src/app/core/utils/mid-depot.ts` の 1 か所に置き、`operation-day.util.ts` と `formation-day.util.ts` が使う。運用別時刻表は区切りを越えたら編成を不明に戻す。編成別時刻表は `lead`・`walk` を区切りで止め、同じ区切りに先に別の編成の目撃があれば、さかのぼらずに差し替えの行から始める。

**Tech Stack:** Angular 22 / NgRx SignalStore / Jest 30

**Spec:** `docs/superpowers/specs/2026-12-03-split-itinerary-at-depot-design.md`

## Global Constraints

- 途中入出庫: 運用の列車を発車の時刻順に並べ、`trips[i].trip?.depotIn && trips[i + 1].trip?.depotOut` のとき i と i+1 の間で区切る。区切るのは同じ運用の隣り合う列車だけで、運番が変わるつながり（`links`）は今までどおりたどる
- 目撃した編成は、その目撃のある区切りの中にだけ出す。区切りが 3 つ以上あり、同じ編成を最初と最後の区切りでだけ目撃したら、間の区切りは出さない
- 区切りをまたいで編成が変わっても差し替えの行は出さない。差し替えの行は同じ区切りの中で編成が変わったときだけ
- 運用別時刻表: 区切りの中で最初の目撃より前の列車は、その目撃の編成を推定（`inferred: true`）で出す。time-cross-section の推定（`inferredFormationNumber`）は、その検索の時刻を含む区切りにだけ当てる
- 編成別時刻表: time-cross-section の運用（`firstOperationId`）で組み立てるときは、その検索の時刻を含む区切りだけを出す
- 文言（推敲の前の案。Task 4 で natural-japanese と yomiyasu にかけて決める）:
  - 新しい行: `{{HH:mm}} の目撃により {{X}} から差し替え`
  - 運番が変わる差し替えに前の編成を添える: `{{HH:mm}} の目撃により {{51K}} に差し替え（{{4114}} から）`
- times の `departureDays`・`arrivalDays` は 1 始まり（その日が 1）でテストを書く
- client の jest は関係する spec だけを `npx jest --no-cache --testPathPatterns=<パス>` で流し、`TZ=UTC` でも流す。全体は流さない。決まりのテスト `--testPathPatterns='src/app/[^/]+\.spec\.ts$'` も流す
- コミットは Conventional Commits＋絵文字。メッセージは `.context/commit-msg.txt` に書いて `git commit -F`、署名付き

## Review Focus

1. 入庫と出庫の両方の印がある列車: 前の組でも後の組でも判定する（`[A(in), B(in,out), C(out)]` は 3 つの区切り）
2. 最初の列車が出庫・最後の列車が入庫の普通の運用: 区切りは 1 つで、今と同じ行が出る（既存の spec が全部通ること）
3. 運番変更で別の運用から入ってきた区切り（区切りの始まりが出庫でない）: `lead` は `previous` のつながりをたどってよいが、区切りの始まりより前の列車へは行かない
4. 目撃の時刻が入出庫の間（車庫にいる時間）: その目撃は次の区切りの最初の列車に付く（`indexContaining` の「終わりが時刻以後の最初の列車」のまま）
5. ダイヤの形（`baseDate` が null）の運用別時刻表: 編成を決めないので、区切りは行に影響しない

---

### Task 1: 区切りの判定

**Files:**
- Create: `src/app/core/utils/mid-depot.ts`
- Test: `src/app/core/utils/mid-depot.spec.ts`

**Interfaces:**
- Produces:
  - `export function isMidDepotBoundary(prev: TripOperationListDetailsDto, next: TripOperationListDetailsDto): boolean`
  - `export function segmentStarts(sortedTrips: TripOperationListDetailsDto[]): number[]`（区切りの始まりの添字。空でなければ必ず 0 を含む。昇順）
  - `export function segmentRangeOf(sortedTrips: TripOperationListDetailsDto[], index: number): { start: number; end: number }`（index を含む区切りの最初と最後の添字。両端を含む）

- [ ] **Step 1: 失敗するテストを書く**

```ts
const trip = (id: string, depotIn = false, depotOut = false) =>
    ({ tripOperationListId: id, trip: { depotIn, depotOut } }) as TripOperationListDetailsDto;
it('入庫のすぐ次が出庫なら区切る', () => {
    const list = [trip('a', false, true), trip('b', true), trip('c', false, true), trip('d', true)];
    expect(segmentStarts(list)).toEqual([0, 2]);
    expect(segmentRangeOf(list, 1)).toEqual({ start: 0, end: 1 });
    expect(segmentRangeOf(list, 3)).toEqual({ start: 2, end: 3 });
});
it('入庫の次が出庫でなければ区切らない', () => {
    expect(segmentStarts([trip('a'), trip('b', true), trip('c')])).toEqual([0]);
});
it('入庫と出庫の両方の印がある列車は、前とも後とも区切る', () => {
    expect(segmentStarts([trip('a', true), trip('b', true, true), trip('c', false, true)])).toEqual([0, 1, 2]);
});
it('空なら空', () => {
    expect(segmentStarts([])).toEqual([]);
});
```

- [ ] **Step 2: 流して落ちるのを見る**

Run: `npx jest --no-cache --testPathPatterns=src/app/core/utils/mid-depot.spec.ts`
Expected: FAIL（モジュールが無い）

- [ ] **Step 3: 3 つの関数を書く**

- [ ] **Step 4: 流して通るのを見る**（`TZ=UTC` でも）

Expected: PASS

- [ ] **Step 5: コミット**

メッセージ: `feat: :sparkles: 運用の列車を途中入出庫で区切る判定を足す`

---

### Task 2: 運用別時刻表を区切る

**Files:**
- Modify: `src/app/pages/timetable/timetable-operation/utils/operation-day.util.ts`
- Modify: `src/app/pages/timetable/timetable-operation/stores/timetable-operation.store.ts`（と、`inferredFormationNumber` を入れている service）
- Test: `src/app/pages/timetable/timetable-operation/utils/operation-day.util.spec.ts`
- Test: 入れ物を変えた store・service の spec

**Interfaces:**
- Consumes: Task 1 の `segmentStarts`・`segmentRangeOf`
- Produces: `OperationDayInput.inferredAtSeconds?: number | null`（`inferredFormationNumber` を取ったときの検索の時刻。鉄道日の 0 時からの秒。無ければ最初の区切りに当てる）

- [ ] **Step 1: 失敗するテストを書く**（`describe('途中入出庫')`。59運の形: `a` 09:00〜11:31 入庫、`b` 16:15〜16:18 出庫、`c` 16:23〜17:03（2068）、`d` 17:17〜17:52）

```ts
it('入庫の前の目撃は、出庫のあとの列車に出さない', () => {
    const rows = buildOperationDay(input({ trips: TRIPS_59, sightings: [sighting('s1', 'f20104', '09:30')] }));
    expect(formations(rows)).toEqual(['20104', null, null, null]);
});
it('出庫のあとに別の編成を目撃したら、差し替えの行は出さず、出庫の列車から推定で出す', () => {
    const rows = buildOperationDay(input({
        trips: TRIPS_59,
        sightings: [sighting('s1', 'f20104', '09:30'), sighting('s2', 'f20102', '16:57')],
    }));
    expect(rows.some((r) => r.kind === 'swap')).toBe(false);
    expect(formations(rows)).toEqual(['20104', '20102', '20102', '20102']);
    expect(tripRows(rows)[1].inferred).toBe(true);
    expect(tripRows(rows)[2].inferred).toBe(false);
});
it('同じ区切りの中で編成が変われば、今までどおり差し替えの行を出す', () => {
    const rows = buildOperationDay(input({
        trips: TRIPS_59,
        sightings: [sighting('s2', 'f20102', '16:30'), sighting('s3', 'f20103', '17:20')],
    }));
    expect(rows.filter((r) => r.kind === 'swap')).toHaveLength(1);
});
it('time-cross-section の推定は、検索の時刻を含む区切りにだけ当てる', () => {
    const rows = buildOperationDay(input({ trips: TRIPS_59, inferredFormationNumber: '20105', inferredAtSeconds: t('17:00') }));
    expect(formations(rows)).toEqual([null, '20105', '20105', '20105']);
});
```
`formations` が編成番号を返さない列車を null にしない作りなら、ヘルパーを合わせて直す。既存の spec の期待値は変えない（Review Focus 2）。

- [ ] **Step 2: 流して落ちるのを見る**

Run: `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-operation/utils/operation-day.util.spec.ts`
Expected: 新しい 4 本が FAIL

- [ ] **Step 3: `buildOperationDay` を直す**
  - 列車ごとに区切りの番号を持ち、区切りが変わる列車に来たら `current` を `{ formationId: null, number: null, inferred: false }` に戻し、`lastDirectFormationId` も null に戻す
  - その区切りの最初の直接の目撃の編成を、区切りの最初から目撃の列車の手前まで `inferred: true` で出す（写しが同じ区切りにあれば写しを先に当て、直接の目撃より前の列車は写しのまま）
  - 持ち越し（枠の分からない写し）と `inferredFormationNumber` は、`inferredAtSeconds` を含む区切り（無ければ最初の区切り）にだけ当てる

- [ ] **Step 4: store から `inferredAtSeconds` を渡す**。`inferredFormationNumber` を取った時刻（今日の検索の時刻）を、鉄道日の 0 時からの秒にして一緒に持つ。store・service の spec に、入れた値がそのまま `buildOperationDay` に届くことを足す

- [ ] **Step 5: 流して通るのを見る**

Run: `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-operation`（`TZ=UTC` でも）
Expected: PASS

- [ ] **Step 6: コミット**

メッセージ: `feat: :sparkles: 運用別時刻表で途中入出庫をまたいで編成を出さない`

---

### Task 3: 編成別時刻表を区切る

**Files:**
- Modify: `src/app/pages/timetable/timetable-formation/utils/formation-day.util.ts`
- Modify: `src/app/pages/timetable/timetable-formation/stores/timetable-formation.store.ts`（と `setFirstOperationId` を呼ぶ service）
- Test: `src/app/pages/timetable/timetable-formation/utils/formation-day.util.spec.ts`
- Test: 入れ物を変えた store・service の spec

**Interfaces:**
- Consumes: Task 1 の `isMidDepotBoundary`・`segmentRangeOf`
- Produces: `FormationDayInput.firstOperationAtSeconds?: number | null`（`firstOperationId` を引いた検索の時刻。今日は今、明日は 12:00。鉄道日の 0 時からの秒。無ければ最初の区切り）

- [ ] **Step 1: 失敗するテストを書く**（`describe('途中入出庫')`。69ウの形: `a` 07:03〜07:10 出庫、`b` 07:15〜10:11 入庫、`c` 17:43〜17:48 出庫、`d` 17:50〜18:16、`e` 18:23〜19:03）

```ts
it('出庫のあとだけで目撃した編成は、出庫の行から始め、朝の列車を出さない（20101）', () => {
    const rows = buildFormationDay(dayInput({ trips: { op69: TRIPS_69 }, sightings: [sighting('s1', 'op69', 'f20101', '17:59')] }));
    expect(tripIds(rows)).toEqual(['c', 'd', 'e']);
    expect(rows[0]).toMatchObject({ kind: 'depot', label: 'out' });
    expect(tripRow(rows, 'c').estimated).toBe(true);
});
it('入庫の前に目撃した編成は、入庫の行で終わる', () => {
    const rows = buildFormationDay(dayInput({ trips: { op69: TRIPS_69 }, sightings: [sighting('s1', 'op69', 'f20101', '08:00')] }));
    expect(tripIds(rows)).toEqual(['a', 'b']);
    expect(rows.at(-1)).toMatchObject({ kind: 'depot', label: 'in' });
});
it('同じ編成を入庫の前と出庫のあとで目撃したら、両方を出し、差し替えの行は出さない', () => {
    const rows = buildFormationDay(dayInput({
        trips: { op69: TRIPS_69 },
        sightings: [sighting('s1', 'op69', 'f20101', '08:00'), sighting('s2', 'op69', 'f20101', '18:30')],
    }));
    expect(tripIds(rows)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(rows.some((r) => r.kind === 'swap')).toBe(false);
    expect(tripRow(rows, 'd').estimated).toBe(true);
});
it('区切りが 3 つで、最初と最後でだけ目撃したら、間の区切りは出さない', () => {
    // TRIPS_3: [a 出庫, b 入庫] [c 出庫, d 入庫] [e 出庫, f 入庫]。目撃は a と f の時刻
    expect(tripIds(rows)).toEqual(['a', 'b', 'e', 'f']);
});
it('目撃が無ければ、firstOperationAtSeconds を含む区切りだけを出す', () => {
    const rows = buildFormationDay(dayInput({ trips: { op69: TRIPS_69 }, sightings: [], firstOperationId: 'op69', firstOperationAtSeconds: t('18:00') }));
    expect(tripIds(rows)).toEqual(['c', 'd', 'e']);
});
it('運番変更で入った区切りは、previous をたどるが、区切りの始まりより前へは行かない', () => {
    // op58 の x（入庫でない）→ links で op69 の d へ。op69 は [a,b(入庫)][c(出庫),d,e]。目撃は d
    expect(tripIds(rows)).toEqual(['x', 'd', 'e']);
});
```
ヘルパー（`dayInput`・`tripIds`・`tripRow`）が無ければ、既存の spec の `tol`・`op`・`sighting` を使ってこの describe の中に書く。

- [ ] **Step 2: 流して落ちるのを見る**

Run: `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-formation/utils/formation-day.util.spec.ts`
Expected: 新しいテストが FAIL

- [ ] **Step 3: `formation-day.util.ts` を直す**
  - `lead`: さかのぼる範囲を `segmentRangeOf(list, anchorIdx).start` から先に限る。区切りの始まりより前の `previous` は見ない。返す `startIdx` も区切りの始まりより前にしない
  - `walk`: i の列車を足したあと、運番変更の `next` があれば今までどおりそちらへ移る。無くて `isMidDepotBoundary(list[i], list[i + 1])` なら止める（api の決まり 2 → 3 の順に合わせる）
  - 自分の目撃の処理（手順 3）: 目撃の列車が今の path の外で、path の最後が途中入出庫の入庫で終わっているとき（walk が区切りで止まった）、差し替えの行を出さずに、その目撃の運用の、目撃を含む区切りから `lead`＋`walk` し直して path に続ける。区切りの始まりから目撃の列車の手前までは `estimated: true`
  - 目撃が無いとき（`firstOperationId`）: anchor を `firstOperationAtSeconds` を含む列車（無ければ 0）にし、`lead` と `walk` が区切りで止まるのに任せる

- [ ] **Step 4: store から `firstOperationAtSeconds` を渡す**。`setFirstOperationId` を呼ぶ所で、検索の時刻（今日は今、明日は 12:00）を秒にして一緒に入れる。store・service の spec に足す

- [ ] **Step 5: 流して通るのを見る**

Run: `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-formation`（`TZ=UTC` でも）
Expected: PASS（既存の spec の期待値は変えない）

- [ ] **Step 6: コミット**

メッセージ: `feat: :sparkles: 編成別時刻表で途中入出庫をまたいで列車を出さない`

---

### Task 4: 「X から差し替え」の行

**Files:**
- Modify: `src/app/pages/timetable/timetable-formation/utils/formation-day.util.ts`（行の型と組み立て）
- Modify: `src/app/pages/timetable/timetable-formation/components/timetable-formation-trip-list/timetable-formation-trip-list.component.html`
- Test: `formation-day.util.spec.ts`、`timetable-formation-trip-list.component.spec.ts`

**Interfaces:**
- Consumes: Task 3 の区切り
- Produces: 行の型を `{ kind: 'swap'; sightingTime: string; toOperationNumber: string | null; fromFormationNumber: string | null }` に変える（`toOperationNumber` が null なら「X から差し替え」の行）。`PathEntry` の `swap` も同じ項目にする

- [ ] **Step 1: 失敗するテストを書く**（51K の形: `a` E151K 06:02〜06:43 出庫、`b` A651K 06:45〜07:15、`c` 051071 07:16〜07:43、`d` 3751 07:46〜08:11、`e` 3750 08:33〜08:58）

```ts
it('同じ区切りで先に別の編成が目撃されていれば、さかのぼらず「X から差し替え」の行から始める（4112）', () => {
    const rows = buildFormationDay(dayInput({
        trips: { op51K: TRIPS_51K },
        sightings: [sighting('s1', 'op51K', 'f4114', '07:15'), sighting('s2', 'op51K', 'f4112', '07:45')],
        formationId: 'f4112',
    }));
    expect(rows[0]).toEqual({ kind: 'swap', sightingTime: jst('07:45'), toOperationNumber: null, fromFormationNumber: '4114' });
    expect(tripIds(rows)).toEqual(['d', 'e']);
});
it('先に目撃した側（4114）は今までどおり、追い出された所で不明になる', () => {
    // formationId: 'f4114' で、最後に unknown の行が付き、tripIds は ['a', 'b', 'c']
});
it('別の運用へ移った先で先に別の編成が目撃されていれば、差し替えの行に前の編成を添える', () => {
    // 自分は op11K で目撃のあと op12K で目撃。op12K では自分より前に f10702 の目撃がある
    // 差し替えの行: { toOperationNumber: '12K', fromFormationNumber: '10702' }
});
```
既存の spec の `swap` の期待値には `fromFormationNumber: null` を足す。

- [ ] **Step 2: 流して落ちるのを見る**

Run: `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-formation/utils/formation-day.util.spec.ts`
Expected: 新しいテストが FAIL

- [ ] **Step 3: 組み立てを直す**
  - 自分の最初の目撃（と Task 3 で区切りから続け直す目撃）の前に、同じ運用・同じ区切りで別の編成の有効な目撃があれば、`lead` しない。目撃の列車から `walk` し、その前に `{ type: 'swap', sightingTime: 自分の目撃の時刻, toOperationNumber: null, fromFormationNumber: 前の別の編成のうち一番新しい目撃の編成番号 }` を置く。編成番号は `formation?.formationNumber ?? formationNumberById[formationId]`
  - 今の運番の変わる差し替え（手順 3 の `swap`）には、移った先の運用の同じ区切りで、自分の目撃より前の別の編成の一番新しい目撃があれば、その編成番号を `fromFormationNumber` に入れる。無ければ null

- [ ] **Step 4: 表示を直す**。`toOperationNumber` が null なら `{{時刻}} の目撃により {{X}} から差し替え`、`fromFormationNumber` もあれば `… {{51K}} に差し替え（{{4114}} から）`。文字列は今の行と同じく、空白が入らないように ts で組むか要素を分ける（prettier がテンプレートに空白を入れるため）。component の spec に 3 つの形の文言を足す

- [ ] **Step 5: 文言を推敲する**。2 つの新しい文言を `docs/style-profile.md` を文体プロファイルにして natural-japanese と yomiyasu にかけ、変わったら spec とテンプレートを合わせる

- [ ] **Step 6: 流して通るのを見る**

Run: `npx jest --no-cache --testPathPatterns=src/app/pages/timetable/timetable-formation`（`TZ=UTC` でも）と、決まりのテスト `npx jest --no-cache --testPathPatterns='src/app/[^/]+\.spec\.ts$'`、`npm run lint`
Expected: すべて PASS

- [ ] **Step 7: コミット**

メッセージ: `feat: :sparkles: 編成別時刻表に「X から差し替え」の行を出す`

---

### Task 5: 実データで確かめる

- [ ] **Step 1: 手元の ng serve を本番の API の GET だけ取り次いで立てる**（サンドボックスの外。POST などは止める）
- [ ] **Step 2: 指摘の 3 画面を開き、指摘の写真と並べる**
  - 運用別時刻表 59運 2026-11-18: 16:15 の出庫から 20102、2068 の手前に差し替えの行が無い
  - 編成別時刻表 20101 2026-11-20: かしわ台 17:43 の出庫から始まる
  - 編成別時刻表 4112 2026-11-23: 「07:45 の目撃により 4114 から差し替え」から始まり、E151K などが出ない
- [ ] **Step 3: 390px と 1440px で写真を撮り、`.context/` に置く**

Expected: 3 つとも指摘どおりに直っている。api がまだ古い版なら、運用別時刻表の写しは古い枠のままなので、そのことを報告に書く
