# Daoji Platform - Domain Model & Architecture

## System Overview & Core Philosophy
Daoji Platform is the public-facing operational portal and administrative management system for Maggapaṭipadā Meditation Centre (道跡禪院). It serves as a resilient, bilingual bridge connecting retreat applicants and Dhamma students with monastic operations. The platform operates as a high-performance "dumb pipe"—providing schema-driven dynamic application forms, stateless application status inquiry, lightweight lodge intake & occupancy operations (`/admin/lodge`), recurring event calendars, editorial news, teachings, and static pages, a curated Dhamma Library with audio playlists, article series, and multi-format ebooks, multi-platform livestream gateways, and media archives, while deferring complex organizational fulfillment to external databases (Coda).

---

## Architectural Quirks & Essential Tweaks (Read First)
These eleven architectural conventions define how this platform solves specific operational, networking, and UX challenges:

1. **Zero-Flash Standalone Shell (`<StandaloneNotifier/>` & `<StandaloneLanguageSwitcher/>`):**
   * Standalone pages (public forms, status inquiry pages, standalone events, and standalone news/teaching/static pages) suppress the top navbar, header, footer, and persistent audio mini-player without hydration flashes.
   * **Mechanism:** Rather than waiting for a client-side `useEffect` to unmount shell components, `StandaloneNotifier` synchronously injects an inline `<style>header, footer, nav, [data-global-audio-bar] { display: none !important; }</style>` tag into the initial server-rendered HTML payload. `GlobalAudioBar` (wrapped in `<Suspense>` with `data-global-audio-bar="true"`) skips rendering on `?standalone=true`, and `PublicShell.tsx` gates its bottom player-clearance padding (`pb-24`) on `currentTrack && !isStandalone`.
   * **Strict DB vs. Query Enforcement:** When `is_standalone = true` on an Event or Content Page (`page`, `news`, `teaching`), standalone mode is enforced directly on the server (`forceStandaloneParam={false}`) so visitors cannot exit standalone mode by editing the URL. On public forms and status inquiry routes, `?standalone=true` is also supported and preserved across `/zh` $\leftrightarrow$ `/en` switches.

2. **Uniform `1.91:1` Master Asset Retention & Derivative Crop Partitioning:**
   * All cover banners across Events (`banner_asset_id` / `banner_original_asset_id`), Content Pages (`cover_asset_id` / `cover_original_asset_id`), and Forms (`bannerImageUrl` / `bannerOriginalImageUrl`) standardize on a **`1.91:1` (`1200×630`)** aspect ratio via `<CoverBannerPicker/>` and `<ImageCropModal/>`—matching OpenGraph social cards and compact list/grid thumbnails, and rendering full-width without artificial `max-height` letterboxing.
   * **Partitioning:** Cropped derivatives are saved under `derivatives/crops/YYYY/MM/...` with `is_system = true`. The user-facing Media Pool query strictly filters out `is_system = true` to prevent derivative crops from cluttering the asset library.

3. **Event-Code Scoped Submissions, Numeric Application Codes, Anchor Immutability & DRY Identity Gate:**
   * Applicant sequence numbers (`applicant_seq_num`) and return codes are scoped globally to `event_code` (e.g., `STAY`), **not** individual form IDs or event UUIDs.
   * **Unified Terminology (`Application Code` / `報名代碼`):** Standardized across all public interfaces so applicants never confuse their `[EVENT_CODE]-[DDDD-DDDD]` reference code (e.g., `OCT26-3829-1940`) with an SMS 2FA code. `<TokenDigitsInput/>` displays the event code as a fixed read-only badge and prompts for only the 8 trailing digits (`inputMode="numeric"`).
   * **Identity Anchors (Captured at Submission Time Only):** On initial application forms (`is_followup = false`), form builders can designate one `text` question as `Identity Anchor: Full Name` (`is_identity_name`) and one `mobile` question as `Identity Anchor: Mobile Number` (`is_identity_phone`). Question type dropdowns are locked while designated as anchors. Anchor columns (`applicant_name`, `applicant_phone_suffix`) are written strictly on first-time submission; saving a form schema never retroactively mutates historical submissions. When a non-followup form (such as the Lodge intake form) reuses a verified inline `applicant_token` for a returning guest, `submitPublicForm` forces `applicant_name = NULL` and `applicant_phone_suffix = NULL` so every token preserves exactly one active anchor row.
   * **DRY Side-by-Side Identity Verification (`<ApplicantIdentityGate/>`):** Both the Follow-up Form Pre-Gate (`FormPreGateScreen.tsx`) and the Status Inquiry page (`StatusInquiryClient.tsx`) render `<ApplicantIdentityGate/>`, placing **By Application Code** and **By Name & Phone** side-by-side. For inline `applicant_token` questions inside regular forms, `<TokenRecoveryModal/>` provides the same challenge verification, and `FormEngine.tsx` automatically verifies 8-digit inline tokens restored from `sessionStorage` or submitted directly against matching `is_test` records. The server canonicalizes the name (all spaces/punctuation stripped, lowercased) and phone (suffix-8 digits) and verifies that **exactly one non-archived anchor match exists** with non-empty anchor values.

