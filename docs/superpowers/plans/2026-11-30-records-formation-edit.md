# 改造の記録の管理画面（M14 段 2）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** MANAGER が編成の 1 行（期間の行）の全車の改造の記録を画面で直し、`PUT` 1 回で保存できるようにする。

**Architecture:** api に `PUT /v3/formations/:formationId/modifications` を足す。編成の行の車両の記録を、domain クラスで検証してから 1 トランザクションで置き換える。client には `/records/formation/edit` を足す。ブラウザだけで描くページで、記録を「日付・種類・値・説明」でまとめた行として直し、保存で全車ぶんに広げて送る。編成の記録のページには、ハイドレーションの後に MANAGER にだけリンクを出す。

**Tech Stack:** api は NestJS 12・TypeORM 1.x・class-validator・Vitest。client は Angular 22（zoneless・SSR）・NgRx SignalStore・Angular Material・Jest。

**Spec:** `docs/superpowers/specs/2026-11-30-records-formation-edit-design.md`（client リポ）

## Global Constraints

- 種類は `livery`・`exterior`・`renewal`・`equipment`・`platform-door` の 5 つだけ
- 書き込みは `@RBAC(Role.MANAGER)` だけ。editor には開かない
- 保存は編成の行の単位で 1 回。車両や記録の単位で保存するエンドポイントは作らない
- 本文は `{ records: [{ vehicleId, modifiedOn, kind, value, description }] }`。記録の `id` は送らない。置き換えで `id`・`created_at` は変わってよい
- 消す範囲は期間で絞らない。その行の車両の記録を全部置き換える
- api は塗装の値の一覧を持たない（長さだけを検証）
- 書き込みで共有キャッシュ・CDN は捨てない（編成はどちらにも通していない）
- client の新しいページは `RenderMode.Client`・`no-store`。sitemap と page-help には足さない
- 塗装の値は会社の名前付き（`sotetsu-`・`tokyu-`・`jr-`）。client の実装ブランチは client #364 を merge した master から切る
- api の相対 import は `.js` 付き。strict。`as any`・`@ts-ignore` は使わない
- api のテストは SWC なのでサンドボックスの外で流す。client の jest は関係する spec だけを流し、`--testPathPatterns='src/app/[^/]+\.spec\.ts$'` の決まりのテストも流す。新しい spec は `--no-cache`、`TZ=UTC` でも流す
- 画面の文言は `docs/style-profile.md` の文体で書き、natural-japanese と yomiyasu で推敲する
- コミットは Conventional Commits＋絵文字。署名付きで、メッセージは `.context/commit-msg.txt` に書いて `git commit -F`

## Review Focus

1. 本番にまだ会社の名前の無い古い塗装の値（`10000-ynb` など）や、表に無い値が入っている車両。直す画面に開いて保存しても、その値が消えずに残るのが自然（Task 6 の `toEditRows` と候補のテストで押さえる）
2. 選んだ期間の行の車両が、別の編成にいたころの記録を持っている場合。画面に出て、保存しても消えずに送り直される（Task 6 の `expandToRecords` のテスト）
3. 保存ボタンの二度押し。2 回目は送らない（Task 7 のテスト）
4. 編成番号に行が無い、または `formation_id` がその番号の行でない場合。空の画面で保存できてしまわず、「見つからない」と出す（Task 7 のテスト）
5. 号車に車両が付いていない行（`vehicle` が無い号車）。落ちずに、その号車を飛ばす（Task 6 のテスト）

---

## api（`sotetsu-lab-v3-api`）

作業場所：master から worktree `../wt-api-mod-write`、ブランチ `feat/formation-modifications-write`、空の `first commit`。

### Task 1: 編成の改造の記録の domain クラス

**Files:**
- Create: `src/libs/formation/domain/formation-modifications.domain.ts`
- Test: `src/libs/formation/domain/formation-modifications.domain.spec.ts`

