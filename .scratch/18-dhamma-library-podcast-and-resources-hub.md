# Sprint 18: Dhamma Library, Podcast Player & Resources Hub [READY]

## Objective
Deliver the public Dhamma Library at `/[locale]/resources` (audio podcast, embedded YouTube discourses, edited teaching articles, and published ebooks), a persistent zero-login **audio-only** podcast mini-player with full queue management, bi-directional Edited Article ⟷ Source Recording pairing with inline timestamp triggers (`article_resources.start_seconds` + `{{play|MM:SS}}`), and ongoing Admin operational tools (including playable previews for seeded media resources and fixing the Media Pool drag-and-drop navigation bug).

---

## 0. Minor Schema Upgrade (Migration + `00_init_schema.sql`)
* Add nullable start offset to `article_resources` so split discourses (e.g., Part 2 starting at `10:24`) open the source recording at the exact timestamp without editing article Markdown:
  ```sql
  ALTER TABLE article_resources
    ADD COLUMN IF NOT EXISTS start_seconds INTEGER CHECK (start_seconds IS NULL OR start_seconds >= 0);
  ```

---

## 1. Public Dhamma Library UX (`/[locale]/resources`)
* **Single Library Route:** All evergreen Dhamma content (`resources`, `collections`, and `content_pages` where `type = 'teaching'`) lives under `/[locale]/resources`.
* **Three-Dimensional Browsing:**
  * **Format Tabs:** `全部 All` | `錄音 Audio` | `錄影 Video` | `文章 Articles` | `書籍 Ebooks`
  * **Practice Category Pills (6 Pillar Tags):** `Guided Meditation / 禪修引導` | `Dhamma Discourse / 佛法開示` | `Dhamma Q&A / 佛法答疑` | `Active Practice / 動中修行` | `Dialogue & Interview / 對談與訪談` | `Ebooks / 出版書籍`
  * **Curated Collections Shelf (`collections`):**
    * `audio_playlist` → displayed as **錄音播放清單 / Audio Playlist** (flat chronological track list, with **"Play All"** and **"+ Add Playlist to Queue"** actions).
    * `video_playlist` → displayed as **錄影播放清單 / Video Playlist** (flat list with inline `youtube-nocookie.com` player).
    * `article_series` → displayed as **系列專題 / Article Series** (with a **"Previous / Next in Series"** navigator at the bottom of each linked teaching article).
* **Ebook Cards (`Ebooks`):** Single unified resource card (`source_type = 'asset'`) showing cover thumbnail, title/author, and format actions sourced from `media_meta.formats` (`pdf`, `epub`) with graceful fallback to `target_asset_id` for PDF-only books. Clicking **PDF** opens the R2 CDN URL directly in a **new browser tab** (`target="_blank" rel="noopener noreferrer"`) with no embedded PDF frame, alongside optional **EPUB** download and external **Readmoo** link buttons when configured. *(Online HTML reader & Book Landing Page `/[locale]/books/[id_or_slug]` are added in Sprint 27.)*

---

## 2. Persistent Zero-Login Audio Mini-Player (Audio-Only)
* **Strict Audio-Only Scope (R2 MP3s):** Videos are **not** mixed into the mini-player queue (preserving mobile lock-screen background playback via the `MediaSession` API, Mainland China reliability, and YouTube ToS compliance). Videos play inline on video cards, video playlist views, and article video triggers.
* **Global Mini-Player (`components/public/AudioPlayerProvider.tsx` & `GlobalAudioBar.tsx`):**
  * Mounted in `app/[locale]/layout.tsx`; continues playing uninterrupted across normal portal navigation (standalone pages open in a separate tab, requiring no special pause/interception logic on the listening tab).
  * **Playback Controls:** Play/Pause, `-15s / +30s`, playback speed (`1.0x`, `1.25x`, `1.5x`), scrub bar with elapsed/total duration, per-track resume memory (`playbackPositions` in `localStorage`), and expandable Queue Drawer.
  * **Full `localStorage` Queue Management (Zero Login):**
    * `Play Now` (play single audio track immediately, accepting optional `startSeconds`)
    * `+ Queue` (append single track to end of current queue; deduplicates if already queued)
    * `Play All` (load a curated `audio_playlist` and start track 1)
    * `+ Add Playlist to Queue` (append all tracks of a curated `audio_playlist` onto the end of a non-empty queue without interrupting current playback)
    * Inside Queue Drawer: jump to any track, remove individual item (`×`), reorder items (up/down or drag), and `Clear Queue`.
  * **Queue-Preserving Inline Timestamp Behavior (`playAt(track, startSeconds)`):**
    * *Same track is already active:* Seek in place to `startSeconds` and play; queue unchanged.
    * *Same track exists elsewhere in the queue:* Jump active index to that existing slot, seek to `startSeconds`, and play (no duplicate entries).
    * *Different track is playing in a multi-track queue:* Save the current track's resume position in `playbackPositions`, insert the clicked track immediately after the current slot, switch active playback to it at `startSeconds`, and keep the rest of the queue intact.
    * *Queue is empty:* Load the track as the active item and play from `startSeconds`.
    * Playback continues naturally past the starting timestamp without hard-stopping.
    * Clicking any inline YouTube playback trigger automatically pauses the Global Audio Mini-Player so audio and video never overlap.

