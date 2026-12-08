# 運用の記録 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 1 つの運用（改正 × ダイヤ × 運用番号）に日ごとにどの編成が入ったかを月のカレンダーで出す `/records/operation` ページを作る。

**Architecture:** api の期間の目撃（`GET /v3/operation-sightings/from/:start/to/:end`）に `operationId` の絞り込みを足す（Task 1）。client は編成の記録（`pages/records/records-formation/`）と同じ作りで新しいページを作る（Task 2〜7）。ダイヤの日の判定は client で、ダイヤの曜日と月の `calendar_dates` から組む。

**Tech Stack:** api: NestJS 12・TypeORM 1.x・class-validator・vitest。client: Angular 22（standalone・OnPush・signal）・@ngrx/signals・Tailwind（`tw-` 接頭辞）・Angular Material・jest。

**Spec:** `docs/superpowers/specs/2026-12-08-records-operation-design.md`（client）

## Global Constraints

- api の作業は `/home/seapolis/Projects/sotetsu-lab-v3/wt-api-records-op`（ブランチ feat/records-operation）、client は `/home/seapolis/Projects/sotetsu-lab-v3/wt-client-records-op`（同名ブランチ）
- api のテストは `npx vitest run <path>`（SWC がサンドボックスで動かないので、サンドボックス外で流す）
- client のテストは関係する spec だけを `npx jest --no-cache --testPathPatterns=<path>` で流す。全体は流さない（端末が固まる）。時刻に関わる spec は `TZ=UTC` でも流す
- client の仕上げに `npx tsc --noEmit -p tsconfig.app.json`、`npx tsc --noEmit -p tsconfig.spec.json`、`npx ng lint`、決まりのテスト `npx jest --no-cache --testPathPatterns='src/app/[^/]+\.spec\.ts$'` が通ること
- コミットは GPG 署名（`--no-gpg-sign` 禁止）。メッセージは `.context/commit-msg.txt` に書き `git -C <worktree> commit -F .context/commit-msg.txt`。形式は Conventional Commits＋絵文字（`feat: :sparkles: …`）。末尾に次の 2 行を付ける:
  `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` と `Claude-Session: https://claude.ai/code/session_01NxksuqCpWLTXCFvmXt2nKt`
- `git stash`・`/tmp`・push・merge・版上げはしない
- 画面の文言は `docs/style-profile.md` の文体。設計書が決めた文言（「このダイヤに 70運はありません」など）はそのまま使う
- ページの構成は client の CLAUDE.md「標準ページ構成パターン」に従う（store は `signalStore({ providedIn: 'root' })`、コンポーネントは OnPush・standalone・`inject()`・private は `#`）
- 運用番号 100 は運用番号の候補から外す（既存の `toOperationSelectOptions` が外す）
- 日付の境目は 4 時（既存の `railwayDateKey`・`toRailwayDateKey` を使う）
- 推定（`sightedAsOperation` のある目撃）は「?」を付ける。無効化された目撃（`invalidation` あり）は出さない

## Review Focus

1. 平日ダイヤの運用を土休日・祝日の多い月（例 2026-11）で開く → 土日と祝日（11/3・11/23）が薄く出て選べない。カレンダーの日の判定は Task 3 の `buildServiceDays` の spec で固める
2. 改正をまたぐ月（例 前の改正の平日ダイヤで 2026-03）→ 3/14 以降は薄く、次の改正の同じ番号へのリンクが出る。Task 3 の `buildServiceDays` と Task 6 の spec で固める
3. URL の `month` が施行期間の外・未来・不正な形 → 期間の中の最後の月（今のダイヤなら今の月）に寄せる。Task 3 の `parseOperationMonth` の spec で固める
4. URL の `calendar_id` が存在しない・`operation_number` がそのダイヤに無い → 前者は「ダイヤが見つかりません」、後者は「このダイヤに 70運はありません」を出し、目撃を取りに行かない。Task 6 の spec で固める
5. 臨時ダイヤ（曜日の真偽値がすべて false）→ 見出しに「改正」を付けず名前だけ。`calendar_dates` の追加の日だけがダイヤの日になる。Task 3 の spec で固める

---

### Task 1: api に operationId の絞り込みを足す（wt-api-records-op）

