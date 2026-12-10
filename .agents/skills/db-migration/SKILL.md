---
name: db-migration
description: "Author schema-first, idempotent Supabase SQL migrations under supabase/migrations/ with explicit PostgREST grants, Zero-PII audit checks, and a mandatory pause for migration application and types.ts regeneration before writing application code."
---

# Schema-First Database Migration Workflow

When a ticket or task requires PostgreSQL schema, index, constraint, grant, or RLS changes, execute these steps strictly in order **before** writing application code:

1. **Create a Timestamped Idempotent Migration File:**
   * Place the new file at `supabase/migrations/YYYYMMDDHHMMSS_<short_snake_slug>.sql` (UTC timestamp).
   * Make every DDL statement idempotent so re-runs never fail:
     * `CREATE TABLE IF NOT EXISTS ...`
     * `ALTER TABLE ... ADD COLUMN IF NOT EXISTS ...`
     * `ALTER TABLE ... DROP CONSTRAINT IF EXISTS ...; ALTER TABLE ... ADD CONSTRAINT ...`
     * `CREATE [UNIQUE] INDEX IF NOT EXISTS ...`
     * `DROP POLICY IF EXISTS ... ON ...; CREATE POLICY ...`
     * `DROP TRIGGER IF EXISTS ... ON ...; CREATE TRIGGER ...`

2. **Configure RLS & Explicit PostgREST Grants:**
   * Enable RLS on every new table (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`).
   * For any new table queried by public routes or joined via PostgREST, include explicit grants:
     ```sql
     GRANT SELECT ON TABLE public.<table_name> TO anon, authenticated;
     GRANT ALL ON TABLE public.<table_name> TO authenticated, service_role;
     ```
   * For admin-only tables, omit `anon` grants and scope policies appropriately.

3. **Enforce Zero-PII & Audit Trigger Invariants:**
   * **Never** attach `log_cdc_mutation()` to `submissions` (applicant PII in `submissions.response` must never enter `audit_logs`; staff mutations use `logSubmissionStatusAudit()` in `lib/audit.ts`).
   * For new admin-managed domain tables that should be audited, attach `log_cdc_mutation()` via `DROP TRIGGER IF EXISTS ...` + `CREATE TRIGGER ...`.
   * Ensure any SQL or trigger writing to `audit_logs.operation` uses `'CREATE'` (never `'INSERT'`), respecting the check constraint `('CREATE', 'UPDATE', 'DELETE', 'PUBLISH', 'ARCHIVE', 'UNLIST')`.

4. **Mandatory Pause — Apply Migration & Regenerate `types.ts`:**
   * **Stop here before editing any TypeScript / Next.js application code.**
   * Present a concise summary of the SQL file to the user and ask them to:
     1. Apply the migration to the target Supabase project (via Supabase CLI or SQL Editor).
     2. Regenerate `lib/supabase/types.ts` from the updated schema.
     3. Commit the migration file + updated `lib/supabase/types.ts` as a clean schema-first checkpoint.
   * Only proceed to application code once the user confirms `lib/supabase/types.ts` reflects the new schema.

5. **Baseline Schema Parity (Deferred to `close-ticket`):**
   * During ticket close-out (`close-ticket`), mirror all touched tables, columns, constraints, grants, and indexes from this migration into `supabase/migrations/00_init_schema.sql` so fresh database bootstraps stay identical to production.