**Interfaces:**
- Produces:
  - `export const MODIFICATION_KINDS = ['livery', 'exterior', 'renewal', 'equipment', 'platform-door'] as const;` と `type ModificationKind`
  - `export interface VehicleModificationProps { vehicleId: string; modifiedOn: string | null; kind: ModificationKind; value: string | null; description: string | null; }`
  - `export class FormationModifications extends AggregatedRoot<{ vehicleIds: string[]; records: VehicleModificationProps[] }>`
    - `static create(props: { formationId: string; vehicleIds: string[]; records: VehicleModificationProps[] }): FormationModifications`。id は `formationId`
    - `getVehicleIds(): string[]`、`getRecords(): VehicleModificationProps[]`、`getRecordsOf(vehicleId: string): VehicleModificationProps[]`

- [ ] **Step 1: 失敗するテストを書く**

```ts
describe('FormationModifications.create', () => {
    const base = { formationId: 'f-1', vehicleIds: ['v-1', 'v-2'] };
    it('行の車両の記録を受け、車両ごとに取り出せる', () => {
        const d = FormationModifications.create({ ...base, records: [
            { vehicleId: 'v-1', modifiedOn: null, kind: 'livery', value: 'sotetsu-10000-ynb', description: null },
            { vehicleId: 'v-2', modifiedOn: '2024-06-10', kind: 'platform-door', value: null, description: null },
        ] });
        expect(d.getRecordsOf('v-1')).toHaveLength(1);
        expect(d.getRecordsOf('v-2')[0].kind).toBe('platform-door');
    });
    it('行に無い車両の記録は UseCaseError', () => {
        expect(() => FormationModifications.create({ ...base, records: [
            { vehicleId: 'v-9', modifiedOn: null, kind: 'renewal', value: null, description: null },
        ] })).toThrow(UseCaseError);
    });
    it('livery で value が null か空は UseCaseError', () => {
        expect(() => FormationModifications.create({ ...base, records: [
            { vehicleId: 'v-1', modifiedOn: null, kind: 'livery', value: null, description: null },
        ] })).toThrow(UseCaseError);
    });
    it('records が空でもよい（全部消す）', () => {
        expect(FormationModifications.create({ ...base, records: [] }).getRecords()).toEqual([]);
    });
});
```

- [ ] **Step 2: 流して落ちるのを確かめる**

Run（サンドボックス外）: `npx vitest run src/libs/formation/domain/formation-modifications.domain.spec.ts`
Expected: FAIL（モジュールが無い）

- [ ] **Step 3: 実装する**

`TripBlock`（`src/libs/trip-block/domain/trip-block.domain.ts`）と同じ形。`create` の中で検証し、違反は `UseCaseError`（`src/core/classes/custom-error.ts`）に `{ vehicleId }` などを付けて投げる。

- [ ] **Step 4: 流して通るのを確かめる**（Step 2 と同じコマンドで PASS）

- [ ] **Step 5: コミット** `feat: :sparkles: 編成の改造の記録の domain を足す`

### Task 2: 置き換えの command

**Files:**
- Modify: `src/libs/vehicle/infrastructure/models/vehicle-modification.model.ts`（`@ManyToOne` に `orphanedRowAction: 'delete'`）
- Modify: `src/libs/vehicle/infrastructure/models/vehicle.model.ts`（`modifications` の `@OneToMany` に `cascade: true`）
- Create: `src/libs/formation/infrastructure/commands/formation-modifications.command.ts`
- Modify: `src/libs/formation/formation.libs.module.ts`（`VehicleModel` を forFeature に足し、command を providers・exports に）
- Test: `src/libs/formation/infrastructure/commands/formation-modifications.command.spec.ts`

**Interfaces:**
- Consumes: Task 1 の `FormationModifications`
- Produces: `FormationModificationsCommand.replace(domain: FormationModifications): Promise<void>`

- [ ] **Step 1: 失敗するテストを書く**