**Files:**
- Create: `src/libs/operation-sighting/usecase/params/operation-sighting-period.query.ts`
- Modify: `src/libs/operation-sighting/presentation/operation-sighting.v3.controller.ts:53-75`
- Modify: `src/libs/operation-sighting/usecase/operation-sighting.v3.list.service.ts:146-300`
- Modify: `src/libs/operation-sighting/infrastructure/queries/operation-sighting.query.ts:22-81`
- Test: `src/libs/operation-sighting/presentation/operation-sighting.v3.controller.spec.ts`、`src/libs/operation-sighting/usecase/operation-sighting.v3.list.service.spec.ts`、`src/libs/operation-sighting/infrastructure/queries/` に既存の query の spec があればそこ

**Interfaces:**
- Produces: `GET /v3/operation-sightings/from/:start/to/:end?operationId=<uuid>`。直接の目撃と推定の写しの両方が `operationId` で絞られ、直接の目撃にも `formation`（`vehicleType` を含む）が付く

- [ ] **Step 1: controller の spec に足す**

```ts
it('operationId の query をそのまま service に渡す', async () => {
    const res = await request(app.getHttpServer()).get(
        '/from/2026-11-01/to/2026-11-30?operationId=3f1c2a9e-0000-4000-8000-000000000001',
    );
    expect(res.status).toBe(200);
    expect(service.findManyBySpecificPeriod).toHaveBeenCalledWith(
        expect.objectContaining({ operationId: '3f1c2a9e-0000-4000-8000-000000000001' }),
    );
});

it('operationId が uuid でなければ 422 で service を呼ばない', async () => {
    const res = await request(app.getHttpServer()).get(
        '/from/2026-11-01/to/2026-11-30?operationId=70',
    );
    expect(res.status).toBe(UNPROCESSABLE);
    expect(service.findManyBySpecificPeriod).not.toHaveBeenCalled();
});
```

- [ ] **Step 2: list service の spec に `describe('operationId')` を足す**（既存の `describe('formationNumber')` と同じ組み立て。`sighting(id, operationNumber, formationNumber, time)` の補助を使う）

```ts
it('operationId を渡すと、その運用の直接の目撃だけを取りに行く', …
    // findManyBySpecificPeriod が { operationId: 'op-11K' } を含んで呼ばれる
it('includeCarriedOver と併せると、その運用の推定も返し、推定の材料は全運用から組む', …
    // material = [a(11K), b(13K)]、operationId: 'op-12K' → 結果は ['a#12K'] だけ。
    // findManyBySightingTimeRange の引数に operationId が無い
it('formationNumber と operationId を両方渡すと、両方で絞る', …
    // 写し a#12K（10701）と b#14K（10702）のうち、formationNumber '10701'・operationId 'op-12K' で ['a#12K']
it('無い運用の id なら空の配列', …
```

- [ ] **Step 3: 流して落ちるのを見る**

Run: `npx vitest run src/libs/operation-sighting/presentation/operation-sighting.v3.controller.spec.ts src/libs/operation-sighting/usecase/operation-sighting.v3.list.service.spec.ts`
Expected: 足した 6 件が FAIL

- [ ] **Step 4: 実装する**
  - `OperationSightingPeriodQuery { @IsOptional() @IsUUID() operationId?: string }` を作り、controller で `@Query() query: OperationSightingPeriodQuery` を受けて `operationId: query.operationId` を渡す（ほかの `@Query('…')` はそのまま。形の誤りは既存の ValidationPipe で 422 になる）
  - list service の `findManyBySpecificPeriod`・`#findManyBySpecificPeriodFull` に `operationId?: string` を足し、直接の目撃の query に渡す。写しは `formationNumber` の絞りに続けて `o.operationId === operationId` で絞る。材料の query には渡さない
  - query の `findManyBySpecificPeriod` に `operationId?: string` を足す。`formationNumber` か `operationId` があれば `leftJoinAndSelect('sighting.formation', 'formation')` と `leftJoinAndSelect('sighting.operation', 'operation')` を 1 回ずつ付け、`formationNumber` は `formation.formationNumber = :formationNumber`、`operationId` は `sighting.operationId = :operationId` で絞る（今の `innerJoin` は、同じ別名を 2 回付けないよう、この形に置き換える）

