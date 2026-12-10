---
name: close-ticket
description: "Run the end-of-ticket verification, archiving, documentation sync, and release handoff ritual when closing a ticket, wrapping up a sprint, or syncing docs (type-check, production build, migration & 00_init_schema.sql vs types.ts parity, ticket archival, map.md, CONTEXT.md, .agents rules, and SemVer tag prep)."
---

# Close Ticket Ritual

When asked to close out a ticket, wrap up a sprint, or sync project docs, execute these steps in order:

1. **Type, Test & Production Build Verification:**
   * Run `pnpm check` (`pnpm exec tsc --noEmit && pnpm test`) and `pnpm build`.
   * Run the `pre-review` skill against `git diff main...HEAD` and fix all type, test, ESLint, hook-order, or missing `<Suspense>` errors before touching documentation.

2. **Migration, Schema & Types Alignment:**
   * Verify any incremental SQL migration files in `supabase/migrations/` have been applied and `types.ts` is freshly regenerated.
   * Diff `00_init_schema.sql` against `types.ts` for all touched tables (columns, foreign keys, nullability, check constraints, and partial/composite indexes) and update `00_init_schema.sql` so a fresh database build matches production exactly.

3. **Finalize & Archive the Ticket Spec:**
   * Mark the ticket header `[COMPLETED]`, check off completed phases, verify Acceptance Criteria match the shipped implementation, and note any deferred follow-ups.
   * Move the completed ticket file into `docs/tickets/archive/` (keeping active/upcoming ticket directories free of historical specs).

4. **Sync `map.md`:**
   * Move the ticket from `## Active Sprint` to the top of `## Completed` with a concise summary of delivered schema, backend, and UI changes.
   * Log any deferred minor polish items under `## Backlog`.

5. **Sync `CONTEXT.md` & `.agents/` Rules:**
   * Update `CONTEXT.md` (**Architectural Quirks**, **Component Primitives**, **Core Domains**, **Public Routing**) so it remains the single living architectural reference.
   * Audit `AGENTS.md` and `.agents/rules/*.md` to remove any drift or contradictions with the updated `CONTEXT.md`.

6. **Release Handoff (Commit, Merge & SemVer Tag):**
   * Inspect `git status` and summarize all modified/moved files.
   * Propose the final close-out commit message, `package.json` SemVer bump (`0.X.0` for tickets, `0.X.Y` for hotfixes), merge to `main`, and annotated tag command (e.g., `git tag -a v0.28.0 -m "Ticket 28: Lodge Management Module"`).
   * Do **not** merge to `main`, push, or create release tags without explicit human confirmation.