`trip-block.command.spec.ts` と同じく repository と manager を手で作る。確かめること：
- `manager.transaction` の中で `manager.getRepository(VehicleModel).save` が 1 回呼ばれる
- 渡す配列は `domain.getVehicleIds()` の全車ぶんで、各要素は `{ id, modifications: [...] }`。記録の無い車両も `modifications: []` で入る（全部消すため）
- 記録の要素に `id` が無い

- [ ] **Step 2: 落ちるのを確かめる**（`npx vitest run …command.spec.ts`、サンドボックス外）

- [ ] **Step 3: 実装する**

`VehicleModel` を `{ id, modifications }` だけで作って save する。外れた記録は `orphanedRowAction: 'delete'` で TypeORM が DELETE する（ADR-0018 と同じ仕組み）。モデルの変更はスキーマを変えないので migration は要らない。念のため `npm run migration:generate` を流し、差分が出ないことを確かめる（出たら止めて報告）。

- [ ] **Step 4: 通るのを確かめる**

- [ ] **Step 5: 手元の DB で確かめる**

手元の Supabase（本番の写し）で、トランザクションの中で 10701 の行に記録を 2 件入れ、1 件にして save し、`vehicle_modifications` の行数と、行の外の車両の記録が変わらないことを見る。最後に ROLLBACK。結果は Task 3 の ADR に書く。

- [ ] **Step 6: コミット** `feat: :sparkles: 編成の改造の記録を置き換える command を足す`

### Task 3: PUT のエンドポイントと ADR

**Files:**
- Create: `src/libs/formation/usecase/dtos/replace-formation-modifications.dto.ts`
- Create: `src/libs/formation/usecase/params/formation-id.param.ts`（`@IsUUID()` の `formationId`）
- Modify: `src/libs/formation/usecase/formation.v3.service.ts`（`replaceModifications`）
- Modify: `src/libs/formation/presentation/formation.v3.controller.ts`（`@Put('/:formationId/modifications')`）
- Modify: `src/libs/formation/formation.v3.module.ts`（必要なら）
- Modify: `docs/adr/0020-vehicle-modifications.md`（「書き込み」の節を追記）
- Test: `formation.v3.service.spec.ts`・`formation.v3.controller.spec.ts`（無ければ作る）・DTO の spec

**Interfaces:**
- Consumes: Task 1・2
- Produces: `PUT /v3/formations/:formationId/modifications` → 200 で `FormationDetailsDto`（`include=vehicleFormations.vehicle.modifications` と同じ形）

決めた値：
- DTO：`records` は `@IsArray() @ValidateNested({ each: true }) @Type(...)`、`@ArrayMaxSize(500)`。各要素は `vehicleId` `@IsUUID()`、`modifiedOn` `@IsOptional() @IsDateString({ strict: true })`＋`YYYY-MM-DD` の `@Matches`（null 可）、`kind` `@IsIn(MODIFICATION_KINDS)`、`value` `@IsOptional() @IsString() @MaxLength(64)`、`description` `@IsOptional() @IsString() @MaxLength(500)`。違反は ValidationPipe の 422
- service：`FormationQuery` でその id の行を `vehicleFormations` 付きで読む。無ければ `NotFoundException`（404）。行の `vehicleId` を集めて `FormationModifications.create`、`command.replace`、最後に同じ行を `include=vehicleFormations.vehicle.modifications` で読み直して返す
- controller：クラスに `@UseGuards(AuthGuard, RBACGuard)` が無ければメソッドに付ける。`@RBAC(Role.MANAGER)`。GET の `@CacheControl` は変えない
- 共有キャッシュ・CDN・socket は呼ばない

- [ ] **Step 1: 失敗するテストを書く**
  - service：無い id で `NotFoundException`／行の車両 id を domain に渡し command を 1 回呼ぶ／行に無い vehicleId で `UseCaseError`
  - DTO：`kind: 'paint'` で検証エラー／`modifiedOn: '2024/6/10'` で検証エラー／`modifiedOn: null` は通る／`description` 501 字で検証エラー
  - controller：`Reflect.getMetadata` で `@RBAC` が `[Role.MANAGER]` だけ