4. **Dumb-Pipe-Safe Form Success Interpolation (`{{dataKey}}`), Event-Timezone Date Rules & ISO CSV Dates:**
   * `submitPublicForm` chains `.select('applicant_token, response').single()` onto the `submissions` `INSERT` mutation, returning the committed `response` JSONB to the submitting browser session without opening any public `SELECT` policy on `submissions`.
   * Admins can embed `{{dataKey}}` placeholders in both the **Success Title** and **Success Message** alongside `{{TOKEN_BOX}}`.
   * `interpolateSuccessText` (`lib/form-engine-utils.ts`) formats answers inline by field type (`text`/`textarea`/`email`/`mobile`/`applicant_token` as single-line text, `number` as raw number string, `select`/`radio`/`checkbox` as localized option labels, `date` as `yyyy-mm-dd`, and `time` as `hh:mm`). Valid keys left blank output `""`; unknown or unsupported keys (`file`, `info`) output `{{dataKey}}` literally. `<SuccessScreenPreview/>` renders live Indigo preview badges in the Form Builder.
   * **Two-Tier Event-Timezone Date Rules (`lib/form-engine-utils.ts`):** Date fields separate **Type 1 (`dateAvailability`)**—selectable window (`today ± N` / fixed date), blackout date ranges, and excluded weekdays rendered via a custom bilingual `<DatePickerInput/>`—from **Type 2 (`dateValidation`)**—structured `AND`/`OR` parameter clauses (e.g., `dep_date > arr_date` AND `dep_date < arr_date + 8`) that show live inline errors and disable the Submit button on failure. `"Today"` is computed strictly via `getTodayIsoInTimeZone(event.timezone)` (ignoring browser local time), and both tiers are enforced identically on the server in `submitPublicForm`.
   * **Uniform ISO CSV Dates (`formatCsvDateTime` & `formatCsvDate` in `components/admin/forms/submissions/submission-table-utils.ts`):** All submission CSV exports (General Forms and `/admin/lodge`) format `created_at` / `Submitted At` as `yyyy-mm-dd hh:mm:ss` (24-hour) and all `status_data` date fields and schema `date` answers as `yyyy-mm-dd`, pinned to the linked event's timezone.

5. **Stateless, Zero-PII Application Status & Multi-Stay Inquiry (`forms.status_config` & `submissions.status_data`):**
   * Initial application forms (`!is_followup`) can enable a public Status Inquiry portal (`/[locale]/form/[slug]/status` and a secondary link beneath the `Register Now` button in `<EventActionPortal/>`).
   * **Decoupled from Schema Lock:** Typed status field definitions (`select` | `date` | `text`), optional `initFromResponseKey` mappings, `historyLimit` (default `1`, e.g., `3` for Lodge), and bilingual Markdown instructions live in `forms.status_config` (guarded by `submissions:process` for general forms or `lodge:manage` for Lodge) so staff can update checkpoints even while a form is `open` or `closed`.
   * **Atomic Operational Initialization:** On submission `INSERT`, `buildInitialStatusData` copies configured `initFromResponseKey` answers (e.g., requested check-in/out dates) and `select` `defaultValue`s directly into `submissions.status_data`, keeping `submissions.response` immutable while staff edit operational values in `status_data`.
   * **Zero-PII Guarantee:** `inquireApplicantStatus` resolves the verified `applicant_token` (matching anchor rows only for Name + Mobile lookup) and selects **only** `applicant_token, created_at, status_data` up to `historyLimit`—never querying or returning `submissions.response`.
   * **Conditional Field Visibility & `{{TOKEN}}` Interpolation:** Status fields left unset on a submission without a `defaultValue` are omitted from the applicant's status view. Active option instructions support `{{TOKEN}}` interpolation so admins can embed pre-authenticated follow-up form links (e.g., `/zh/form/oct26-flight?token={{TOKEN}}`).

6. **Dynamic Registration State Inheritance & Crawler-Safe Public Resolution:**
   * When an event is set to `registration_mode: 'internal_form'`, the public action button's state (`upcoming`, `open`, `closed`) and destination URL are not stored statically on the event.
   * **Resolution:** `lib/events.ts` and `lib/content-pages.ts` use `getSupabaseAdmin()` (mirroring `getPublicForm` in `app/[locale]/form/[slug]/actions.ts`) to resolve public events, news, teachings, static pages, cover assets, venues, organizers, and linked forms (`id, slug, status, is_followup, status_config`) on the server without cookie or RLS discrepancies for anonymous visitors and social link preview crawlers (WhatsApp, WeChat, iMessage, Telegram).
   * **Explicit Status Filtering:** Public resolvers explicitly filter `.in('status', ['published', 'unlisted'])` on direct permalink lookups and `.eq('status', 'published')` on joined `event_articles` items so signed-in admins and anonymous visitors always see identical public data.

7. **Recurring Livestream Engine with Calendar Projection:**
   * Supports Zoom, YouTube, and Facebook Live simultaneously.
   * **Auto Mode:** An algorithmic projection engine calculates future recurring occurrences from RFC-5545 rules (`days_of_week`, `until_date`), filters out `blackout_dates`, and activates the live button strictly within `[session_start - open_minutes_before, session_end]`. Outside this window, it displays a localized countdown pill (`直播於 9月10日 19:15 開放` / *Opens at ...*).
   * **Manual Mode:** Broadcast state is driven by an explicit boolean `is_livestream_live`. When offline, the livestream entry remains completely hidden to prevent visual clutter.