- [ ] **Step 5: 流して通るのを見る**

Run: Step 3 と同じ。そのあと `npx vitest run src/libs/operation-sighting`
Expected: すべて PASS

- [ ] **Step 6: Commit** — `feat: :sparkles: 期間の目撃を運用で絞れるようにする`

---

### Task 2: client の libs に operationId を通す

**Files:**
- Modify: `src/app/libs/operation-sighting/usecase/operation-sighting.service.ts:30-39`
- Modify: `src/app/libs/operation-sighting/infrastructure/queries/operation-sighting.query.ts`（`findManyBySpecificPeriod`）
- Test: 同じフォルダの query の spec（無ければ作る）

**Interfaces:**
- Produces: `OperationSightingService.findManyBySpecificPeriod({ from, to, includeInvalidated?, includeCarriedOver?, formationNumber?, operationId?: string, forceReload? })`。`operationId` があれば `HttpParams` に `operationId` を足す

- [ ] **Step 1: spec** — 「operationId を渡すと operationId のパラメータを付ける」「渡さなければ付けない」（`HttpTestingController` で URL の params を確かめる。既存の formationNumber の spec があれば同じ形）
- [ ] **Step 2: 落ちるのを見る** — `npx jest --no-cache --testPathPatterns=src/app/libs/operation-sighting` → 足した spec が FAIL
- [ ] **Step 3: 実装** — `formationNumber` と同じ扱いで足す
- [ ] **Step 4: 通るのを見る** — 同じコマンドで PASS
- [ ] **Step 5: Commit** — `feat: :sparkles: 期間の目撃の取得に運用の id を渡せるようにする`

---

### Task 3: 共通に使う関数（月・ダイヤの日・見出し・候補・形式の日数）

**Files:**
- Move: `src/app/pages/records/records-formation/utils/records-month.util.ts`（と spec）→ `src/app/pages/records/shared/records-month.util.ts`。`holiday-names.util.ts`（と spec）も `src/app/pages/records/shared/` へ。使っている import を直す（`git mv`）
- Create: `src/app/pages/records/records-operation/utils/operation-calendar.util.ts`（と spec）
- Create: `src/app/pages/records/records-operation/utils/vehicle-type-days.util.ts`（と spec）

**Interfaces:**
- Produces（`operation-calendar.util.ts`）:
  - `isServiceDay(calendar: CalendarDetailsDto, date: string, calendarDates: CalendarDateDetailsDto[]): boolean` — `date` が施行期間（`startDate` 以上、`endDate` があれば以下）の中で、「曜日の真偽値が合い、`calendarDates` にこのダイヤのその日の除外（`exceptionType === 2`）が無い」または「このダイヤのその日の追加（`exceptionType === 1`）がある」なら true。`calendarDates` は全ダイヤ分が混ざってよい（`calendarId` で見分ける）。api の `resolveCalendarIdBySpecificDate` と同じ規則
  - `buildServiceDays(calendar, month: string, calendarDates): Record<string, boolean>` — 月の全日を `isServiceDay` で
  - `operationMonthBounds(calendar, currentMonth: string): { min: string; max: string }` — `min` は `startDate` の月、`max` は `endDate` の月と `currentMonth` の早いほう
  - `parseOperationMonth(value: string | undefined, bounds): string` — 'YYYY-MM' の形で `min`〜`max` の中ならそれ、それ以外は `max`
  - `formatCalendarLabel(calendar): string` — 曜日の真偽値に 1 つでも true があれば「2026年3月14日改正 平日ダイヤ」（`startDate` を `yyyy年M月d日`＋「改正 」＋`calendarName`）、すべて false（臨時ダイヤ）なら `calendarName` だけ
  - `buildCalendarChoices(calendars: CalendarDetailsDto[], today: string, selectedId: string | null): CalendarDetailsDto[]` — `startDate <= today` の改正（`startDate` で束ねる）を新しい順に 2 つまで取り、改正の中は「`monday` が true」→「`saturday` が true」→ ほか（臨時）→ 名前の順。`selectedId` のダイヤが入っていなければ末尾に足す