- [ ] **Step 2: 落ちるのを確かめる**
- [ ] **Step 3: 実装する**
- [ ] **Step 4: 通るのを確かめる**。そのあと `npm run lint` と `npm run build`
- [ ] **Step 5: 手元の api で通しを確かめる**

手元の api（M23 の dev の DB）に、`dev-manager` でログインしたトークンで `PUT` を送り、200 と返った記録を見る。`dev-editor` では 403、トークン無しでは 401 になること。

- [ ] **Step 6: ADR-0020 に追記する**

書き込みのエンドポイント、MANAGER だけ、置き換えの範囲（期間で絞らない）、`id` が変わること、キャッシュを捨てない理由、Task 2 Step 5 の結果。natural-japanese と yomiyasu で推敲する。

- [ ] **Step 7: コミット** 機能 `feat: :sparkles: 編成の改造の記録を置き換える PUT を足す` と、docs `docs: :memo: ADR-0020 に改造の記録の書き込みを書き足す` に分ける

api の PR → CI → merge → 版上げ（feat なので minor）→ デプロイは、どれもユーザーに聞いてから行う。

---

## client（`sotetsu-lab-v3-client`）

作業場所：#364 を merge した master から worktree `../wt-client-mod-edit-impl`、ブランチ `feat/records-formation-edit`、空の `first commit`。この設計書と計画のコミット（`docs/records-formation-edit`）を cherry-pick して同じ PR に入れる。api のデプロイの後に出す。

### Task 4: 編成の取得と書き込み（libs）

**Files:**
- Modify: `src/app/core/query-cache/query-invalidator.ts`（tag `formation`）
- Modify: `src/app/libs/formation/infrastructure/models/formation.model.ts`・`builders/formation.dto.builder.ts`・`usecase/dtos/formation-details.dto.ts`（号車の `vehicleId`）
- Modify: `src/app/libs/formation/infrastructure/queries/formation.query.ts`（`findManyByFormationNumber` に tag、`replaceModifications` を足す）
- Modify: `src/app/libs/formation/usecase/formation.service.ts`
- Test: `query-invalidator.spec.ts`・`formation.query.spec.ts`・`formation.dto.builder.spec.ts`・`formation.service.spec.ts`

**Interfaces:**
- Produces:
  - `QueryInvalidationTag = 'timetable' | 'sighting' | 'formation'`。`RELOAD_WINDOW_MS.formation = 3_600_000`（api の `CACHE_CONTROL.MASTER` と対）。`WRITTEN_AT_KEYS.formation = 'sotetsu-lab:formation-written-at'`
  - `VehicleFormationDto` に `vehicleId: string`
  - `export interface ReplaceModificationRecordDto { vehicleId: string; modifiedOn: string | null; kind: string; value: string | null; description: string | null; }`（`usecase/dtos/`）
  - `FormationService.replaceModifications(params: { formationId: string; records: ReplaceModificationRecordDto[] }): Observable<FormationDetailsDto>`。成功したら `QueryInvalidator.invalidate('formation')`

- [ ] **Step 1: 失敗するテストを書く**
  - invalidator：`invalidate('formation')` の後 `requestCache('formation')` が `'reload'`、3,600,001 ミリ秒後は `'default'`
  - query：`findManyByFormationNumber` の GET に `cache` が `requestCache('formation')` の値で付く。`invalidated$` に `'formation'` が来たら同じ引数で取り直す（operation の query の spec と同じ確かめ方）
  - query：`replaceModifications` が `PUT {v3}/formations/f-1/modifications` に `{ records }` を送り、`include=vehicleFormations.vehicle.modifications` 付きの形で DTO に組む
  - builder：号車の `vehicleId` が DTO に入る
  - service：成功で `invalidate('formation')` が 1 回、失敗では呼ばない