8. **Language Priority Policy (`Public: zh > en`; `Admin: en > zh`) & Auto-Excerpt SEO Engine:**
   * **Public Portal (`/[locale]`):** Traditional Chinese (`/zh`) is primary and English (`/en`) is secondary (`zh > en`). All localized public fields resolve via `resolveBilingualText` (`current lang > other lang > nil`).
   * **Admin Workspace (`/admin`):** English is primary (`en > zh`), and most administrative interfaces are English-only (with Chinese shown where needed for bilingual content fields or localized previews).
   * **Zero-Friction Summaries (`resolveBilingualExcerpt` in `lib/seo.ts`):** Custom summaries (`summary_zh`, `summary_en`) are collapsed by default in `<BilingualCanvas/>`. When left blank, `resolveBilingualExcerpt` automatically strips Markdown formatting and inline media tokens (`{{play...}}`) from the opening ~150 characters of `body_zh` / `body_en` (`subtitleZh` / `subtitleEn` on forms) for OpenGraph descriptions and list previews.

9. **Immutable Short IDs, Mutable Vanity Slugs, Cross-Type 301 Redirects & Reserved Slug Guard (`lib/slug.ts`):**
   * Every public entity generates an immutable 8-character Base62 `short_id` (`nanoid(8)`).
   * Slugs are optional, mutable, sanitized to RFC 3986 safe characters (`a-z0-9\-_.~+%`), and validated on both client and server against `RESERVED_SLUGS` (`admin`, `api`, `events`, `event`, `post`, `news`, `teaching`, `resources`, `books`, `form`, `apply`, `tags`, etc.) so top-level static pages (`/[locale]/[id_or_slug]`) never collide with system routes.
   * Route resolvers query `WHERE short_id = $1 OR slug = $1` using double-quoted PostgREST filter values (`short_id.eq."${decoded}",slug.eq."${decoded}"`). Because `short_id` and `slug` are globally unique across `content_pages`, accessing a record on a non-matching route (or via legacy `/[locale]/post/[id_or_slug]`) issues a 301 permanent redirect to its canonical path (`/[id_or_slug]`, `/news/[id_or_slug]`, or `/teaching/[id_or_slug]`).

10. **Relative Markdown Heading Hierarchy, CJK Bold Flanking, Inline Media Triggers & Hyperlink Visual Separation (`<MarkdownRenderer/>`):**
    * `<MarkdownRenderer/>` runs `remarkGfm` alongside **`remark-cjk-friendly/parseOnly`** so CommonMark CJK punctuation flanking never breaks inline `**bold**` adjacent to Chinese punctuation or characters (e.g., `而已。**我們` or `**「重點」**中文`) without inserting artificial spaces into stored Markdown.
    * **Inline Timestamped Media Triggers:** When provided a `linkedResources` context, `<MarkdownRenderer/>` transforms pure-Markdown tokens (`{{play|MM:SS}}`, `{{play:audio|MM:SS}}`, `{{play:video|MM:SS}}`, `{{play:<short_id>|MM:SS}}`) into inline Terracotta/Teal pill buttons (`<InlineMediaTrigger/>`) that seek/play the Global Audio Mini-Player without disrupting an active queue or expand an inline `youtube-nocookie.com` embed at that exact timestamp.
    * Headings shift relative to a contextual `baseHeadingLevel` prop ($\text{effectiveLevel} = \min(6, \text{baseHeadingLevel} + \text{mdLevel} - 1)$): `baseHeadingLevel={2}` on Event/News/Teaching/Page/Book Chapter bodies, `3` on Form subtitles and success messages, `4` on Form `info` blocks and status instruction cards, and `5` on Form question hints.
    * **Heading vs. Link Distinction:** Top-level Markdown section headings (`h2`) feature a `3px` left accent bar in `--color-primary` (`#8E442A`) with charcoal ink (`#26241F`), `h3` uses deep sienna-umber (`#5C2A18`), and inline hyperlinks use complementary **Peacock Teal (`#0D6E6E`)** with a thick `2.5px` dotted jade underline (`#22A699`) that turns solid with a soft mint highlight (`#E0F5F2`) on hover.

11. **Silent Denial RBAC, Module-Scope Isolation & Immutable Forms:**
    * Permissions are strictly enforced server-side via `lib/permissions.ts` and `lib/auth-guards.ts`. Unauthorized UI controls (such as delete buttons, status selectors, or isolated workspace tabs) are silently omitted or disabled in the DOM rather than triggering disruptive error redirects.
    * Submission status mutations are separated into `submissions:process` (toggling `is_processed`, configuring `forms.status_config`, updating `submissions.status_data`, and bulk export processing) and `submissions:archive` (toggling `is_archived` via the `<Trash2/>` rubbish bin icon to exclude duplicate/invalid rows from identity lookup and status inquiry).
    * **Lodge RBAC Isolation (`forms.module_scope = 'lodge'`):** Managed exclusively by dedicated `lodge_admin` (`lodge:read/process/archive/manage` + asset upload) and `lodge_viewer` (`lodge:read`) roles—both assignable by `super_admin` and `team_manager` via `canAssignRole` (enforced client- and server-side in `team/actions.ts`). `assertFormPermission()` enforces namespace separation on all form/submission actions, `saveFormSchema` rejects converting the Lodge form to `is_followup = true`, and `/admin/forms`, `/admin/forms/builder`, `/admin/forms/[form_id]/submissions`, and `components/admin/events/FormPickerModal.tsx` strictly exclude or redirect `module_scope = 'lodge'` forms.
    * Once a form moves to `open` or `closed`, its question `schema` is locked. Backend Server Actions reject question schema mutations until the form is explicitly reverted to `draft`.