- Produces（`vehicle-type-days.util.ts`）:
  - `countVehicleTypeDays(sightingsByDate: Record<string, OperationSightingDetailsDto[]>): { vehicleType: string | null; days: number }[]` — 日ごとに、その日の目撃の `formation?.vehicleType`（空文字・無しは null＝「不明」）の重なりを除いて数える。1 日に 2 つの形式なら両方に 1 日。並びは日数の多い順、同じなら形式の名前順、null は最後

- [ ] **Step 1: 移す** — `git mv` で 2 つの util と spec を移し、import を直す。`npx jest --no-cache --testPathPatterns=src/app/pages/records` が PASS のままか確かめてから、`refactor: :recycle: 記録のページで使う月と祝日の関数を shared に移す` でコミットする
- [ ] **Step 2: `operation-calendar.util.spec.ts` を書く**（値はそのまま使う）

```ts
const weekday = { calendarId: 'w26', calendarName: '平日ダイヤ', startDate: '2026-03-14', endDate: null,
  monday: true, tuesday: true, wednesday: true, thursday: true, friday: true, saturday: false, sunday: false } as CalendarDetailsDto;
const holiday = { ...weekday, calendarId: 'h26', calendarName: '土休日ダイヤ',
  monday: false, tuesday: false, wednesday: false, thursday: false, friday: false, saturday: true, sunday: true };
const oldWeekday = { ...weekday, calendarId: 'w25', startDate: '2025-03-15', endDate: '2026-03-13' };
const special = { ...weekday, calendarId: 's23', calendarName: '2023年11月JR渋谷駅工事臨時ダイヤ', startDate: '2023-03-18',
  endDate: '2024-03-15', monday: false, tuesday: false, wednesday: false, thursday: false, friday: false };
const bunka = [ { calendarId: 'w26', date: '2026-11-03', exceptionType: 2 }, { calendarId: 'h26', date: '2026-11-03', exceptionType: 1 } ];

it('平日ダイヤは平日が true、土日と除外の祝日が false', () => {
  const days = buildServiceDays(weekday, '2026-11', bunka);
  expect(days['2026-11-02']).toBe(true);   // 月
  expect(days['2026-11-03']).toBe(false);  // 文化の日（除外）
  expect(days['2026-11-07']).toBe(false);  // 土
  expect(Object.keys(days)).toHaveLength(30);
});
it('土休日ダイヤは追加の祝日が true', () => expect(isServiceDay(holiday, '2026-11-03', bunka)).toBe(true));
it('施行期間の外は false', () => {
  expect(isServiceDay(oldWeekday, '2026-03-13', [])).toBe(true);
  expect(isServiceDay(oldWeekday, '2026-03-16', [])).toBe(false);
  expect(isServiceDay(weekday, '2026-03-13', [])).toBe(false);
});
it('臨時ダイヤは追加の日だけ true', () => {
  expect(isServiceDay(special, '2023-11-18', [{ calendarId: 's23', date: '2023-11-18', exceptionType: 1 }])).toBe(true);
  expect(isServiceDay(special, '2023-11-20', [])).toBe(false);
});
it('月の範囲', () => {
  expect(operationMonthBounds(weekday, '2026-12')).toEqual({ min: '2026-03', max: '2026-12' });
  expect(operationMonthBounds(oldWeekday, '2026-12')).toEqual({ min: '2025-03', max: '2026-03' });
});
it.each([['2026-05', '2026-05'], ['2026-02', '2026-12'], ['2027-01', '2026-12'], ['garbage', '2026-12'], [undefined, '2026-12']])(
  'parseOperationMonth(%s) は %s', (value, expected) =>
    expect(parseOperationMonth(value, { min: '2026-03', max: '2026-12' })).toBe(expected));
it('見出し', () => {
  expect(formatCalendarLabel(weekday)).toBe('2026年3月14日改正 平日ダイヤ');
  expect(formatCalendarLabel(special)).toBe('2023年11月JR渋谷駅工事臨時ダイヤ');
});
it('候補は今の改正とひとつ前の改正、平日→土休日の順', () => {
  const oldHoliday = { ...holiday, calendarId: 'h25', startDate: '2025-03-15', endDate: '2026-03-13' };
  const older = { ...weekday, calendarId: 'w24', startDate: '2024-03-16', endDate: '2025-03-14' };
  expect(buildCalendarChoices([holiday, older, oldHoliday, weekday, oldWeekday], '2026-12-08', null)
    .map((c) => c.calendarId)).toEqual(['w26', 'h26', 'w25', 'h25']);
  expect(buildCalendarChoices([holiday, older, oldHoliday, weekday, oldWeekday], '2026-12-08', 'w24')
    .map((c) => c.calendarId)).toEqual(['w26', 'h26', 'w25', 'h25', 'w24']);
});
```

