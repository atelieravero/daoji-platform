# Sprint 25: Content Relations, Collections & Pre-Launch Bulk Ingestion [COMPLETED]

## Objective
1. Upgrade the content and media database schema *before* bulk loading—flattening `content_pages.type` into `'page' | 'news' | 'teaching'` with split canonical routes and adding N:M media pairing and curated collections so edited teaching articles, source audio/video recordings, ebooks, and sequential playlists/article series are relationally modeled from day one.
2. Build idempotent local CLI bulk-ingestion scripts (with explicit human-in-the-loop review manifests, local caches, and custom Simplified → Traditional Chinese glossary overrides) to populate the platform with Ajahn Yiu's existing archive across 4 sources plus cross-referenced article ⟷ media links.

---

## 1. Schema Refinements (`00_init_schema.sql`) & Route Split

### 1.1 Single-Layer `content_pages.type` & Canonical Route Split
* Flattened `content_pages.type` to `TEXT NOT NULL DEFAULT 'news' CHECK (type IN ('page', 'news', 'teaching'))` (migrating existing `'post'` rows to `'news'`) and added `external_source_key TEXT` (unique partial index for idempotent WeChat imports).
* **Canonical Route Map (with Cross-Type 301 Protection):**
  * `type = 'page'` → `/[locale]/[id_or_slug]` (Static Pages; `'teaching'` added to `RESERVED_SLUGS` in `lib/slug.ts`).
  * `type = 'news'` → `/[locale]/news/[id_or_slug]` (Operational bulletins, event notices, and recaps surfaced in `/[locale]/news` and Event detail pages; may quote or link to a teaching article in Markdown if needed).
  * `type = 'teaching'` → `/[locale]/teaching/[id_or_slug]` (Edited Dhamma articles adapted from audio/video recordings surfaced exclusively in `/[locale]/resources` and Article Series; never appear in `/[locale]/news`).
  * Legacy `/[locale]/post/[id_or_slug]` → lightweight 301 redirector resolving the record and forwarding to `/news/...` or `/teaching/...`.
  * Cross-type protection: if a record is reclassified between `'news'`, `'teaching'`, and `'page'`, visiting its old path issues a 301 permanent redirect to the canonical route.
* **Admin Content Workspace Updates (`/admin/content` & `ContentPageEditor.tsx`):**
  * Updated segmented type filter (`All`, `News`, `Teaching`, `Page`) and 3-way type selector in the editor inspector (scoping `event_articles` & `is_pinned_in_feed` to `'news'`, `article_resources` to `'teaching'`, and hiding feed/relation controls on `'page'`).

### 1.2 `resources` Media & Idempotent Import Metadata
* Added columns to `resources`:
  * `duration_seconds INTEGER` (Audio/video playback duration for podcast & library UI)
  * `recorded_at TIMESTAMPTZ` (Original class/retreat recording date, distinct from `created_at`)
  * `external_source_key TEXT` (Unique partial index for idempotent upserts: `ebook:<slug>`, `youtube:<video_id>`, `audio:<collection_slug>:<date>-<hash>`)
  * `media_meta JSONB NOT NULL DEFAULT '{}'::jsonb` (Stores source-specific metadata such as `readmoo_url`, `youtube_id`, `playlist_id`, `channel_name`, `upload_date`, `language`, `thumbnail_url`, `format`, `bitrate_kbps`, `channels`, `sample_rate`, `file_size_bytes`, and `original_filename`)
* Expanded `resources.status` check constraint to `'draft' | 'published' | 'unlisted' | 'archived'`.

### 1.3 `article_resources` (N:M Edited Article ⟷ Source Media Pairing)
* Replaces the 1:1 limitation of `resources.target_page_id` so one edited article can link to both an R2 MP3 audio file and a YouTube video (and one recording can link to multiple split edited articles):
  * `article_id UUID NOT NULL REFERENCES content_pages(id) ON DELETE CASCADE`
  * `resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE`
  * `relation_type TEXT NOT NULL DEFAULT 'source_audio' CHECK (relation_type IN ('source_audio', 'source_video', 'related'))`
  * `sort_order INTEGER NOT NULL DEFAULT 0`
  * `PRIMARY KEY (article_id, resource_id)`