---

## Tech Stack & Infrastructure
* **Framework:** Next.js (App Router, Server Actions, Route Groups).
* **Styling:** Tailwind CSS (v4 `@theme inline` with Daoji Terracotta `#8E442A` brand palette, Peacock Teal `#0D6E6E` hyperlinks, and warm rice-paper surfaces).
* **Database & Auth:** Supabase (PostgreSQL with idempotent RLS policies, explicit `anon`/`authenticated` table grants, `pgcrypto`, and CDC audit triggers).
* **Storage:** Dual Cloudflare R2 bucket architecture via `@aws-sdk/client-s3`:
  * *Private Bucket:* Encrypted applicant file uploads partitioned into `submissions/test/` vs `submissions/real/`.
  * *Public CDN Bucket:* Custom domain `https://cdn.ajahnyiu.org` for media pool assets, cropped banners, PDF & EPUB ebooks, mirrored YouTube thumbnails, optional article covers, and `96kbps mono` streaming MP3s.
* **Upload Pipeline:** Direct browser-to-R2 presigned S3 PUT uploads bypassing serverless payload limits for files up to 100MB+ (hardened against missed-drop browser navigation via `hooks/usePreventWindowDrop.ts`).
* **Chinese Normalization & Ingestion (`scripts/ingest/` & `lib/`):** Idempotent local Node.js CLI pipelines (`import-ebooks.mjs`, `import-wechat.mjs`, `import-youtube.mjs`, `import-audio.mjs`, `match-article-resources.mjs`, documented in `scripts/ingest/README.md`) plus shared server-side helpers (`lib/s2hk.ts`, `lib/wechat-parser.ts`) reading `scripts/ingest/s2hk-glossary.json` (`opencc-js` `cn` → `hk`, single-pass longest-match glossary, HK corner brackets `「」`/`『』`), `cheerio` + `turndown`, `yt-dlp`, and `ffmpeg`/`ffprobe` (`96kbps` mono `44.1kHz` MP3).
* **Internationalization:** `next-intl` (Default `/zh`, English `/en`). All public strings centralized in `messages/` under `"EventDetail"`, `"PostDetail"`, `"TeachingDetail"`, `"Library"`, `"Player"`, and `"ApplyForm"`.
* **Infrastructure:** Vercel Hosting with Cloudflare Reverse Proxy for Mainland China network mitigation.

---

## Workspace Design System

### Palette Partitioning & Typography (`app/globals.css`)
* **Admin Dashboard (`/admin`):** Standardized on the **Indigo** system palette (`bg-indigo-600`, `text-indigo-600`, `bg-indigo-50`).
* **Public Portal (`/[locale]`):** Standardized on the **Daoji Terracotta & Warm Monastic Rice-Paper** palette (with OS dark-mode overrides disabled so the portal always renders on its intended warm light surfaces):
  * *Brand Primary:* `--color-primary: #8E442A` (from the official 道迹禅院 logo swatch `C=41 M=76 Y=100 K=13`), `--color-primary-hover: #743620`, `--color-primary-active: #5C2A18`, `--color-primary-soft: #F8EFEA`, `--color-primary-border: #E2C6B9`, `--color-accent-ochre: #B88644`.
  * *Distinct Hyperlinks (Peacock Teal & Jade):* `--color-link: #0D6E6E`, `--color-link-hover: #084C4C`, `--color-link-underline: #22A699`, `--color-link-highlight: #E0F5F2`.
  * *Warm Surfaces:* `--color-surface-base: #FCFAF7`, `--color-surface-card: #FFFFFF`, `--color-surface-cream: #F5EFE6`, `--color-surface-dark: #E6DDD0`.
  * *Ink Hierarchy:* `--color-ink-primary: #26241F` (titles & labels), `--color-ink-body: #3D3A33` (`16px` / `1.8` line-height long-form prose), `--color-ink-muted: #787166` (captions, dates, hints).
  * *Semantic Status Tokens:* `--color-status-success: #2D6A4F`, `--color-status-warning: #A16207`, `--color-status-danger: #B91C1C`.
* **Test Mode:** High-contrast Navy palette (`--color-surface-test: #1E1B4B`) to prevent accidental production testing.
* **Bilingual Font Stack (`--font-sans`):** `var(--font-geist-sans), -apple-system, BlinkMacSystemFont, "PingFang TC", "Noto Sans TC", "HarmonyOS Sans TC", "Microsoft JhengHei", "Heiti TC", sans-serif`.

### Canonical Public Display Terminology (`messages/zh.json` & `messages/en.json`)
* **Applicant Reference:** `Application Code` / `報名代碼`
* **Dhamma Library Format Tabs (`/[locale]/resources`):** `All / 全部`, `Audio / 錄音`, `Video / 錄影`, `Articles / 文章`, `Ebooks / 書籍`
* **Curated Collections:** `Audio Playlist / 錄音播放清單`, `Video Playlist / 錄影播放清單`, `Article Series / 系列專題`
* **Article ⟷ Media Pairing & Inline Triggers:** `Original Recording / 原錄音/原錄影`, `Read Edited Article / 閱讀文字整理稿`, `Play / 播放`, `Audio / 錄音`, `Video / 影片`
* **Online Ebook Reader (Ticket 27):** `Read Online / 線上閱讀`, `Continue Reading / 繼續閱讀`
* **Six Core Pillar Tags:** `Guided Meditation / 禪修引導`, `Dhamma Discourse / 佛法開示`, `Dhamma Q&A / 佛法答疑`, `Active Practice / 動中修行`, `Dialogue & Interview / 對談與訪談`, `Ebooks / 出版書籍`

