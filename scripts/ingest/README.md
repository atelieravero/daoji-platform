# Content Ingestion Runbook

Operational guide for batch-importing and cross-referencing Dhamma Library content on the Daoji platform (**Supabase PostgreSQL** + **Cloudflare R2** public CDN).

All four importers and the cross-reference matcher follow the same safe, repeatable workflow:

1. **`--prepare`** — Fetch/scan source material, normalize text (`s2hk` + glossary + HK corner brackets), cache raw source data locally, and generate a human-reviewable JSON manifest.
2. **Review / `--reparse`** — Inspect the manifest (and staged `.md` files for WeChat). Adjust titles, tags, `include` flags, or `s2hk-glossary.json`, then run `--reparse` offline (zero network calls) as needed.
3. **`--commit`** — Upload/mirror binary assets to Public R2 and upsert rows into Supabase (`assets`, `content_pages`, `resources`, `collections`, `collection_items`, `taggables`, `article_resources`).

Every script is **idempotent**: Supabase records key off `external_source_key` (or `(article_id, resource_id)` for cross-references), and R2 uploads check `HeadObject` on `s3_key` before uploading (skipping existing files unless `--force-upload` is passed). You can safely re-run or add new batches at any time.

---

## Prerequisites

### 1. System & Node Dependencies

| Dependency | Used By | Install / Verify |
| :--- | :--- | :--- |
| Node.js (v20.6+, `--env-file` support) | All scripts | `node -v` |
| `opencc-js`, `cheerio`, `turndown` | WeChat, YouTube, Audio (`_s2hk.mjs`) | `npm install -D opencc-js cheerio turndown` |
| `yt-dlp` | YouTube playlists | `brew install yt-dlp` |
| `ffmpeg` & `ffprobe` | Local audio transcoding & probing | `brew install ffmpeg` |

### 2. Environment Variables (`.env.local`)

Ensure `.env.local` defines the Supabase admin credentials and **public** R2 bucket settings:

```env
NEXT_PUBLIC_SUPABASE_URL=...
SUPABASE_SERVICE_ROLE_KEY=...

S3_ENDPOINT=...
S3_REGION=auto
S3_ACCESS_KEY=...
S3_SECRET_KEY=...
S3_PUBLIC_BUCKET_NAME=daoji-public-assets
NEXT_PUBLIC_CDN_URL=https://cdn.ajahnyiu.org
# Fallback if NEXT_PUBLIC_CDN_URL is unset:
# S3_PUBLIC_DOMAIN=cdn.ajahnyiu.org
```

> Public ingestion scripts strictly require `S3_PUBLIC_BUCKET_NAME` and will never fall back to the private submissions bucket.

### 3. One-Time Taxonomy Setup

Before your first import on a fresh database, seed the six core pillar tags (idempotent):

```bash
node --env-file=.env.local scripts/ingest/seed-pillar-tags.mjs
```

**Available Pillar Tag Slugs (`--tag`):**

| Slug | Use For |
| :--- | :--- |
| `dhamma-discourse` | Dhamma talks, retreat teachings, regular meditation class discourses |
| `guided-meditation` | Guided meditation sessions & somatic/sitting instructions |
| `dhamma-qa` | Q&A sessions and compilations |
| `active-practice` | Practice guides, daily life integration, retreat handbooks |
| `dialogue-interview` | Dialogues, interviews, panel talks |
| `ebooks` | Downloadable PDF books |

---

## Directory Layout & Git Hygiene

```text
scripts/ingest/
├── _shared.mjs                   # Supabase admin client, Public R2 uploads, idempotent upserts
├── _s2hk.mjs                     # OpenCC (cn -> hk), single-pass glossary, “”/‘’ -> 「」/『』
├── s2hk-glossary.json            # Buddhist & practice terminology overrides
├── seed-pillar-tags.mjs          # Seeds the 6 core pillar tags
├── import-ebooks.mjs             # 1. Local PDF ebooks -> R2 + resources
├── import-wechat.mjs             # 2. WeChat albums -> pure Markdown + content_pages + article_series
├── import-youtube.mjs            # 3. YouTube playlists -> resources (youtube) + video_playlist
├── import-audio.mjs              # 4. Local MP3/audio folders -> 96kbps mono R2 + audio_playlist
├── match-article-resources.mjs   # 5. Cross-reference matcher -> article_resources
├── README.md                     # This runbook
├── manifests/                    # Editable JSON manifests (keep local; gitignored)
└── staging/                      # Cached HTML, staged .md, yt-dlp JSON, transcoded MP3s (gitignored)
```