- [ ] **Step 2: 落ちるのを確かめる**（`npx jest --no-cache --testPathPatterns='query-invalidator|libs/formation'`）
- [ ] **Step 3: 実装する**。tag と取り直しは `operation.query.ts` と `operation-sighting.service.ts` の形に合わせる
- [ ] **Step 4: 通るのを確かめる**（同じコマンドと `TZ=UTC`）
- [ ] **Step 5: コミット** `feat: :sparkles: 編成の改造の記録を保存する取得と書き込みを足す`

### Task 5: 改造の経歴のまとめ方と塗装の定数を records の共有に移す

**Files:**
- Move: `src/app/pages/records/records-formation/constants/livery.ts` → `src/app/pages/records/shared/livery.ts`（`git mv`）
- Create: `src/app/pages/records/shared/modification-history.util.ts`（`formation-periods.util.ts` から `ModificationRecord`・`VehicleModifications`・`ModificationEntry`・`buildModificationHistory` を、`formation-display.util.ts` から `KIND_LABELS`（`MODIFICATION_KIND_LABELS` の名で export）・`ModificationRow`・`toModificationRow`・`formatSlashDate` を移す）
- Modify: 移したものを import している所すべて
- Move: 移した関数のテストを `src/app/pages/records/shared/modification-history.util.spec.ts` へ

**Interfaces:**
- Produces: `buildModificationHistory(cars: readonly { vehicleNumber: string }[], modifications: VehicleModifications): ModificationEntry[]`。第 1 引数を `FormationPeriod` から号車の配列に変える（編成の記録の側は `period.cars` を渡す）。中身と並びは今と同じ

振る舞いは変えない純粋な移動なので、新しいテストは足さない。

- [ ] **Step 1: 移す**
- [ ] **Step 2: 確かめる**：`npx jest --no-cache --testPathPatterns='pages/records'` と決まりのテスト、`npx eslint src/app/pages/records`、`npx tsc -p tsconfig.app.json --noEmit`。どれも通る
- [ ] **Step 3: コミット** `refactor: :recycle: 改造の経歴のまとめ方と塗装の定数を records の共有に移す`

### Task 6: 直す画面の計算（純粋な関数）

**Files:**
- Create: `src/app/pages/records/records-formation-edit/utils/modification-edit.util.ts`
- Test: 同じ場所の `modification-edit.util.spec.ts`

**Interfaces:**
- Consumes: Task 4 の DTO、Task 5 の `buildModificationHistory`・`LIVERIES`
- Produces:
  - `export interface EditCar { vehicleId: string; vehicleNumber: string; }`
  - `export interface EditRow { key: string; modifiedOn: string | null; kind: string; value: string | null; description: string | null; vehicles: string[] | 'all'; }`（`vehicles` は車両番号）
  - `selectPeriodRow(rows: FormationDetailsDto[], formationId: string | null, today: string): FormationDetailsDto | null`
  - `toEditCars(row: FormationDetailsDto): EditCar[]`（号車の順。`vehicle` の無い号車は飛ばす）
  - `toEditRows(row: FormationDetailsDto): EditRow[]`（`buildModificationHistory` で作り、`key` を振る）
  - `expandToRecords(rows: EditRow[], cars: EditCar[]): ReplaceModificationRecordDto[]`（`'all'` は全車に、車両番号は id に直す。空文字は null に）
  - `liveryCandidates(vehicleType: string): string[]`
  - `isDirty(initial: EditRow[], current: EditRow[]): boolean`（`key` を除いて比べる）