### Component Primitives
* **Admin Navigation:** Collapsible `<AdminSidebar/>` with persistent `localStorage` state, smooth transitions, compact icon-only mode, and role-gated **Lodge** (`<BedDouble/>`) module link.
* **Admin Tables & Spreadsheet Filters:** `<AdminPageHeader/>`, `<AdminTableToolbar/>` (debounced search + status tabs), `<AdminTableCard/>`, `<AdminColumnHeaderFilter/>` & `useAdminTableFilters` (`components/admin/shared/AdminColumnFilter.tsx` — portal-rendered Google Sheets-style per-column value checklist filter & sort engine), `<StatusBadgeSelect/>`, `<ShareQrModal/>` (high-res QR PNG generation), and `<StatusConfigModal/>` (application status & Markdown instruction configurator).
* **Editor, Form Builder & Submissions Architecture:** Two-pane `<EditorLayout/>` with fixed 460px inspector, `<BilingualCanvas/>` (with collapsible optional summaries), `<CoverBannerPicker/>` (`1.91:1` canvas cropper with master retention), `<UrlSlugInspector/>`, modularized `BuilderClient` inspectors (`components/admin/forms/`: `<FormSettingsInspector/>`, `<SuccessConfigInspector/>`, `<FieldInspector/>`, `<FormBuilderCanvas/>`, `<DateRulesInspector/>`, supporting `embeddedFormId` & `hideFollowUpToggle`), and modularized Submissions primitives (`components/admin/forms/submissions/`: `<SubmissionStatusCell/>` for inline `select`/`date`/`text` status editing, `<SubmissionsTable/>`, `<SubmissionToolbarExtras/>`, and `submission-table-utils.ts` with `formatCsvDateTime` (`yyyy-mm-dd hh:mm:ss` in `events.timezone`) & `formatCsvDate` (`yyyy-mm-dd`)).
* **Lodge Management Workspace (`/admin/lodge`, `lib/lodge.ts`, `components/admin/lodge/`):** Pure anchor hydration & exact daily occupancy math in `lib/lodge.ts`; Server Actions in `app/admin/(dashboard)/lodge/actions.ts`; `<LodgeWorkspaceClient/>` (4-tab shell + one-time bootstrap flow & CSV export), `<LodgeLatestTab/>`, `<LodgePerDayTab/>` (Master–Detail Male/Female occupancy calendar), `<LodgePerGuestTab/>` (guest directory & stay history), `<LodgeSettingsTab/>` (embedded Form Builder, `<StatusConfigModal/>`, `/zh` & `/en` `<ShareQrModal/>`, and `lodge_config` mapper), and `<LodgeStayDrawer/>` (editable operational dates with strikethrough requested-date diff & per-stay `audit_logs` timeline).
* **Relational Pickers:** Extracted modals (`components/admin/events/FormPickerModal.tsx` strictly filtered to `module_scope = 'general'`, `<EventPickerModal/>` supporting both single-select and multi-select, `<ResourcePickerModal/>`, `<VenueModal/>`, `<OrganizerModal/>`).
* **Public Dhamma Library & Persistent Audio Player (`components/public/audio/`, `components/public/library/`, `lib/dhamma-library.ts`, `lib/media-utils.ts`):** `<AudioPlayerProvider/>` & `<GlobalAudioBar/>` mounted in `app/[locale]/layout.tsx` (`localStorage` queue, per-track `playbackPositions` resume, `MediaSession` API, queue-preserving `playAt` seek/insert, suppressed on standalone pages), `<TeachingMediaProvider/>`, `<OriginalRecordingDock/>`, `<InlineMediaTrigger/>`, and `<DhammaLibraryClient/>` (3D filtering + URL query sync).
* **Admin Knowledge Hub (`components/admin/resources/`):** `<ResourcesManagerClient/>`, `<ResourcePreviewModal/>` (inline MP3/YouTube/PDF preview), `<ResourceEditorModal/>`, `<CollectionsPanel/>`, and `<BatchAudioDropzone/>`.
* **Public Form & Status Engine (`app/[locale]/form/[slug]/FormEngine.tsx`, `components/public/form/`, `lib/form-engine-utils.ts`, `lib/status-inquiry.ts`):** Modularized into `<ApplicantIdentityGate/>` (shared side-by-side Application Code vs. Name + Mobile verification), `<FormPreGateScreen/>`, `<FormSuccessScreen/>` (with `{{dataKey}}` interpolation), `<FormFieldCard/>` & `<DatePickerInput/>` (with two-tier event-timezone availability and live parameter validation), `<TokenRecoveryModal/>`, `StatusInquiryClient.tsx` (`/[locale]/form/[slug]/status` with single- and multi-stay stacked card layouts), and shared input primitives (`<MobilePhoneInput/>`, `<TokenDigitsInput/>`).

---

## Core Domains & Schema Architecture

#### Core Entity-Relationship Diagram

