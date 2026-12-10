---
trigger: glob
globs: "app/**/*.tsx, components/**/*.tsx, app/globals.css, messages/*.json"
description: "Apply when building or styling public pages, admin dashboard views, Markdown rendering, standalone shells, or bilingual zh/en copy."
---

# UI Palette, Standalone Shell & Bilingual Rules

1. **Strict Palette Partitioning (`app/globals.css`):**
   * **Public Portal (`/[locale]`):** Use Daoji Terracotta (`--color-primary: #8E442A`), warm rice-paper surfaces (`#FCFAF7`, `#F5EFE6`), and Peacock Teal hyperlinks (`--color-link: #0D6E6E` with `#22A699` dotted underlines). Never use admin Indigo classes on public pages.
   * **Admin Dashboard (`/admin`):** Use the Indigo system palette (`indigo-600`, `indigo-50`) and shared primitives (`<AdminPageHeader/>`, `<AdminTableToolbar/>`, `<AdminTableCard/>`, `<AdminColumnHeaderFilter/>`, `useAdminTableFilters`).
   * **Test Mode (`?test=true`):** Use `--color-surface-test` (`#1E1B4B`).
2. **Zero-Flash Standalone Mode:**
   * Public forms, status pages, and `is_standalone = true` events/pages render `<StandaloneNotifier/>`, injecting synchronous CSS hiding `header, footer, nav, [data-global-audio-bar]`.
   * Keep `PublicShell.tsx` bottom audio-bar clearance (`pb-24`) gated on `currentTrack && !isStandalone`.
3. **Markdown Rendering (`<MarkdownRenderer/>`):**
   * Always pass contextual `baseHeadingLevel` (`2` for Event/News/Teaching/Page/Book Chapter bodies; `3` for Form subtitles/success screens; `4` for Form `info` blocks and status instructions; `5` for question hints).
   * Preserve `remark-cjk-friendly/parseOnly` so CJK bold flanking (`而已。**我們`) renders without artificial spaces.
4. **Language Policy & Canonical Terminology (`Public: zh > en`; `Admin: en > zh`):**
   * **Public Portal (`/[locale]`):** Traditional Chinese (`/zh`) is primary, English (`/en`) is secondary (`zh > en`); resolve localized fields via `resolveBilingualText` (`current > other > nil`).
   * **Admin Workspace (`/admin`):** English is primary (`en > zh`); in most cases admin UI is English-only (keep labels, headings, and page title `Daoji Admin` in English).
   * Keep `messages/zh.json` and `messages/en.json` keys in lockstep. Always use `Application Code` / `報名代碼` (never "Verification Code" / "驗證碼") for `[EVENT_CODE]-DDDD-DDDD` tokens.
5. **Uniform `1.91:1` Banners:** Standardize cover banners (`1200×630`) via `<CoverBannerPicker/>` and save derivatives with `is_system = true`.