- [ ] **Step 3: `vehicle-type-days.util.spec.ts` を書く**

```ts
// 目撃を作る補助: s(id, formationNumber, vehicleType | null)
it('形式ごとに日数を数え、1 日に 2 つの形式なら両方に数える', () => {
  expect(countVehicleTypeDays({
    '2026-11-02': [s('a', '12101', '12000'), s('b', '12101', '12000')],
    '2026-11-04': [s('c', '12101', '12000'), s('d', '10701', '10000')],
    '2026-11-05': [s('e', '8701', null)],
  })).toEqual([
    { vehicleType: '12000', days: 2 },
    { vehicleType: '10000', days: 1 },
    { vehicleType: null, days: 1 },
  ]);
});
it('空なら空の配列', () => expect(countVehicleTypeDays({})).toEqual([]));
```

- [ ] **Step 4: 落ちるのを見る** — `npx jest --no-cache --testPathPatterns=src/app/pages/records/records-operation/utils` → FAIL（関数が無い）
- [ ] **Step 5: 実装する**（日付は文字列 'YYYY-MM-DD' のまま比べる。曜日は `date-fns` の `getDay` を、`records-month.util` の `monthStart` と同じく端末の時刻帯の暦の日で取る）
- [ ] **Step 6: 通るのを見る** — 同じコマンドを既定と `TZ=UTC` の両方で PASS
- [ ] **Step 7: Commit** — `feat: :sparkles: 運用の記録で使うダイヤの日と形式の日数の関数を足す`

---

### Task 4: ストアとサービス

**Files:**
- Create: `src/app/pages/records/records-operation/stores/records-operation.store.ts`（と spec）
- Create: `src/app/pages/records/records-operation/services/records-operation.service.ts`（と spec）

**Interfaces:**
- Consumes: Task 2 の `operationId`、Task 3 の `buildHolidayNames`（shared）・`monthPeriod`（shared）
- Produces: `RecordsOperationStore`（`signalStore({ providedIn: 'root' })`）。state:
  `calendarId: string | null`、`month: string | null`、`operations: OperationDetailsDto[]`、`operationsFor: string | null`（どのダイヤの一覧か）、`operationsError: boolean`、`sightings: OperationSightingDetailsDto[]`、`sightingsFor: { operationId: string; month: string } | null`、`loaded: boolean`、`loadError: boolean`、`calendarDates: CalendarDateDetailsDto[]`、`calendarDatesMonth: string | null`、`summary: OperationSightingTimeCrossSectionDto | null`、`summaryFor: string | null`（運用の id）、`summaryError: boolean`、`trips: OperationTripsDto | null`、`tripsFor: string | null`、`loadingQueue: boolean[]`。
  computed: `isLoading`、`sightingsByDate`（無効化を除き `toRailwayDateKey` で日ごと。編成の記録と同じ）。
  methods: `nextFetchSeq`・`isLatestFetch`・`nextDatesSeq`・`isLatestDatesFetch`、各 set、`enableLoading`・`disableLoading`。`withAppDevtools('RecordsOperationStore')`。保存（`withSettingsStorage`・`withOfflineSnapshots`）は付けない
- Produces: `RecordsOperationService`（`@Injectable()`、route の providers に置く）:
  - `fetchOperations({ calendarId, forceReload? }): Observable<void>` — `OperationService.findManyByCalendarId`。失敗は `operationsError`
  - `fetchMonth({ operationId, month, forceReload? }): Observable<void>` — `findManyBySpecificPeriod({ ...monthPeriod(month), includeCarriedOver: true, operationId })`。世代番号で古い結果を捨てる（編成の記録の `fetchMonth` と同じ）
  - `fetchCalendarDates({ month, forceReload? }): Observable<void>` — `CalendarDateService.findMany(monthPeriod(month))`（calendarId を渡さず全ダイヤ分を 1 回で取り、祝日名とダイヤの日の両方に使う）。失敗したら空の配列
  - `fetchSummary({ operationId, operationNumber, forceReload? }): Observable<void>` — `findOneTimeCrossSectionByOperationNumber({ operationNumber })`（今日のダイヤの番号で取る）。今の運用の id の分だけ書く
  - `fetchTrips({ operationId, forceReload? }): Observable<void>` — `OperationService.findOneWithTrips({ operationId })`。失敗したら null（行路のカードを出さない）