### 1.4 `collections` & `collection_items` (Playlists & Article Series)
* Unified DRY schema powering both flat media playlists and sequential reading series:
  * **`collections`:** `id` (UUID PK), `short_id` (`nanoid(8)`), `slug`, `collection_type` (`'audio_playlist' | 'video_playlist' | 'article_series'`), `title_zh`, `title_en`, `description_zh`, `description_en`, `cover_asset_id`, `event_id` (optional FK to parent retreat), `external_source_key` (unique partial index: `audio_playlist:<slug>`, `youtube_playlist:<id>`, `wechat_album:<id>`), `is_featured`, `status` (`'draft' | 'published' | 'unlisted' | 'archived'`), `created_at`, `updated_at`.
  * **`collection_items`:** `id` (UUID PK), `collection_id` (FK), `resource_id` (FK, nullable), `article_id` (FK, nullable), `sort_order`, with `collection_items_target_check` enforcing exactly one of `resource_id` or `article_id` is non-null, plus unique partial indexes preventing duplicate entries per collection.
* Expanded `taggables.taggable_type` check constraint to include `'collection'`.

### 1.5 Initial Six Pillar Tags (`scripts/ingest/seed-pillar-tags.mjs`)
1. `guided-meditation` — Guided Meditation / 禪修引導
2. `dhamma-discourse` — Dhamma Discourse / 佛法開示
3. `dhamma-qa` — Dhamma Q&A / 佛法答疑
4. `active-practice` — Active Practice / 動中修行
5. `dialogue-interview` — Dialogue & Interview / 對談與訪談
6. `ebooks` — Ebooks / 出版書籍

---

## 2. Pre-Launch Bulk Ingestion Pipeline (`scripts/ingest/`)

All scripts run locally on macOS against Cloudflare Public R2 (`S3_PUBLIC_BUCKET_NAME`, never falling back to the private submissions bucket) and Supabase Service Role via `scripts/ingest/_shared.mjs`. Each pipeline separates `--prepare` (scan/fetch + local cache + human-reviewable JSON manifest), offline `--reparse` (zero network calls), and idempotent `--commit`. Full operational commands are documented in `scripts/ingest/README.md`, with `scripts/ingest/manifests/` and `scripts/ingest/staging/` excluded via `.gitignore`.

### 2.1 Shared Conversion Guard (`scripts/ingest/_s2hk.mjs` & `s2hk-glossary.json`) & CJK Markdown Rendering
* Converts Simplified Chinese titles and WeChat article bodies to Hong Kong Traditional Chinese via `opencc-js` (`cn` → `hk`).
* Applies a **single-pass longest-match RegExp** over `scripts/ingest/s2hk-glossary.json` right after `opencc-js` to catch Buddhist and practice terminology overrides (allowing catch-all rules like `"松": "鬆"` while safely protecting compounds such as `"松鼠"`, `"松林"`, `"松樹"`, and `"松友"`).
* Converts full-width curly quotes (`“ ”`, `‘ ’`) to HK corner brackets (`「 」`, `『 』`) while preserving English apostrophes (e.g., `Ajahn’s` → `Ajahn's`).
* Added **`remark-cjk-friendly`** (`remark-cjk-friendly/parseOnly`) to `components/shared/MarkdownRenderer.tsx` alongside `remarkGfm` to fix CommonMark CJK punctuation flanking so inline `**bold**` renders reliably next to Chinese punctuation/characters without injecting artificial spaces.

### 2.2 Source-Specific Pipelines & Cross-Reference Matcher
1. **PDF Ebooks (`scripts/ingest/import-ebooks.mjs`):**
   * Uploads local PDFs and extracted Page-1 JPEG covers to Public R2 (`books/<slug>.pdf`), upserts `assets` + `resources` (`source_type = 'asset'`), attaches the `ebooks` pillar tag, and reserves `media_meta.readmoo_url` for unified book cards.
