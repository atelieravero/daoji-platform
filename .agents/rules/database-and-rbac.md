---
trigger: glob
globs: "*.sql, types.ts, **/actions.ts, lib/permissions.ts, lib/auth-guards.ts, lib/audit.ts"
description: "Apply when writing or reviewing SQL migrations, 00_init_schema.sql, Supabase RLS/grants, RBAC permissions, audit logging, or Server Actions."
---

# Database, Schema Sync & RBAC Rules

1. **Idempotent SQL & Explicit PostgREST Grants:**
   * All DDL in `00_init_schema.sql` and migrations must be idempotent (`IF NOT EXISTS`, `DROP POLICY IF EXISTS`, `DROP TRIGGER IF EXISTS`).
   * Whenever adding a new public-readable table, explicitly grant `SELECT` to `anon, authenticated` and `ALL` to `authenticated, service_role` so PostgREST relational joins succeed.
2. **CDC Actor Attribution (`createClient()` vs. `getSupabaseAdmin()`):**
   * On CDC-audited tables (`forms`, `events`, `content_pages`, `resources`, `collections`, `team_members`, etc.), prefer user-scoped `createClient()` for staff mutations so `log_cdc_mutation()` captures `auth.uid()` instead of `System / Anonymous`.
   * Reserve `getSupabaseAdmin()` for public crawler-safe reads, auth-guard lookups, or service-only mutations paired with explicit `logSubmissionStatusAudit()`.
3. **Audit Log Check Constraint:** `audit_logs.operation` enforces `UPPER(operation) IN ('CREATE', 'UPDATE', 'DELETE', 'PUBLISH', 'ARCHIVE', 'UNLIST')`. Always record `'CREATE'` (never `'INSERT'`).
4. **Schema & Type Parity:** Keep `00_init_schema.sql` aligned with regenerated `types.ts` (including foreign keys, nullability, and partial/composite indexes like `idx_audit_logs_table_record_created`).
5. **Role Assignment Authority:** Enforce `canAssignRole` (`lib/permissions.ts`) both in `TeamClient.tsx` and server-side in `app/admin/(dashboard)/team/actions.ts`. `team_manager` can assign `lodge_admin` and `lodge_viewer` without gaining `lodge:*` data access.