```mermaid
erDiagram
    organizers ||--o{ events : "hosts"
    venues ||--o{ events : "locates"
    events ||--o{ forms : "scopes"
    forms ||--o{ submissions : "collects"
    events ||--o{ event_articles : "links"
    content_pages ||--o{ event_articles : "attached_to"
    content_pages ||--o{ article_resources : "pairs"
    resources ||--o{ article_resources : "sources"
    events ||--o{ collections : "groups"
    collections ||--o{ collection_items : "orders"
    resources ||--o{ collection_items : "included_in"
    content_pages ||--o{ collection_items : "included_in"
    assets ||--o{ resources : "backs"
    resources ||--o{ book_chapters : "chapters (Sprint 27)"
```

#### RBAC, Module Isolation & DB Client Attribution

```mermaid
flowchart LR
    Action["Staff Server Action"] --> Guard["assertFormPermission(formId, generalPerm, lodgePerm)"]
    Guard --> Scope{"forms.module_scope"}
    Scope -->|"'general'"| GenPerm["Requires forms:* / submissions:*"]
    GenPerm --> GenUI["/admin/forms & FormPickerModal"]
    Scope -->|"'lodge'"| LodgePerm["Requires lodge:* (lodge_admin / lodge_viewer)"]
    LodgePerm --> LodgeUI["/admin/lodge (Isolated)"]

    subgraph DBClients["Supabase Client Discipline"]
        direction TB
        UserClient["createClient() — User JWT"] --> CDCTables["CDC Tables (forms, events, content_pages, resources, collections, team_members)"]
        CDCTables --> CDCTrigger["log_cdc_mutation() captures auth.uid()"]
        AdminClient["getSupabaseAdmin() — Service Role"] --> PublicReads["Crawler-safe public reads (published / unlisted) & auth guards"]
        AdminClient --> SubWrites["submissions.status_data / is_archived + Zero-PII logSubmissionStatusAudit()"]
    end
```

#### Public Submission & Zero-PII Status Inquiry Flow

```mermaid
sequenceDiagram
    actor Guest
    participant UI as FormEngine / StatusInquiryClient
    participant Server as Public Server Actions
    participant DB as submissions (PostgreSQL)

    Note over Guest,DB: 1. Public Form Submission (submitPublicForm)
    Guest->>UI: Fill form (dates checked in event.timezone)
    UI->>Server: submitPublicForm(formId, answers, isTest)
    alt First-time applicant
        Server->>Server: Mint [CODE]-DDDD-DDDD & populate identity anchors
    else Returning guest reusing inline applicant_token
        Server->>Server: Verify token & force applicant_name = NULL, applicant_phone_suffix = NULL
    end
    Server->>Server: buildInitialStatusData(status_config, answers)
    Server->>DB: INSERT (immutable response + initialized status_data) RETURNING applicant_token, response
    DB-->>Server: Committed applicant_token & response
    Server-->>UI: Return token & response for {{dataKey}} success interpolation (no public SELECT)

    Note over Guest,DB: 2. Stateless Zero-PII Status Inquiry (inquireApplicantStatus)
    Guest->>UI: Submit Application Code OR Name + Mobile Suffix-8
    UI->>Server: inquireApplicantStatus(slug, credentials)
    Server->>DB: Resolve unique non-archived anchor row -> applicant_token
    Server->>DB: SELECT applicant_token, created_at, status_data LIMIT historyLimit (Zero-PII: no response)
    DB-->>Server: Status rows
    Server-->>UI: Resolved status badges & {{TOKEN}}-interpolated Markdown instructions
```

### 1. `events` (Operational Event Domain)
* **Identity:** `id` (UUID PK), `short_id` (Base62 unique), `slug` (RFC 3986 unique, nullable).
* **Bilingual Content:** `title_zh`, `title_en`, `summary_zh`, `summary_en`, `body_zh`, `body_en`.
* **Instruction Languages:** `languages` (`TEXT[]`, default `'{cantonese}'` — Cantonese, Mandarin, English, Thai).
* **Schedule & Recurrence:** `start_date`, `end_date`, `timezone` (default `'Asia/Hong_Kong'`, also authoritative for linked form date rules), `is_all_day` (boolean), `recurrence_rule` (JSONB: frequency, interval, days_of_week, until_date), `blackout_dates` (`DATE[]`).
* **Location Channels:**
  * *In-Person:* `is_in_person` (boolean), `venue_id` (FK $\rightarrow$ `venues.id`), `venue_override_zh`, `venue_override_en`.
  * *Livestream:* `is_livestream` (boolean), `is_livestream_live` (boolean, manual override), `livestream_config` (JSONB: `mode` ['auto' | 'manual'], zoom, youtube, facebook URLs, meeting IDs, passcodes, open minutes).
* **Registration Gate:** `registration_mode` (`internal_form` | `external_url` | `not_required`), `code` (1–8 uppercase alphanumeric, required for forms), `linked_form_id` (FK $\rightarrow$ `forms.id`, indexed via `idx_events_linked_form`), `external_url`, `registration_status`, `cta_label_zh`, `cta_label_en`.
* **Media & Shell:** `banner_asset_id` (cropped `1.91:1`), `banner_original_asset_id` (master), `status` (`draft` | `published` | `unlisted` | `archived`), `is_featured`, `is_standalone`.

