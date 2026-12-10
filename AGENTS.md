# Daoji Platform — Agent Standing Instructions

Daoji Platform is a Next.js 16 (App Router), React, TypeScript, Tailwind CSS v4, Supabase, and Cloudflare R2 bilingual portal (`/[locale]`: `zh > en`, Traditional Chinese primary) and admin workspace (`/admin`: `en > zh`, primarily English-only) for Maggapaṭipadā Meditation Centre (道跡禪院). Read `CONTEXT.md` and `map.md` for full domain context; obey every invariant below.

## Tooling & Package Manager
* Use `pnpm` exclusively (never run `npm install` or generate `package-lock.json`).
* Verify code changes with `pnpm check` (`pnpm exec tsc --noEmit && pnpm test`) — plus `pnpm build` when touching layouts, `useSearchParams()`, or route exports — before reporting done.

## Rules & Procedural Skills
* Domain rules live in `.agents/rules/` (`database-and-rbac.md`, `forms-and-lodge.md`, `ui-and-bilingual.md`).
* Reusable workflows live in `.agents/skills/`: `db-migration` (schema-first SQL), `pre-review` (diff audit), `verify-ui` (public route browser checks), and `close-ticket` (sprint close-out & doc sync).

## Non-Negotiable Architecture & Security Invariants
1. **Strict Module Isolation (`module_scope = 'lodge'`):** The designated Lodge intake form is isolated from `/admin/forms`, `/admin/forms/builder`, `/admin/forms/[form_id]/submissions`, and `FormPickerModal.tsx`. Guard all form/submission Server Actions with `assertFormPermission(formId, generalPerm, lodgePerm)` (`lib/auth-guards.ts`) so `lodge:*` and `forms:*`/`submissions:*` namespaces never cross. Never allow converting the Lodge form to `is_followup = true`.
2. **Zero-PII Submissions & Audit Discipline:** Never attach `log_cdc_mutation()` to `submissions`. Staff mutations to `submissions.status_data` or `submissions.is_archived` must log minimal key-level diffs via `logSubmissionStatusAudit()` (`lib/audit.ts`) without recording `submissions.response`. Public status inquiry (`inquireApplicantStatus`) must never select or return `submissions.response`.
3. **Single Identity Anchor Per Token:** `applicant_name` and `applicant_phone_suffix` are written only on first-time submissions. Returning-guest rows reusing an inline `applicant_token` must store `NULL` in both anchor columns. Saving a form schema must never retroactively backfill historical submissions.
4. **Event-Timezone Date Truth:** Never compute "today" from server UTC or browser local time. Always use `getTodayIsoInTimeZone(event.timezone || 'Asia/Hong_Kong')` and UTC-midnight calendar math (`lib/form-engine-utils.ts`).
5. **Crawler-Safe Public Resolution:** Server-side public resolvers (`lib/events.ts`, `lib/content-pages.ts`, `getPublicForm`) must use `getSupabaseAdmin()` with explicit `.in('status', ['published', 'unlisted'])` filters so anonymous visitors and social preview crawlers see identical data without RLS/cookie drift.
6. **Silent Denial UI:** Omit or disable unauthorized buttons, tabs, and controls in the DOM (`lib/permissions.ts`) rather than rendering error screens.

## Code Hygiene & Verification Workflow
* **Inspect Before Editing:** When diagnosing a bug or unfamiliar flow, read the relevant files and explain the root cause before modifying code.
* **Component Size & DRY:** Keep React client components under ~350 lines. Propose extracting shared helpers, table utilities, or sub-inspectors before adding major UI sections to an existing file.
* **Next.js & React Safety:** Never call hooks after conditional returns; always wrap components using `useSearchParams()` in a `<Suspense>` boundary.
* **Commit Handoff:** Always end completed file-change tasks with a proposed Conventional Commit message (subject + concise bullet description), and never commit, merge, or push without explicit user confirmation.