- [ ] **Step 1: 失敗するテストを書く**（値は例）
  - `selectPeriodRow`：`formationId` 指定でその行。番号の行に無い id は null。指定無しで `startDate <= today` かつ（`endDate` が空か `>= today`）の行。無ければ `startDate` の最も新しい行（空の始まりは最も古い）。行が 0 なら null
  - `toEditCars`：`vehicle` の無い号車を飛ばす（Review Focus 5）
  - `toEditRows`：全車に同じ記録 → `vehicles: 'all'`。10701 だけ → `['10701']`。行の車両が別の編成にいたころの記録も行になる。`value: '10000-ynb'`（表に無い古い値）もそのまま残る（Review Focus 1）
  - `expandToRecords`：`'all'` の 1 行が全車ぶんになる。`toEditRows` の結果をそのまま広げると、元の記録と同じ集合になる（Review Focus 2）
  - `liveryCandidates('10000')` が `['sotetsu-10000-group', 'sotetsu-10000-ynb']`。`'7000'` が `sotetsu-7000`・`sotetsu-new7000-red`・`sotetsu-new7000-group`。合うものが無い形式は `LIVERIES` 全部
  - `isDirty`：並びも中身も同じなら false、1 か所違えば true
- [ ] **Step 2: 落ちるのを確かめる**
- [ ] **Step 3: 実装する**

`liveryCandidates` の照合：値から会社の名前（最初の `-` まで）と頭の `new` を外した残りが、形式（小文字にしたもの）と等しいか、`形式-` で始まるものを選ぶ。

- [ ] **Step 4: 通るのを確かめる**（`--no-cache`、`TZ=UTC` でも）
- [ ] **Step 5: コミット** `feat: :sparkles: 改造の記録を直す画面の計算を足す`

### Task 7: 直す画面（ページ・ストア・ガード・ルート）

**Files:**
- Create: `src/app/core/guards/manager.guard.ts`・spec（`timetableEditGuard` と同じ形で `userState.isManager()`）
- Create: `src/app/core/guards/unsaved-changes.guard.ts`・spec（`CanDeactivateFn<{ hasUnsavedChanges(): boolean }>`。true なら `window.confirm`）
- Create: `src/app/pages/records/records-formation-edit/`
  - `records-formation-edit.component.ts/.html/.spec.ts`
  - `records-formation-edit.route.ts`
  - `stores/records-formation-edit.store.ts`
  - `services/records-formation-edit.service.ts`
  - `components/modification-row-form/`（足す・直すのフォーム）
- Modify: `src/app/pages/records/records.route.ts`（`path: 'formation/edit'` を `formation` より前に）
- Modify: `src/app/app.routes.server.ts`（`{ path: 'records/formation/edit', renderMode: RenderMode.Client, headers: NO_STORE }` を、records の行より前に）

**Interfaces:**
- Consumes: Task 4・6
- Produces: ルート `/records/formation/edit;formation_number=<番号>;formation_id=<id>`。ストアは `rows`（取った行）・`selected`（選んだ行）・`editRows`・`initialRows`・`saving`・`loadingQueue`

決めた文言（style-profile に合わせて推敲してから入れる。意味は変えない）：
- ガードで権限が無い：「改造の記録を直す権限がありません」
- 保存できた：「改造の記録を保存しました」
- 422：「入力に誤りがあります。日付と種類を確かめてください」
- 403：「改造の記録を直す権限がありません」
- そのほか：「保存できませんでした。通信の状態を確かめて、もう一度保存してください」
- 行が見つからない：「この編成の記録が見つかりません」
- 離れる前の確かめ：「保存していない変更があります。このページを離れますか」

- [ ] **Step 1: 失敗するテストを書く**
  - manager ガード：MANAGER は通す／未ログインは `/login?return_to=…`／editor は通知して `/`
  - unsaved ガード：変更が無ければ確かめずに true／あれば confirm の答えを返す
  - ページ：`formation_number` の行を読み、選んだ行の車両と記録の行を出す。`formation_id` が番号の行に無い・行が 0 なら「この編成の記録が見つかりません」と出し、保存ボタンを出さない（Review Focus 4）
  - 行を消して保存 → `replaceModifications` に `expandToRecords` の結果が渡る。成功で通知、`editRows` を返った行から作り直し、`isDirty` が false
  - 保存の最中（`saving`）にもう一度押しても 2 回目は送らない（Review Focus 3）
  - 失敗（422・403・500）で文言を分けて通知し、`editRows` は残る
  - 期間を切り替えると URL の `formation_id` が変わる
  - `beforeunload` で、変更があるときだけ `preventDefault`