### 2. `forms` & `submissions` (Dynamic Form, Status Inquiry & Lodge Engine)
* **`forms`:** `id` (UUID PK), `slug`, `event_id` (UUID FK $\rightarrow$ `events.id` ON DELETE SET NULL), `title`, `is_followup` (token-gated), `module_scope` (`'general' | 'lodge'`, default `'general'`, unique partial index `idx_forms_single_lodge` enforcing at most one `'lodge'` form), `status` (`draft` | `open` | `closed`), `schema` (JSONB: fields, validation including `dateAvailability` and `dateValidation`, conditions, token-box & `{{dataKey}}` positioning, anchor designations `is_identity_name` and `is_identity_phone`), `status_config` (JSONB: `enabled`, `historyLimit`, `introZh`, `introEn`, `fields` array with `type` `'select' | 'date' | 'text'`, `initFromResponseKey`, option badge tones, and bilingual Markdown instructions supporting `{{TOKEN}}`), `lodge_config` (JSONB: stay-level `status_data` keys, guest-level anchor sex mapping, and optional Male/Female soft capacities).
* **`submissions`:**
  * `id` (UUID PK), `form_id` (FK), `event_id`, `event_code`.
  * `locale`: Nullable `TEXT` recording the exact route locale code (`zh`, `en`, etc.) used when submitting the form, with no default assumption.
  * `applicant_token`: 8-digit numeric Application Code (`[CODE]-DDDD-DDDD`).
  * `applicant_seq_num`: Sequential counter scoped to `event_code` (retained automatically when returning guests reuse an existing token).
  * `applicant_name`: Canonicalized full name (all whitespace/punctuation stripped, lowercase); populated only on first-time anchor submissions (`NULL` on follow-up and returning-guest rows).
  * `applicant_phone_suffix`: Suffix-8 mobile digits (`NULL` on follow-up and returning-guest rows).
  * `response`: Immutable JSONB raw answers (returned to the submitting session on `INSERT` for `{{dataKey}}` success interpolation; never exposed on status inquiry).
  * `status_data`: JSONB flat map (`{ [fieldKey]: value }`) storing assigned operational status checkpoints and actual stay dates per submission, atomically initialized on `INSERT` via `buildInitialStatusData`.
  * `is_archived`: Boolean flag (toggled via `<Trash2/>` rubbish bin icon) to de-index duplicate or invalid records from challenge recovery and status inquiry.
  * `is_test`, `is_processed`.
  * **Partial Indexes:** `idx_submissions_form_token_created` (multi-stay lookup) and `idx_submissions_form_anchors` (anchor profile resolution).

### 3. `content_pages`, `event_articles` & `article_resources` (Editorial News, Teachings & Static Pages)
* **`content_pages`:** `id` (UUID PK), `short_id` (Base62 unique), `slug` (RFC 3986 unique, nullable, guarded by `RESERVED_SLUGS`), `type` (`'page' | 'news' | 'teaching'`, default `'news'`), `title_zh`, `title_en`, `summary_zh`, `summary_en`, `body_zh`, `body_en`, `cover_asset_id` (cropped `1.91:1`), `cover_original_asset_id` (master), `is_pinned_in_feed` (boolean), `is_standalone` (boolean), `external_source_key` (nullable unique for idempotent WeChat imports), `status` (`draft` | `published` | `unlisted` | `archived`), `published_at`.
* **`event_articles`:** Single source of truth N:M junction table (`event_id`, `article_id`, `sort_order`) linking news posts (`type = 'news'`) to one or more operational events.
* **`article_resources`:** N:M junction table (`article_id`, `resource_id`, `relation_type` IN `'source_audio' | 'source_video' | 'related'`, `start_seconds` nullable `INT`, `sort_order`) pairing edited teaching articles (`type = 'teaching'`) bi-directionally with source R2 audio files and YouTube videos.

### 4. `resources`, `collections`, `collection_items` & `book_chapters` (Dhamma Library & Curated Series)
* **`resources`:** `id` (UUID PK), `short_id` (Base62 unique), `slug`, `source_type` (`'asset' | 'youtube' | 'article' | 'external_link'`), `target_asset_id` (FK $\rightarrow$ `assets.id`), `target_page_id` (legacy FK $\rightarrow$ `content_pages.id`), `external_url`, `title_zh`, `title_en`, `description_zh`, `description_en`, `author_speaker_zh`, `author_speaker_en`, `cover_asset_id`, `duration_seconds` (`INT`), `recorded_at` (`TIMESTAMPTZ`), `external_source_key` (nullable unique for idempotent CLI imports), `media_meta` (`JSONB`: `subtitle_zh`/`_en`, `readmoo_url`, `formats: { pdf, epub }`, `youtube_id`, `playlist_id`, `channel_name`, `upload_date`, `language`, `thumbnail_url`, `format`, `bitrate_kbps`, `channels`, `sample_rate`, `file_size_bytes`, `original_filename`), `is_featured`, `status` (`'draft' | 'published' | 'unlisted' | 'archived'`).
* **`collections`:** Ordered flat series container (`id`, `short_id`, `slug`, `collection_type` IN `'audio_playlist' | 'video_playlist' | 'article_series'`, `title_zh`, `title_en`, `description_zh`, `description_en`, `cover_asset_id`, `event_id`, `external_source_key`, `is_featured`, `status`).
* **`collection_items`:** Ordered membership rows (`id`, `collection_id`, `resource_id`, `article_id`, `sort_order`) with check constraint enforcing exactly one target (`resource_id` OR `article_id`) and unique partial indexes preventing duplicates per collection.
* **`book_chapters` *(Sprint 27)*:** Child table (`id`, `resource_id` FK $\rightarrow$ `resources.id`, `slug`, `part_label_zh`/`en`, `title_zh`/`en`, `body_zh`/`en`, `toc_headings` JSONB, `sort_order`) storing structured Markdown chapters for online HTML reading and EPUB 3 generation without polluting `content_pages`.