---

## 3. Bi-Directional Edited Article ⟷ Source Recording Dock & Inline Timestamp Triggers
* **Top "Original Recording / 原錄音/原錄影" Dock (`/[locale]/teaching/[id_or_slug]`):**
  * Queries `article_resources` (including `start_seconds`) and displays a compact dock directly beneath the article header.
  * R2 MP3 audio renders an independent `Play` (starting at `start_seconds || 0`, showing the badge e.g. `10:24` when set) + `+ Queue` bar launching the global mini-player—ensuring Mainland China visitors always have reliable playback even when YouTube is blocked—alongside an expandable `youtube-nocookie.com` embed (`?start={start_seconds}`) if linked.
  * If the article belongs to an `article_series` collection, displays a compact series banner and **Previous / Next** links at the bottom.
* **In-Body Timestamped Media Triggers (`<MarkdownRenderer/>`):**
  * Supports pure-Markdown inline tokens inside `body_zh` / `body_en` (typically placed beneath `#` section subtitles for Q&A compilations or highlight sections):
    * `{{play|10:24}}` (or `{{play}}` / `{{play|0:00}}` for start of recording) — renders compact inline pill buttons (`▶ 錄音 10:24`, `▶ 影片 10:24`) for whichever `source_audio` and/or `source_video` is linked via `article_resources`.
    * `{{play:audio|10:24}}` / `{{play:video|10:24}}` — restricts to audio or video only.
    * `{{play:<resource_short_id>|10:24}}` — targets a specific `resources.short_id` when a compiled Q&A article draws from multiple recordings.
  * Inline audio triggers invoke `playAt(track, startSeconds)` directly (no `+ Queue` button on inline triggers—keep `+ Queue` strictly on the top dock).
  * Inline YouTube triggers expand a lightweight `youtube-nocookie.com/embed/{id}?start={sec}&autoplay=1` player directly beneath the trigger (auto-collapsing any other open inline video on the page and pausing the Global Audio Mini-Player).
  * `resolveBilingualExcerpt` (`lib/seo.ts`) strips `{{play...}}` tokens so raw placeholders never appear in SEO descriptions or list previews.
* **On Audio / Video Resource Cards & Detail Views:**
  * Displays a **"Read Edited Article / 閱讀文字整理稿"** link pointing to `/[locale]/teaching/[id_or_slug]` whenever linked via `article_resources`.

---

## 4. Ongoing Admin Operations (`/admin/resources`, `/admin/collections` & Uploader Fix)
* **Drag-and-Drop Navigation Bug Fix:** Harden the Media Pool uploader (`/admin/assets`) and new Batch Audio Dropzone with `e.preventDefault(); e.stopPropagation();` on dropzone `dragenter`/`dragover`/`drop` handlers plus a `window`-level `dragover`/`drop` guard while mounted so missed drops never navigate the browser tab away from the page.
* **Admin Resources & Collections Manager (`/admin/resources`, `/admin/collections`):** CRUD for audio, video, and ebooks (`media_meta.formats` & `media_meta.readmoo_url`) with inline playable audio players, YouTube embed previews, and direct PDF links (complementing raw R2 file thumbnails in `/admin/assets`), plus `article_resources` pairing controls (including `MM:SS` / `HH:MM:SS` `start_seconds` input) and flat-ordered `collections` management (`audio_playlist`, `video_playlist`, `article_series`).
* **Editor Timestamp Helper (`ContentPageEditor.tsx`):** Optional quick-insert control to insert `{{play|MM:SS}}` tokens for linked resources directly into teaching Markdown.
* **Batch Audio Dropzone:** Multi-file MP3 uploader that parses `+`-delimited (`YYYY年MM月DD日+阿赞耀+禅修课-开示.mp3`) and space-delimited filenames via shared `s2hk` + `s2hk-glossary.json` rules to pre-fill `recorded_at`, speaker, title, duration, pillar tag, and target `audio_playlist` in one step.
* **WeChat Article Importer (in `ContentPageEditor.tsx`):** Paste a WeChat article URL to fetch HTML, strip decorative images, empty banner links, embedded audio widgets, leading promo links, and recurring Ajahn Yiu bio footers into strict pure Markdown (`#` section subtitles + preserved `**bold**`), apply `opencc-js` (`cn` → `hk`) + single-pass `s2hk-glossary.json` + HK corner brackets (`「」`/`『』`), and pre-fill the editor.