- [ ] **Step 1: spec を書く** — 編成の記録の `records-formation.service.spec.ts`・`records-formation.store.spec.ts` と同じ組み立てで、次を確かめる:
  - `fetchMonth` が `{ from: '2026-11-01', to: '2026-11-30', includeCarriedOver: true, operationId: 'op-70' }` で呼ぶ
  - 2 回続けて `fetchMonth` を呼び、1 回目が後から返っても 2 回目の結果が残る
  - `fetchCalendarDates` は `calendarId` を渡さない
  - `sightingsByDate` は無効化された目撃を除き、4 時前の目撃を前の日に入れる
- [ ] **Step 2: 落ちるのを見る** — `npx jest --no-cache --testPathPatterns=src/app/pages/records/records-operation/(stores|services)` → FAIL
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを見る** — 既定と `TZ=UTC` で PASS
- [ ] **Step 5: Commit** — `feat: :sparkles: 運用の記録のストアと取得を足す`

---

### Task 5: カレンダーと充当された形式のカード

**Files:**
- Create: `src/app/pages/records/records-operation/components/records-operation-calendar/`（ts・html・spec）
- Create: `src/app/pages/records/records-operation/components/records-operation-type-days/`（ts・html・spec）

**Interfaces:**
- Consumes: Task 3 の `buildServiceDays` の結果、`countVehicleTypeDays`、shared の `buildMonthWeeks`・`shiftMonth`
- Produces:
  - `app-records-operation-calendar`: inputs `operationNumber: string`（required）、`month: string`（required）、`sightingsByDate`、`serviceDays: Record<string, boolean>`、`today: string | null`、`holidays: Record<string, string>`、`canGoPrev: boolean`、`canGoNext: boolean`。output `shift: -1 | 1`
  - `app-records-operation-type-days`: inputs `month: string`、`sightingsByDate`

- [ ] **Step 1: カレンダーの spec を書く** — `records-formation-calendar.component.spec.ts` を手本に。次を確かめる:
  - 目撃のある日のマスは `/timetable/operation;operation_number=70;date=2026-11-02` へのリンク（`data-testid="day-link"`）
  - 各マスに編成番号を受け持った順に並べ、推定（`sightedAsOperation` あり）には「?」が付く（`app-formation-number-link` を使い、「?」はリンクの外。運用別時刻表の見出しと同じ）
  - `serviceDays[date] === false` の日は `data-testid="day-off"` で薄く（`tw-opacity-40`）、リンクにせず、編成も出さない
  - `canGoPrev` が false なら「前の月」ボタンが disabled、`canGoNext` も同じ
- [ ] **Step 2: 形式の日数の spec を書く** — 「12000 18 日」「不明 2 日」の形で並ぶ。目撃が無い月はカードを出さない。割合（%）は出さない
- [ ] **Step 3: 落ちるのを見る** — `npx jest --no-cache --testPathPatterns=src/app/pages/records/records-operation/components/(records-operation-calendar|records-operation-type-days)` → FAIL
- [ ] **Step 4: 実装する** — 見た目は編成の記録のカレンダーと「充当された運用」のカードにそろえる（月の送り・曜日の見出し・赤い日・祝日名・今日の印・`tw-rounded-card`）。1 マスに 3 つ以上入る日は折り返す（情報を削らない）
- [ ] **Step 5: 通るのを見る** — 既定と `TZ=UTC` で PASS
- [ ] **Step 6: Commit** — `feat: :sparkles: 運用の記録のカレンダーと充当された形式のカードを足す`

---

### Task 6: 操作帯・要約・行路のカードとページ本体

