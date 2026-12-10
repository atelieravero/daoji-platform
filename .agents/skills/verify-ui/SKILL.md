---
name: verify-ui
description: "Verify public Daoji Platform routes on localhost:3000 via the browser across /zh and /en locales and mobile (390px) and desktop (1440px) viewports, including ?standalone=true shell suppression, bottom audio-bar padding, palette discipline, and zero console or hydration errors."
---

# Public Route UI Verification Checklist

When verifying public-facing UI changes (layouts, pages, forms, status inquiry, Dhamma Library, or standalone views), run the Next.js dev/production server on `http://localhost:3000` and inspect live rendered pages via the `browser` subagent (never substitute `curl` or static HTML scraping):

1. **Target Matrix (Locales × Viewports):**
   * Visit every affected public route under both **`/zh`** (primary) and **`/en`** (secondary).
   * Inspect each route at:
     * **Mobile:** `390×844` (confirm zero horizontal scroll/overflow, readable tap targets, clean banner cropping at `1.91:1`).
     * **Desktop:** `1440×900` (confirm layout alignment, heading hierarchy, and typography rhythm).

2. **Standalone Shell & Audio Bar Audit (`?standalone=true` and `is_standalone = true`):**
   * Load the route with `?standalone=true` (and for DB-enforced standalone events/pages, verify both with and without the query param).
   * Confirm `<header>`, `<footer>`, `<nav>`, and `[data-global-audio-bar]` are completely hidden (`display: none` / not visible) with zero layout flash.
   * Confirm `PublicShell` does **not** leave stray bottom clearance padding (`pb-24` / `96px`) when standalone or when no audio track is active.
   * Click the `<StandaloneLanguageSwitcher/>` (`/zh` ↔ `/en`) and verify `?standalone=true` is preserved across the locale transition.

3. **Console, Hydration & Network Health:**
   * Inspect browser console logs and confirm **zero** runtime errors and **zero** React hydration mismatch warnings.
   * Confirm no failed same-origin requests (`4xx`/`5xx`) and no broken images (`naturalWidth === 0`).

4. **Daoji Palette & Bilingual Copy Sanity:**
   * Confirm public surfaces use Daoji Terracotta (`#8E442A`), warm rice-paper backgrounds (`#FCFAF7` / `#F5EFE6`), and Peacock Teal (`#0D6E6E`) links — with zero Admin Indigo (`indigo-*`) bleed-through (outside `?test=true` Navy banner `#1E1B4B`).
   * Confirm zero raw `next-intl` translation keys (e.g., `ApplyForm.foo`) appear on screen, and that applicant codes display as `報名代碼` / `Application Code`.

5. **Verification Summary:**
   * Report the tested URLs, viewport/locale pass matrix, standalone shell & padding check result, and console/network error count.