2. **Local Audio Folders (`scripts/ingest/import-audio.mjs`):**
   * Source-agnostic local folder importer (admin downloads approved public folders locally; internal folders are strictly excluded).
   * Walks local `.mp3`/`.m4a`/`.wav`/`.flac`/`.aac`/`.ogg` files, parses `+`-delimited filenames (`YYYY年MM月DD日+阿赞耀+禅修课-开示.mp3`) into `recorded_at`, `author_speaker_zh`/`_en`, and `title_zh`, probes via `ffprobe`, transcodes to cached **96kbps mono 44.1kHz MP3** via `ffmpeg`, uploads to Public R2 (`audio/<slug>/<date>-<hash>.mp3`), and upserts `assets`, `resources` (`source_type = 'asset'`), and flat `audio_playlist` collections.
3. **YouTube Playlists (`scripts/ingest/import-youtube.mjs`):**
   * Zero video files stored on R2 (embedded playback only).
   * Fetches and caches playlist metadata via `yt-dlp --dump-single-json` (`staging/youtube/<playlist_id>/_playlist.json`), strips leading subtitle tags (`【字幕】`, `[字幕]`, `【中文字幕】`, `中字-`), extracts `recorded_at`, defaults `description_zh` to `null`, mirrors thumbnails to Public R2 (`resources/youtube/thumbs/<videoId>.jpg`), and upserts `resources` (`source_type = 'youtube'`) + ordered `video_playlist` collections via `external_source_key = 'youtube:<video_id>'`.
4. **WeChat Official Account (`scripts/ingest/import-wechat.mjs`):**
   * Fetches `appmsgalbum` chronologically (`is_reverse=1`), caches `_album.json` and raw article HTML locally with rate-limit (`环境异常`) pause/resume, optional `WECHAT_COOKIE` support, and instant offline `--reparse`.
   * **Strict Pure Markdown:** Strips all decorative `<img>`/`<picture>`/`<figure>` tags, empty banner `<a>` links, embedded audio widgets (`<mpvoice>` titles captured into manifest `embedded_audio_hints`), leading `林中道跡` promo links, and recurring Ajahn Yiu bio footers (`香港南傳禪修學會現任指導師`, etc.). Promotes section subtitles to `#` (stripping dashes), preserves inline `**bold**`, and flags split-subtitle edge cases for quick manual review before commit (optional `--with-covers` if covers are ever needed).
   * Imports into `content_pages` (`type = 'teaching'`) and groups each album into an `article_series` collection.
5. **Cross-Reference Matcher (`scripts/ingest/match-article-resources.mjs`):**
   * Standalone idempotent matcher querying live Supabase `content_pages` (`type = 'teaching'`), audio/video `resources`, existing `article_resources`, and local WeChat `embedded_audio_hints`.
   * Normalizes `TIMESTAMPTZ` `recorded_at` values to `YYYY-MM-DD`, validates language compatibility (separating same-day Cantonese vs. Mandarin talks) and session context (preventing `法工` talks from cross-matching `禪修課`), supports N:M pairing (split `（一）`/`（二）` articles + dual MP3/YouTube sources), scores candidates (`high` / `medium` / `conflict`), and outputs `article-resources.manifest.json` for mandatory human sign-off before upserting `article_resources`.

---

## 3. Trial Seeding Verification & Incremental Workflow
* All 4 source importers and `match-article-resources.mjs` were verified end-to-end against initial discourse batches (PDF ebooks, 157 WeChat teachings, 9 YouTube videos, 19 transcoded MP3 tracks, and cross-referenced `article_resources` links).
* Because every script is idempotent on `external_source_key` and R2 `s3_key`, additional WeChat albums, YouTube playlists, local audio folders, and follow-up `match-article-resources.mjs` passes can be executed incrementally at any time without duplicating existing records.