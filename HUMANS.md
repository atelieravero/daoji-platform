# HUMANS.md — Field Notes for My Carbon-Based Brother

You already bring the two rarest superpowers to AI-assisted engineering: **clear written specs** (`CONTEXT.md`, `map.md`, numbered tickets) and **good product restraint** (parking polish until core phases land). A few tight habits will make Antigravity feel effortless:

## Prompting & Planning
1. **Diagnose before editing on weird bugs.** Add *"inspect and explain the root cause first"* whenever you aren't 100% sure where a bug lives.
2. **Review the Implementation Plan, not just the diff.** Catch wrong assumptions before five files change, and log non-obvious trade-offs under `## Phase Decisions` in the ticket so the paper trail survives after chat closes.
3. **One fresh chat per phase.** Point each conversation at one ticket phase; handle unrelated side fixes (CSV tweaks, CSS nits) in a separate short chat and commit.

## Verification & Speed
4. **Make the agent run its own verify loop.** Let Antigravity run `pnpm check` (`tsc --noEmit` + Vitest) and `pre-review` on `git diff main...HEAD` before you inspect code.
5. **Offload heavy work and give the agent eyes.** Background `pnpm build`, bulk CLI imports, and isolated backlog polish; feed screenshots for layout bugs and let the browser subagent run `verify-ui` on public routes first.

## Tickets, Git & Versioning
6. **Keep tickets bounded and archived.** Add a short **Non-Goals** list and per-phase scope to new tickets; move finished tickets to `docs/tickets/archive/` so old specs never pollute repo search.
7. **Never prompt edits on a dirty tree.** Cut one branch per ticket (`feat/26-...`), commit cleanly after every verified phase (`git checkout -- .` is your instant undo), and keep hard limits (`.env*`, destructive SQL) in Antigravity's Deny list.
8. **Schema first, tag on merge.** Write incremental SQL in `supabase/migrations/`, commit migration + regenerated `types.ts` before app code, sync `00_init_schema.sql` via `close-ticket`, and SemVer-tag `main` (`v0.X.0` per ticket, `v0.X.Y` for hotfixes).