Keep both local working directories in `.gitignore` so cached HTML, audio files, and machine-specific paths stay out of Git while remaining on your Mac for instant `--reparse`, cross-reference hints, and incremental updates:

```gitignore
scripts/ingest/manifests/
scripts/ingest/staging/
```

---

## Shared Traditional Chinese Normalization (`_s2hk.mjs`)

WeChat, YouTube, and Audio importers automatically pass titles and text through `createS2HKConverter()`:

1. **OpenCC (`cn` -> `hk`)** converts Simplified Chinese to Hong Kong Traditional Chinese.
2. **Single-pass longest-match glossary (`s2hk-glossary.json`)** fixes Buddhist and practice terms (e.g., `道跡`, `繫念`, `捨心`, `乾觀`). Because matching is single-pass longest-first, catch-all rules like `"松": "鬆"` coexist safely with protected compounds like `"松鼠": "松鼠"` and `"松林": "松林"`.
3. **Corner brackets** convert full-width curly quotes (`“ ”`, `‘ ’`) to `「 」` and `『 』` while preserving English apostrophes (e.g., `Ajahn’s` -> `Ajahn's`).

Whenever you add a new entry to `scripts/ingest/s2hk-glossary.json`, run `--reparse` on the affected source and re-run `--commit` to update Supabase in place.

---

## 1. PDF Ebooks (`import-ebooks.mjs`)

Uploads local PDFs and extracted Page-1 JPEG covers to R2 (`books/<slug>.pdf`) and upserts `assets`, `resources` (`source_type = 'asset'`), and the `ebooks` pillar tag.

### Prepare Manifest
```bash
node --env-file=.env.local scripts/ingest/import-ebooks.mjs --prepare \
  --dir "/path/to/ebooks-folder"
```

Review `scripts/ingest/manifests/ebooks.manifest.json` to tidy `title_zh`, `author_speaker_zh`, `slug` (lowercase ASCII), optional `readmoo_url`, and `include` flags.

### Commit to R2 & Supabase
```bash
node --env-file=.env.local scripts/ingest/import-ebooks.mjs --commit
```

* Re-running `--commit` after editing metadata in the manifest updates Supabase without re-uploading existing PDFs or covers to R2.

---

## 2. WeChat Articles & Albums (`import-wechat.mjs`)

Fetches a WeChat `appmsgalbum` chronologically (`is_reverse=1`), caches raw HTML locally, converts articles to strict pure Markdown (`content_pages` with `type = 'teaching'`), and groups them into an `article_series` collection.

### Cleaning Rules Applied Automatically
* Strips all decorative `<img>`, `<picture>`, `<figure>`, and empty banner `<a>` links.
* Removes embedded WeChat audio widgets (`<mpvoice>`, etc.) while saving audio titles to `embedded_audio_hints` in the manifest for cross-referencing.
* Promotes subtitles to `#` (stripping leading/trailing `-`/`—` dashes) and preserves inline `**bold**` emphasis.
* Removes the leading `林中道跡` promo link and truncates the recurring footer starting from `香港南傳禪修學會現任指導師` (or Ajahn Yiu bio variants).

### Prepare (Fetch & Cache)
```bash
node --env-file=.env.local scripts/ingest/import-wechat.mjs --prepare \
  --album "https://mp.weixin.qq.com/mp/appmsgalbum?__biz=...&action=getalbum&album_id=..." \
  --tag dhamma-discourse
```

* Test a new album with `--limit 3` before pulling the entire list.
* **Rate-limit resume (`环境异常`):** If WeChat pauses mid-album, completed articles are already saved to `staging/wechat/<album_id>/html/` and the manifest. Wait a few minutes (or complete the verification slider on one article in Chrome), then re-run the exact same `--prepare` command to resume from the next uncached article.
* **Borrowing a browser session (if needed):**
  ```bash
  WECHAT_COOKIE="paste_cookie_header_here" node --env-file=.env.local scripts/ingest/import-wechat.mjs --prepare --album "..." --tag dhamma-discourse
  ```

### Offline Reparse (Zero Network Calls)
After editing `s2hk-glossary.json` or parser rules:
```bash
node --env-file=.env.local scripts/ingest/import-wechat.mjs --reparse \
  --album "https://mp.weixin.qq.com/mp/appmsgalbum?__biz=...&action=getalbum&album_id=..." \
  --tag dhamma-discourse
```

