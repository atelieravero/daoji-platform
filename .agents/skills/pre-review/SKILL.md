---
name: pre-review
description: "Audit git diff main...HEAD (or current working diff) against Daoji Platform invariants before requesting human code review: component size, React hook order, Suspense boundaries, RBAC module isolation, CDC client discipline, Zero-PII submissions, public palette partitioning, and zh/en i18n key parity."
---

# Pre-Review Diff Audit

Before handing a branch or change set to a human for review, inspect `git diff main...HEAD` (or `git diff` + untracked files when working on `main`) and verify every check below. Cite exact `file:line` findings for any violation and fix before reporting ready.

1. **Component Size Limit (~350 lines):**
   * Check every added or modified `.tsx` client component (`'use client'`).
   * Flag any file exceeding ~350 lines and propose or perform extraction of pure helpers, table utilities, or sub-inspectors.

2. **React Hook Order:**
   * Inspect modified React components and custom hooks for any `use*` hook invoked after a conditional `return`, `if (...) return`, or early guard clause.

3. **`useSearchParams()` `<Suspense>` Guard:**
   * Search added/modified files for `useSearchParams(`.
   * Confirm every component calling `useSearchParams()` is rendered inside a `<Suspense>` boundary so Next.js static generation / `pnpm build` succeeds.

4. **Strict Lodge Module Isolation & `assertFormPermission()`:**
   * Verify every form or submission Server Action guards mutations and privileged reads with `assertFormPermission(formId, generalPerm, lodgePerm)` (`lib/auth-guards.ts`).
   * Verify no query or picker in `/admin/forms`, `/admin/forms/builder`, `/admin/forms/[form_id]/submissions`, or `components/admin/events/FormPickerModal.tsx` exposes `module_scope = 'lodge'` forms, and that `module_scope = 'lodge'` cannot be set to `is_followup = true`.

5. **CDC Actor Attribution (`createClient()` vs. `getSupabaseAdmin()`):**
   * Inspect all uses of `getSupabaseAdmin()` in modified admin `actions.ts` files.
   * Flag any staff `INSERT`/`UPDATE`/`DELETE` on CDC-audited tables (`forms`, `events`, `venues`, `organizers`, `assets`, `team_members`, `tags`, `content_pages`, `resources`, `collections`) using `getSupabaseAdmin()` instead of user-scoped `createClient()`, which would attribute `audit_logs` to `System / Anonymous` instead of `auth.uid()`.

6. **Zero-PII Submissions Discipline:**
   * Confirm no SQL migration attaches `log_cdc_mutation()` to `submissions`.
   * Confirm `inquireApplicantStatus` and any public status inquiry code never selects, logs, or returns `submissions.response`.
   * Confirm staff `submissions.status_data` / `is_archived` mutations log minimal key-level diffs via `logSubmissionStatusAudit()` (`lib/audit.ts`) with zero `submissions.response` fields.

7. **Public vs. Admin Palette Partitioning:**
   * Scan modified files under `app/[locale]/` and `components/public/` for Admin Indigo utility classes (`indigo-` such as `bg-indigo-*`, `text-indigo-*`, `border-indigo-*`, `ring-indigo-*`).
   * Public routes must use Daoji Terracotta (`--color-primary` / `#8E442A`), warm rice-paper surfaces, and Peacock Teal (`#0D6E6E`) links (exception: Test Mode `#1E1B4B`).

8. **Bilingual Key Parity (`messages/zh.json` vs. `messages/en.json`):**
   * Whenever either `messages/zh.json` or `messages/en.json` is touched, recursively diff their key trees and confirm zero missing or extra keys on either side.
   * Verify canonical applicant code copy uses `Application Code` / `報名代碼` (never "Verification Code" / "驗證碼").

9. **Audit Report Format:**
   * Output a concise checklist table (`PASS` / `FAIL` / `N/A`) for all 8 checks, followed by `file:line` references for any failures and confirmation that `pnpm check` passed.
