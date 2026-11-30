// lib/audit.ts
import { createClient } from '@supabase/supabase-js';

const getSupabaseAdmin = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

export interface LogEventParams {
  actorId?: string;
  actorEmail?: string;
  action: string;
  level?: 'info' | 'warn' | 'error';
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, any>;
}

export async function logEvent({
  actorId,
  actorEmail,
  action,
  level = 'info',
  targetType,
  targetId,
  metadata = {},
}: LogEventParams) {
  try {
    const supabase = getSupabaseAdmin();
    await supabase.from('audit_logs').insert({
      actor_id: actorId,
      actor_email: actorEmail,
      action,
      level,
      target_type: targetType,
      target_id: targetId,
      metadata,
    });
  } catch (err) {
    // Non-blocking: Logging failure should never break active user mutations
    console.error('[AUDIT LOG FAILED]', err);
  }
}

export interface SubmissionAuditActor {
  id: string;
  name: string | null;
  email: string;
}

export interface SubmissionStatusAuditParams {
  submissionId: string;
  formId: string;
  applicantToken: string | null;
  actor: SubmissionAuditActor;
  oldStatusData?: Record<string, any> | null;
  newStatusData?: Record<string, any> | null;
  oldIsArchived?: boolean;
  newIsArchived?: boolean;
}

function normalizeStatusVal(val: unknown): string | null {
  if (val === undefined || val === null) return null;
  const s = String(val).trim();
  return s === '' ? null : s;
}

/**
 * Writes a minimal, Zero-PII delta entry to `audit_logs` whenever `status_data`
 * or `is_archived` changes on a submission. Never records `submissions.response`.
 */
export async function logSubmissionStatusAudit(
  params: SubmissionStatusAuditParams
): Promise<boolean> {
  const {
    submissionId,
    formId,
    applicantToken,
    actor,
    oldStatusData,
    newStatusData,
    oldIsArchived,
    newIsArchived,
  } = params;

  const changedOld: Record<string, any> = {};
  const changedNew: Record<string, any> = {};

  const archiveChanged =
    typeof oldIsArchived === 'boolean' &&
    typeof newIsArchived === 'boolean' &&
    oldIsArchived !== newIsArchived;

  if (archiveChanged) {
    changedOld.is_archived = oldIsArchived;
    changedNew.is_archived = newIsArchived;
  }

  if (oldStatusData !== undefined && newStatusData !== undefined) {
    const prevObj =
      oldStatusData && typeof oldStatusData === 'object' ? oldStatusData : {};
    const nextObj =
      newStatusData && typeof newStatusData === 'object' ? newStatusData : {};

    const allKeys = new Set([...Object.keys(prevObj), ...Object.keys(nextObj)]);
    for (const key of allKeys) {
      const prevVal = normalizeStatusVal(prevObj[key]);
      const nextVal = normalizeStatusVal(nextObj[key]);
      if (prevVal !== nextVal) {
        changedOld[key] = prevVal;
        changedNew[key] = nextVal;
      }
    }
  }

  if (Object.keys(changedNew).length === 0) {
    return false;
  }

  const operation =
    archiveChanged && Object.keys(changedNew).length === 1 ? 'ARCHIVE' : 'UPDATE';

  try {
    const adminDb = getSupabaseAdmin();
    const { error } = await adminDb.from('audit_logs').insert({
      table_name: 'submissions',
      record_id: submissionId,
      record_label: applicantToken || submissionId,
      operation,
      old_values: {
        form_id: formId,
        applicant_token: applicantToken,
        ...changedOld,
      },
      new_values: {
        form_id: formId,
        applicant_token: applicantToken,
        ...changedNew,
      },
      actor_id: actor.id,
      actor_name: actor.name || actor.email || 'Staff',
      actor_email: actor.email || 'system@internal',
      created_at: new Date().toISOString(),
    });

    if (error) {
      console.error('[logSubmissionStatusAudit] Failed writing audit log:', error);
      return false;
    }

    return true;
  } catch (err) {
    console.error('[logSubmissionStatusAudit] Exception writing audit log:', err);
    return false;
  }
}