### Manual Spot-Check Before Commit
* Check the console summary for any articles flagged with `NO FOOTER MATCH` or split-subtitle hints (`^# .+\n\n# ` or `**\-`).
* Edit any flagged `.md` files directly in `scripts/ingest/staging/wechat/<album_id>/`.

### Commit to Supabase
```bash
node --env-file=.env.local scripts/ingest/import-wechat.mjs --commit \
  --manifest "scripts/ingest/manifests/wechat-<album_id>.manifest.json"
```

### Useful Flags
| Flag | Behavior |
| :--- | :--- |
| `--limit N` | Process only the first `N` articles |
| `--delay MS` | Base delay between network fetches (default `3000` ms + random jitter + 15s cooldown every 20 fetches) |
| `--refresh-album` | Re-fetch the album index from WeChat to pick up newly published articles |
| `--refetch` | Re-download HTML even if cached locally |
| `--with-covers` | Mirror WeChat article cover images to R2 (stripped by default) |

---

## 3. YouTube Playlists (`import-youtube.mjs`)

Uses `yt-dlp` to fetch and cache playlist metadata (`staging/youtube/<playlist_id>/_playlist.json`), mirrors video thumbnails to Public R2 (`resources/youtube/thumbs/<videoId>.jpg`), and upserts `resources` (`source_type = 'youtube'`) + a `video_playlist` collection.

### Cleaning Rules Applied Automatically
* Strips leading subtitle prefixes from titles (e.g., `【字幕】`, `[字幕]`, `【中文字幕】`, `中字-`).
* Extracts `recorded_at` from title date patterns (`YYYY-MM-DD`, `YYYY年M月D日`, `YYYYMMDD`), falling back to YouTube `upload_date`.
* Leaves `description_zh` as `null` by default (can be populated manually in the manifest if desired).
* Auto-detects language hints (`mandarin`, `cantonese`, `english`) and skips deleted/private entries.

### Prepare
```bash
node --env-file=.env.local scripts/ingest/import-youtube.mjs --prepare \
  --playlist "https://www.youtube.com/playlist?list=..." \
  --tag dhamma-discourse
```

### Offline Reparse
```bash
node --env-file=.env.local scripts/ingest/import-youtube.mjs --reparse \
  --playlist "https://www.youtube.com/playlist?list=..." \
  --tag dhamma-discourse
```

### Commit to R2 & Supabase
```bash
node --env-file=.env.local scripts/ingest/import-youtube.mjs --commit \
  --manifest "scripts/ingest/manifests/youtube-<playlist_id>.manifest.json"
```

### Useful Flags
| Flag | Behavior |
| :--- | :--- |
| `--refetch` | Re-run `yt-dlp` to pick up newly added videos in an ongoing playlist |
| `--speaker-zh` / `--speaker-en` | Override default speaker (`阿贊耀` / `Ajahn Yiu`) |
| `--lang` | Force language tag (`mandarin`, `cantonese`, `english`) |
| `--limit N` | Fetch only the first `N` videos |
| `--skip-covers` | Skip downloading/mirroring thumbnails to R2 |
| `--force-upload` | Overwrite existing thumbnails on R2 |

---

## 4. Local Audio Folders (`import-audio.mjs`)

Scans any local folder of audio files (`.mp3`, `.m4a`, `.wav`, `.flac`, `.aac`, `.ogg`), transcodes to uniform speech-optimized **96kbps mono 44.1kHz MP3**, uploads to R2 (`audio/<slug>/<date>-<hash>.mp3`), and upserts `assets`, `resources` (`source_type = 'asset'`), and an `audio_playlist` collection.

### Expected Filename Convention
Works best with `+`-delimited filenames such as:
```text
2026年01月10日+阿赞耀+禅修课-开示.mp3
```
Parsed automatically as:
* `recorded_at`: `2026-01-10`
* `author_speaker_zh` / `_en`: `阿贊耀` / `Ajahn Yiu`
* `title_zh`: `2026-01-10 禪修課 - 開示`

Non-matching filenames still import cleanly using date fallback + `s2hk` title conversion, and any field can be edited in the manifest before commit.

### Prepare
```bash
node --env-file=.env.local scripts/ingest/import-audio.mjs --prepare \
  --dir "/path/to/local-audio-folder" \
  --slug "2026-meditation-class-discourse" \
  --title "2026 阿贊耀禪修課開示" \
  --tag dhamma-discourse \
  --lang mandarin
```