### 5. `assets` (Media Pool) & `tags` / `taggables` (Taxonomy)
* **`assets`:** `id`, `file_url`, `s3_key`, `file_name`, `mime_type`, `file_size_bytes`, `width`, `height`, `alt_text_zh`, `alt_text_en`, `is_system` (boolean: hides derivative crops from general picker), `created_by`.
* **`tags` & `taggables`:** `tags` (`id`, `short_id`, `slug`, `name_zh`, `name_en`, `is_pillar`, `color`) joined polymorphically via `taggables` (`tag_id`, `taggable_id`, `taggable_type` IN `'event' | 'content_page' | 'resource' | 'asset' | 'collection'`). Six core pillar tags (`is_pillar = true`): `Guided Meditation / 禪修引導`, `Dhamma Discourse / 佛法開示`, `Dhamma Q&A / 佛法答疑`, `Active Practice / 動中修行`, `Dialogue & Interview / 對談與訪談`, and `Ebooks / 出版書籍`.

### 6. `venues` & `organizers`
* **`venues`:** `id`, `name_zh`, `name_en`, `address_zh`, `address_en`, `google_maps_url`, `amap_url` (Mainland China routing), `transport_guide_zh`, `transport_guide_en`, `timezone`.
* **`organizers`:** `id`, `name_en` (mandatory), `name_zh`, `url`, `description_zh`, `description_en`.

### 7. `audit_logs` (CDC System Ledger & Scoped Submission Audit)
* Automated Change Data Capture engine via `log_cdc_mutation()` tracking mutations across `forms`, `events`, `venues`, `organizers`, `assets`, `team_members`, `tags`, `content_pages`, `resources`, and `collections`.
* **Zero-PII Submission Audit (`logSubmissionStatusAudit` in `lib/audit.ts`):** `submissions` intentionally has **no** CDC trigger so applicant PII in `submissions.response` never enters `audit_logs`. Instead, staff mutations to `submissions.status_data` or `submissions.is_archived` write minimal key-level diffs (`UPDATE` / `ARCHIVE`) keyed by `record_id = submission.id` and `record_label = applicant_token`.
* Strictly records `CREATE` for all insert operations (check constraint enforced).
* Tracks `old_values`, `new_values`, `operation` (`CREATE`, `UPDATE`, `DELETE`, `ARCHIVE`), actor email/name, and resolved entity titles with visual diffing in the Admin Audit Logs Explorer.

---

## Public Routing & Visibility Matrix
* **Published Events (`status = 'published'`):** Visible in public `/[locale]/events` calendar listings (Ticket 26) and accessible via canonical permalink (`/[locale]/event/[id_or_slug]`, with 301 redirect from legacy `/[locale]/events/[id_or_slug]`).
* **Unlisted Events (`status = 'unlisted'`):** Excluded from `/[locale]/events` calendar listings, but resolve when accessed via direct permalink (`/[locale]/event/[id_or_slug]`). Used as the umbrella event for the isolated Lodge form (`code = 'STAY'`).
* **Public Forms & Status Inquiry (`/[locale]/form/[slug]` & `/[locale]/form/[slug]/status`):** Public forms resolve when `status = 'open'` (or in `?test=true` preview mode) for both `'general'` and `'lodge'` forms. Status inquiry resolves whenever `status_config.enabled = true` (even after `forms.status` moves to `'closed'`), returning up to `historyLimit` newest records with `robots: { index: false, follow: false }`.
* **News Articles (`type = 'news'`, `status IN ('published', 'unlisted')`):** Accessible via canonical permalink `/[locale]/news/[id_or_slug]`. Only `status = 'published'` news items appear in the `/[locale]/news` feed and under "Related Articles & Updates" on event detail pages.
* **Teaching Articles (`type = 'teaching'`, `status IN ('published', 'unlisted')`):** Accessible via canonical permalink `/[locale]/teaching/[id_or_slug]`. Only `status = 'published'` teaching items appear in `/[locale]/resources` (Dhamma Library) and `article_series` collections; teaching articles never appear in `/[locale]/news`.
* **Static Pages (`type = 'page'`, `status IN ('published', 'unlisted')`):** Accessible via top-level permalink `/[locale]/[id_or_slug]`, guarded by `RESERVED_SLUGS`.
* **Legacy & Cross-Type Redirects:** Legacy `/[locale]/post/[id_or_slug]` resolves the record and issues a 301 permanent redirect to `/[locale]/news/[id_or_slug]` or `/[locale]/teaching/[id_or_slug]`. Accessing any `content_pages` record under a mismatched route also 301 redirects to its canonical path based on `type`.
* **Published & Unlisted Resources, Collections & Books (`status IN ('published', 'unlisted')`):** Published items surface in `/[locale]/resources` with the audio-only global mini-player (`localStorage` queue) and direct new-tab PDF opening for ebooks; multi-format Book Landing & Chapter Reader routes (`/[locale]/books/[id_or_slug]` and `/[locale]/books/[id_or_slug]/[chapter_slug]`) ship in Ticket 27; unlisted items resolve only via direct link.
* **Draft / Archived (`status IN ('draft', 'archived')`):** Strictly restricted to authenticated staff inside the admin workspace (`/admin/events`, `/admin/content`, `/admin/forms`, `/admin/lodge`, `/admin/resources`).