**Files:**
- Create: `src/app/pages/records/records-operation/components/records-operation-controls/`（ts・html・spec）
- Create: `src/app/pages/records/records-operation/components/records-operation-summary/`（ts・html・spec）
- Create: `src/app/pages/records/records-operation/components/records-operation-route/`（ts・html・spec）
- Create: `src/app/pages/records/records-operation/records-operation.component.{ts,html,spec.ts}`
- Create: `src/app/pages/records/records-operation/records-operation.route.ts`

**Interfaces:**
- Consumes: Task 3〜5 のすべて。`CalendarListState.calendars`、`TodaysCalendarListState.todaysCalendarId`・`todaysCalendarIds`、`toOperationSelectOptions`（`src/app/shared/operation-select-options.util.ts`）、`ControlBandComponent`、`EmptyStateComponent`、`SkeletonBarComponent`
- Produces: `RecordsOperationComponent`（selector `app-records-operation`）、`RECORDS_OPERATION_ROUTES`（`records-formation.route.ts` と同じ形。title `運用の記録`、description `運用ごとに、月のカレンダーで日々の編成を確認できます。今日の編成と、その月に最後に目撃された日も表示します。`）
  - `app-records-operation-controls`: inputs `calendars: CalendarDetailsDto[]`、`calendarId: string | null`、`operations: OperationDetailsDto[]`、`operationNumber: string | null`。outputs `calendarChange: string`、`operationNumberChange: string`。ダイヤは `mat-select`（表示は `formatCalendarLabel`）、運用番号は `mat-select`（候補は `toOperationSelectOptions(operations)`）
  - `app-records-operation-summary`: inputs `calendarLabel: string`、`operationNumber: string`、`today: string`、`todayEntry: { formationNumber: string | null; inferred: boolean; date: string } | null`、`lastEntry: { formationNumber: string | null; inferred: boolean; date: string } | null`
  - `app-records-operation-route`: inputs `operationNumber: string`、`trips: OperationTripsDto`、`stations: StationDetailsDto[]`（`RouteStationListState.stations`）

ページ本体の決まり（spec に書いて確かめる）:
- URL は `/records/operation;calendar_id=<id>;operation_number=70;month=2026-12`。`calendar_id` が無ければ `todaysCalendarId()` で置き換える（`replaceUrl: true` で navigate）。サーバーでは今日を知らないので取得しない（編成の記録と同じ）
- `calendar_id` が `CalendarListState.calendars()` に無ければ「ダイヤが見つかりません」の `app-empty-state`
- `operation_number` が無ければ「運用番号を選んでください」の `app-empty-state`（操作帯を開くボタン付き。編成の記録と同じ）
- ダイヤの運用の一覧を取ったあと、その番号の運用が無ければ「このダイヤに 70運はありません」の `app-empty-state`。目撃は取らない
- 月は `parseOperationMonth(param, operationMonthBounds(calendar, currentMonth))`。前の月・次の月は範囲の中だけ
- 要約: `todaysCalendarIds()` にこのダイヤの id があれば `fetchSummary` を呼び、`todayEntry` に入れる。編成は `sightedAsOperation` があれば `expectedSighting.formation.formationNumber`（推定・「?」）、無ければ `latestSighting.formation.formationNumber`。`latestSighting` の鉄道日が今日でなければ `todayEntry` の編成は null（「今日の目撃はまだありません」）。ダイヤが今日のものでなければ `fetchSummary` を呼ばず、表示している月の `sightingsByDate` の最後の日の最後の目撃を `lastEntry` に入れる
- 要約には運用別時刻表へのリンクを置く（今日なら `/timetable/operation;operation_number=70`、最後に目撃された日なら `date=` を付ける）
- 改正の境目: 表示している月が `operationMonthBounds` の `min` か `max`（`endDate` がある場合）で、もう一方の改正に同じ `calendarName`・同じ運用番号の運用があれば、カレンダーの下に「2026年3月14日改正の 70運の記録」のリンクを置く。もう一方の改正の運用の一覧は、その月を開いたときだけ `OperationService.findManyByCalendarId` で取る
- 行路のカード: 最初の列車（`trips` を出発時刻の順に並べた先頭）の始発駅と `trip.depotOut`、最後の列車の終着駅と `trip.depotIn` を「かしわ台 出庫 → 海老名 入庫」の形で 1 行に出し、運用別時刻表へのリンクを置く。`trips` が取れなければカードを出さない
- 上の要素がそろうまで骨組みを出し、カレンダーを動かさない（編成の記録の `topSettled` と同じ）

