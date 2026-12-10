# Sprint 27: Online Ebook Reader & Multi-Format EPUB Pipeline [PLANNED]

## Objective
Deliver a clean, `dhammatalks.org`-inspired multi-format book experience—providing a dedicated Book Landing Page with structured online HTML reading (`Read Online`), collapsible nested Table of Contents, and multi-format downloads (`EPUB`, `PDF`, `Readmoo`) driven from a single structured Markdown source of truth—while gracefully falling back to PDF-only display whenever online HTML chapters are not yet prepared.

---

## 1. Schema Architecture (`book_chapters` & `resources.media_meta.formats`)

### 1.1 Dedicated `book_chapters` Table (Isolated from `content_pages`)
Keep book front-matter and chapters (Titlepage, Copyright, Preface, Chapters, Glossary) out of `content_pages` so they never clutter `/admin/content` or the Dhamma Library's Articles tab:

```sql
CREATE TABLE IF NOT EXISTS book_chapters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resource_id UUID NOT NULL REFERENCES resources(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  part_label_zh TEXT,
  part_label_en TEXT,
  title_zh TEXT NOT NULL,
  title_en TEXT,
  body_zh TEXT NOT NULL,
  body_en TEXT,
  toc_headings JSONB NOT NULL DEFAULT '[]'::jsonb, -- [{ id, level, text_zh, text_en }]
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (resource_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_book_chapters_resource_order
  ON book_chapters (resource_id, sort_order);
```

### 1.2 Standardized `resources.media_meta` Book Metadata
Extends the existing ebook `resources` row (`source_type = 'asset'`) with multi-format links while preserving `target_asset_id` as the fallback PDF asset:

```json
{
  "subtitle_zh": "...",
  "subtitle_en": null,
  "readmoo_url": "[https://readmoo.com/](https://readmoo.com/)...",
  "formats": {
    "pdf":  { "asset_id": "...", "url": "[https://cdn.ajahnyiu.org/books/slug.pdf](https://cdn.ajahnyiu.org/books/slug.pdf)",  "size_bytes": 2840000 },
    "epub": { "asset_id": "...", "url": "[https://cdn.ajahnyiu.org/books/slug.epub](https://cdn.ajahnyiu.org/books/slug.epub)", "size_bytes": 1200000 }
  }
}
```

### 1.3 Routing Guard
* Add `'books'` to `RESERVED_SLUGS` in `lib/slug.ts` so top-level static pages (`/[locale]/[id_or_slug]`) never collide with book routes.

---

## 2. Public Ebook Views & Graceful PDF-Only Fallback

### 2.1 Book Landing Page (`/[locale]/books/[id_or_slug]`)
* **Header Block:** Book cover (`cover_asset_id`), title/subtitle, author/speaker, publication date (`recorded_at`), and bilingual synopsis (`description_zh`/`en`).
* **Primary Actions Bar:**
  * When `book_chapters` exist: prominent Terracotta **`線上閱讀 / Read Online`** button linking to the first chapter (`/[locale]/books/[id_or_slug]/[first_chapter_slug]`).
  * Format download/open pills with formatted file sizes: **`EPUB`** (direct R2 download), **`PDF`** (opens R2 CDN URL in a new tab), and **`Readmoo`** (external link, when `media_meta.readmoo_url` is set).
* **Nested Table of Contents:** Rendered cleanly from `book_chapters` (`part_label`, `title`, and pre-extracted `toc_headings` anchor links) without fetching full chapter Markdown bodies.
* **PDF-Only Fallback:** When a book has zero `book_chapters` rows, the `Read Online` button and TOC section are omitted cleanly; Library Ebook cards link directly to the PDF (new tab) or show the Book Landing Page with synopsis + PDF/Readmoo downloads.

### 2.2 Chapter Reader (`/[locale]/books/[id_or_slug]/[chapter_slug]`)
* **Reading Canvas:** Centered `max-w-[68ch]` warm rice-paper layout using `<MarkdownRenderer baseHeadingLevel={2} />` (automatically inheriting `remarkGfm` footnotes `[^1]`, `remark-cjk-friendly` CJK bolding, Daoji `#8E442A` heading bars, and `16px` / `1.8` line-height reading rhythm).
* **Navigation:** Sticky collapsible TOC sidebar on desktop / slide-over TOC drawer on mobile highlighting the active chapter and subsections, plus **`Previous Chapter / Book Home / Next Chapter`** footer bar.
* **Zero-Login Reading Position (Optional):** Store last-visited chapter per book in `localStorage` to show a subtle **"Continue Reading / 繼續閱讀"** link on the Book Landing Page.

---

## 3. Markdown-First Authoring & EPUB 3 CLI Pipeline (`scripts/ingest/import-book-chapters.mjs`)

Structured Markdown serves as the single source of truth for both online HTML rendering and standards-compliant EPUB 3 generation—eliminating duplicate HTML/XML maintenance.

* **One-Command `.doc`/`.docx` Bootstrap:**
  ```bash
  pandoc source-book.docx -t gfm --wrap=none -o draft.md
  ```
* **Local Book Folder Structure:**
  ```text
  books-src/<book-slug>/
  ├── book.json        # resource_slug / external_source_key, cover, subtitle, readmoo_url, metadata
  ├── 00-preface.md
  ├── 01-chapter-one.md
  └── ...
  ```
* **Idempotent CLI Workflow (`--prepare` / `--reparse` / `--commit`):**
  1. Applies `_s2hk.mjs` (OpenCC `cn` → `hk`, single-pass `s2hk-glossary.json`, HK corner brackets `「」`/`『』`).
  2. Extracts deterministic heading IDs (`toc_headings` JSONB) for every `##`/`###` subsection.
  3. Compiles all ordered chapter `.md` files + cover image + metadata into an **EPUB 3** file via `pandoc` (`--toc --toc-depth=2 --epub-cover-image=...`), caching locally in `scripts/ingest/staging/books/<slug>/`.
  4. Uploads the generated `.epub` to Public R2 (`books/<slug>.epub`), upserts `assets`, updates `resources.media_meta.formats.epub`, and upserts all `book_chapters` rows idempotently (`onConflict: 'resource_id,slug'`), removing stale chapters if a slug was deleted.
* **Runbook Update:** Document the workflow in `scripts/ingest/README.md` alongside `import-ebooks.mjs`.