### Offline Reparse
Re-parses filenames and `s2hk-glossary.json` using cached `ffprobe` metadata:
```bash
node --env-file=.env.local scripts/ingest/import-audio.mjs --reparse \
  --dir "/path/to/local-audio-folder" \
  --slug "2026-meditation-class-discourse"
```

### Commit (Transcode, Upload to R2 & Upsert)
```bash
node --env-file=.env.local scripts/ingest/import-audio.mjs --commit \
  --manifest "scripts/ingest/manifests/audio-2026-meditation-class-discourse.manifest.json"
```

### Useful Flags
| Flag | Behavior |
| :--- | :--- |
| `--bitrate N` | Override MP3 target bitrate in kbps (default `96`) |
| `--no-transcode` | Upload original MP3 files as-is (useful if already low-bitrate mono) |
| `--speaker-zh` / `--speaker-en` | Default speaker fallback (`阿贊耀` / `Ajahn Yiu`) |
| `--limit N` | Prepare only the first `N` files |
| `--force-upload` | Force re-transcode and overwrite existing MP3s on R2 |

---

## 5. Cross-Reference Matching (`match-article-resources.mjs`)

Links teaching articles (`content_pages` with `type = 'teaching'`) to their corresponding source audio MP3s (`source_audio`) and YouTube videos (`source_video`) in `article_resources`.

### How Matching Works
* Queries live `content_pages`, audio/YouTube `resources` (automatically excluding PDF ebooks), and existing `article_resources` rows from Supabase.
* Enriches teachings with `embedded_audio_hints` from local `scripts/ingest/manifests/wechat-*.manifest.json` files to disambiguate same-day talks by language (`mandarin` vs. `cantonese`) and session type (`禪修課` vs. `法工會`).
* Supports **N-to-M pairing** (e.g., multi-part articles `（一）`/`（二）` sharing one recording, and one article linked to both an MP3 and a YouTube video).
* Skips pairs already stored in `article_resources` and classifies every new candidate:
  * **`high`** (`include: true`): Exact recording date match with compatible language and session context.
  * **`medium`** (`include: true`): Date match needing a quick human glance (e.g., missing embedded audio hint, title-vs-hint date discrepancy, or multiple resources on the same date).
  * **`conflict`** (`include: false`): Date matched, but language or session type conflicted (excluded by default).

### Prepare Candidate Matches
```bash
node --env-file=.env.local scripts/ingest/match-article-resources.mjs --prepare
```

Inspect `scripts/ingest/manifests/article-resources.manifest.json`:
* Review every `medium` and `conflict` entry printed in the console summary.
* Toggle `include: true/false`, adjust `relation_type` (`source_audio` | `source_video` | `related`), or tweak `sort_order` (`0` = primary audio, `1` = video).
* Check `unmatched_resources` at the bottom of the manifest to see which audio/video tracks do not yet have a published teaching article.

### Commit Approved Links
```bash
node --env-file=.env.local scripts/ingest/match-article-resources.mjs --commit
```

### Useful Flags
| Flag | Behavior |
| :--- | :--- |
| `--manifest "<path>"` | Use a custom manifest path (defaults to `scripts/ingest/manifests/article-resources.manifest.json`) |
| `--manifests-dir "<dir>"` | Directory scanned for `wechat-*.manifest.json` audio hints |
| `--include-existing` | Include already-linked pairs in the prepared manifest (useful for auditing) |
| `--only-high` | On `--commit`, commit only `high`-confidence matches and skip `medium` items |

---

## Incremental Updates & Verification

* **Adding new items to an existing album/playlist later:**
  * **WeChat:** Re-run `--prepare --refresh-album`, inspect new items, then `--commit`.
  * **YouTube:** Re-run `--prepare --refetch`, inspect new items, then `--commit`.
  * **Local Audio:** Drop new files into the same folder, re-run `--prepare` with the same `--slug`, then `--commit`.
  * **Cross-References:** After any new batch of articles, audio, or video lands, re-run `match-article-resources.mjs --prepare` to surface only the newly matchable links, review, and `--commit`.
* **Previewing seeded items:**
  * **WeChat teachings:** Live immediately at `/zh/teaching/<short_id>` and `/admin/content`.
  * **R2 files (PDFs, MP3s, thumbnails):** Directly accessible at `https://cdn.ajahnyiu.org/...` and visible in `/admin/assets`.
  * **Structured metadata (`resources`, `collections`, `collection_items`, `article_resources`, `taggables`):** Verifiable in Supabase Table Editor (and in `/admin/resources` + `/[locale]/resources` once Ticket 18 is live).