- [ ] **Step 1: 3 つの部品の spec を書く**（操作帯: 選ぶと output が出る・候補に 100 が無い。要約: 今日の編成・「?」・今日の目撃が無いとき・最後に目撃された日。行路: 出庫と入庫の有無で文言が変わる）
- [ ] **Step 2: ページの spec を書く** — 上の「ページ本体の決まり」の各項を 1 件ずつ。`records-formation.component.spec.ts` を手本に、サービスはモックにする
- [ ] **Step 3: 落ちるのを見る** — `npx jest --no-cache --testPathPatterns=src/app/pages/records/records-operation` → FAIL
- [ ] **Step 4: 実装する**
- [ ] **Step 5: 通るのを見る** — 既定と `TZ=UTC` で PASS
- [ ] **Step 6: Commit** — `feat: :sparkles: 運用の記録のページを足す`

---

### Task 7: つなぐ（route・SSR・ナビ・説明・sitemap・運用別時刻表のリンク）

**Files:**
- Modify: `src/app/pages/records/records.route.ts`（`path: 'operation'` を `formation` の後に）、`src/app/pages/records/records.route.spec.ts`
- Modify: `src/app/app.routes.server.ts:83`（`{ path: 'records/operation', renderMode: RenderMode.Server, headers: LONG }`）
- Modify: `src/app/layout/components/sidenav/sidenav.component.html:128-132`（「編成の記録」の次に `routerLink="/records/operation"`「運用の記録」）と spec
- Modify: `src/app/layout/page-help/page-help.ts:118-124`（`'/records/operation'` を足す）と spec
- Modify: `src/sitemap.xml:37`（`https://v3.sotetsu-lab.com/records/operation` を足す）
- Modify: `src/app/pages/timetable/timetable-operation/components/timetable-operation-header/`（ts・html・spec）

**Interfaces:**
- Consumes: Task 6 の `RECORDS_OPERATION_ROUTES`

- [ ] **Step 1: spec を書く**
  - records.route: `operation` が読み込める
  - sidenav: 「運用の記録」が `/records/operation` を指す
  - page-help: `/records/operation` の説明がある
  - 運用別時刻表の見出し: `calendarId` と `operationNumber` があれば「この運用の記録」（`data-testid="records-link"`）が `/records/operation;calendar_id=<id>;operation_number=<番号>` を指し、`date` があれば `month=<date の月>` も付く。`calendarId` が無ければ出さない
- [ ] **Step 2: 落ちるのを見る** — 関係する spec を流して FAIL
- [ ] **Step 3: 実装する** — page-help の文は次のとおり:
  - `'1 つの運用に、1 か月の各日にどの編成が入ったかを、カレンダーに並べたページです。'`
  - `'上部の帯で、ダイヤと運用番号を選びます。目撃のある日のマスを選択すると、その日の運用別時刻表へ移動します。'`
  - `'「?」付きの編成番号は、同じ日の引き継ぎから推定したものです。薄いマスは、このダイヤで走らない日です。'`
  見出しのリンクは「運用行路図で見る」の隣に置く（狭い画面では折り返す）
- [ ] **Step 4: 通るのを見る** — 関係する spec が既定と `TZ=UTC` で PASS。そのあと Global Constraints の tsc 2 本・`npx ng lint`・決まりのテストが通る
- [ ] **Step 5: Commit** — `feat: :sparkles: 運用の記録をナビと運用別時刻表からつなぐ`

---

## 実装のあと（コントローラーが行う）

- 手元の api（Task 1 の版を build したもの）と `ng serve` で、実データを 360px・390px・1440px で見る。見る所: 2026-11 の平日ダイヤ 70運（祝日が薄い）、2026-03 の前の改正の平日ダイヤ（境目のリンク）、土休日ダイヤ、1 マスに 3 つ以上の編成が入る日
- api の PR → マージ → 版上げ（feat なので minor）→ デプロイのあとで、client の PR を出す。どれもユーザーに聞いてから
