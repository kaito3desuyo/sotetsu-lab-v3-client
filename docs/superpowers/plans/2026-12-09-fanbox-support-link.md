# 支援の入口 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ナビの一番下とトップの一番下に、pixivFANBOX への支援の入口を置く。

**Architecture:** URL と GA のイベント名を `core/support/support-link.ts` に 1 か所で持つ。ナビ（`SidenavComponent`）はリンクを 1 行足し、トップは新しい `DashboardSupportCardComponent` を `DashboardComponent` の `main` の最後に置く。どちらも押されたら `support_link` を `placement` 付きで送る。

**Tech Stack:** Angular 22・Angular Material（mat-nav-list・mat-icon）・Tailwind（`tw-` 接頭辞）・Jest

**Spec:** `docs/superpowers/specs/2026-12-09-fanbox-support-link-design.md`

## Global Constraints

- URL は `https://seapolis.fanbox.cc/`
- 本文：「Sotetsu Lab. のサーバー費用（月 約 7,000 円）は、pixivFANBOX でのご支援により賄っています。」
- リンク：「pixivFANBOX で支援する」。カードの見出し：「サイトを支援する」
- リンクは `target="_blank"` と `rel="noopener"`
- GA：`sendEvent('support_link', { placement: 'nav' | 'top' })`
- カードは「最新の目撃情報」と同じ `tw-rounded-card tw-bg-white tw-p-4`・見出しは `tw-m-0 tw-text-lg tw-font-bold tw-text-ink`

## Review Focus

- 新しいタブで開くこと：ナビのリンクを押しても、今のページ（投稿の書きかけなど）が消えない → 両方の spec で `target` と `rel` を確かめる
- ナビの現在地表示：外部リンクなので `routerLinkActive` を付けない。どのページでも光らない
- SSR：`window` を触らない（GA は既存のサービス経由だけ）
- 外へ出る印のアイコンは読み上げない（`aria-hidden="true"`）。新しいタブで開くことは読み上げで分かるように、リンク名に含める
- 1440px：トップは 2 列の下に全幅で並ぶ。カードだけ広がりすぎないかを実物で見る

---

### Task 1: 定数とナビのリンク

**Files:**
- Create: `src/app/core/support/support-link.ts`
- Modify: `src/app/layout/components/sidenav/sidenav.component.{ts,html}`
- Test: `src/app/layout/components/sidenav/sidenav.component.spec.ts`

**Interfaces:**
- Produces: `export const SUPPORT_URL = 'https://seapolis.fanbox.cc/'`・`export type SupportLinkPlacement = 'nav' | 'top'`・`export function sendSupportLinkEvent(ga: GoogleAnalyticsService, placement: SupportLinkPlacement): void`

- [ ] **Step 1: 失敗する spec を書く**（`describe('支援のリンク')`）
  - 「免責事項」の次に「pixivFANBOX で支援する」のリンクがあり、`href` が `SUPPORT_URL`・`target="_blank"`・`rel` に `noopener` を含む
  - リンクに `is-active` が付かない
  - 押すと `GoogleAnalyticsService.sendEvent` が `('support_link', { placement: 'nav' })` で呼ばれる
- [ ] **Step 2: `npx jest --testPathPatterns=sidenav.component.spec.ts` で落ちるのを見る**
- [ ] **Step 3: 実装する**。「このサイトについて」の「免責事項」の下に `<a mat-list-item [href]="supportUrl" target="_blank" rel="noopener" (click)="onSupportLinkClick()">`。中は `<span matListItemTitle>pixivFANBOX で支援する</span>` と、`matListItemMeta` の `<mat-icon aria-hidden="true">open_in_new</mat-icon>`（`operation-search-card` の注記のとおり、mat-icon に直接 matListItemMeta を付けず div で包む）。リンクの `aria-label` は「pixivFANBOX で支援する（新しいタブで開きます）」
- [ ] **Step 4: spec が通るのを見る**
- [ ] **Step 5: コミット** `feat: :sparkles: ナビに支援の入口を置く`

### Task 2: トップの支援カード

**Files:**
- Create: `src/app/pages/dashboard/components/dashboard-support-card/dashboard-support-card.component.{ts,html,spec.ts}`
- Modify: `src/app/pages/dashboard/dashboard.component.{ts,html}`（`app-dashboard-collapsible-cards` の下）

**Interfaces:**
- Consumes: Task 1 の `SUPPORT_URL`・`sendSupportLinkEvent`

- [ ] **Step 1: 失敗する spec を書く**
  - 見出し「サイトを支援する」・本文が Global Constraints の文と一致する
  - リンク「pixivFANBOX で支援する」の `href`・`target`・`rel`（Task 1 と同じ）
  - 押すと `('support_link', { placement: 'top' })`
- [ ] **Step 2: 落ちるのを見る**
- [ ] **Step 3: 実装する**。`<section class="tw-flex tw-flex-col tw-gap-2 tw-rounded-card tw-bg-white tw-p-4">`・`<h2>`・`<p class="tw-m-0 tw-text-sm">` 本文・`<p class="tw-m-0 tw-text-sm">` にリンク。リンクの色はサイトのほかの本文リンクにそろえる
- [ ] **Step 4: spec と dashboard.component.spec.ts が通るのを見る**
- [ ] **Step 5: コミット** `feat: :sparkles: トップに支援のカードを置く`

### Task 3: 実物の確認

- [ ] `npm run lint` と、変えたファイルの spec と `npx tsc -p tsconfig.app.json --noEmit` が通る
- [ ] 手元の `ng serve` で、トップとナビを 360px・390px・1440px で撮る。カードの角・余白・字の大きさが「最新の目撃情報」と同じか、リンクが新しいタブで開くかを確かめる