- [ ] **Step 2: 落ちるのを確かめる**
- [ ] **Step 3: 実装する**

標準ページ構成（client の CLAUDE.md）に従う。`withSettingsStorage`・`withOfflineSnapshots` は使わない（書き込みの画面で、下書きを残すとほかの端末と食い違うため）。保存のときは `forceReload: true` で取り直さず、PUT の返り値で描き直す。部品は Material の form-field・select・datepicker 無しの `type="date"` 入力・checkbox。隣のページと同じ `tw-rounded-card` のカードに入れ、ページ名の大見出しは置かない。

- [ ] **Step 4: 通るのを確かめる**（関係する spec と決まりのテスト、`--no-cache`、`TZ=UTC`、eslint）
- [ ] **Step 5: 手で確かめる**

手元の api（Task 3 の版）と `ng serve`（サンドボックス外・`localhost`）で、`dev-manager` でログインして 10701 を開く。行を足して保存し、編成の記録のページに戻って改造の経歴と車両の絵に出ることを見る。`dev-editor` で開くとトップに戻ること。スマホ幅（390px）と PC 幅でスクリーンショットを撮り、隣のページと見比べる。

- [ ] **Step 6: コミット** `feat: :sparkles: 改造の記録を直す画面を足す`

### Task 8: 編成の記録のページからのリンク

**Files:**
- Modify: `src/app/pages/records/records-formation/components/records-formation-info/records-formation-info.component.ts/.html/.spec.ts`

**Interfaces:**
- Consumes: Task 7 のルート
- Produces: 改造の経歴の見出しの近くに「改造の記録を直す」のリンク。改造の経歴が 0 行でも、MANAGER には出す

- [ ] **Step 1: 失敗するテストを書く**
  - 最初の描画（`afterNextRender` の前）ではリンクが無い
  - `afterNextRender` の後、MANAGER ならリンクがあり、`/records/formation/edit;formation_number=10701;formation_id=<id>` を指す
  - editor・未ログインでは後でも無い
- [ ] **Step 2: 落ちるのを確かめる**
- [ ] **Step 3: 実装する**

`canEdit = signal(false)` を持ち、`afterNextRender` の中で `userState.isManager()` を読んで入れる。サーバーとブラウザの最初の DOM を同じにするためで、`@let` は使わない（`project_hydration_ng0509_let`）。

- [ ] **Step 4: 通るのを確かめる**
- [ ] **Step 5: SSR で確かめる**

`ng build -c production --optimization=false --output-path=.context/dist-noopt` を作り、`PORT=4301 node .context/dist-noopt/server/server.mjs` で立てる。Playwright で `/records/formation;formation_number=10701` を直接開き、`[ngh]` が残らないこと、GA の `app_error` が出ないことを見る。MANAGER でログインした状態でもリンクが出て、ハイドレーションが止まらないこと。

- [ ] **Step 6: コミット** `feat: :sparkles: 編成の記録に改造の記録を直すリンクを足す`

### Task 9: ロードマップ

**Files:**
- Modify: `docs/roadmap.md`（M14 の行に段 2 の管理画面を書く）

- [ ] **Step 1: 書く**（natural-japanese と yomiyasu で推敲）
- [ ] **Step 2: コミット** `docs: :memo: ロードマップの M14 に改造の記録の管理画面を書く`

client の PR → CI → merge → 版上げ（feat なので minor）→ デプロイは、どれもユーザーに聞いてから行う。
