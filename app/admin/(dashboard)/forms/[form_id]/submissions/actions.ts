// app/admin/(dashboard)/forms/[form_id]/submissions/actions.ts
'use server';

import { createClient as createAdminClient } from '@supabase/supabase-js';
import { assertFormPermission } from '@/lib/auth-guards';
import { hasPermission } from '@/lib/permissions';
import { logSubmissionStatusAudit } from '@/lib/audit';
import { revalidatePath } from 'next/cache';
import { FormStatusConfig, normalizeStatusConfig } from '@/lib/status-inquiry';

const getSupabaseAdmin = () =>
  createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

export async function getFormAndSubmissions(formId: string) {
  if (!formId) throw new Error('Form ID is required.');

  const { profile, moduleScope } = await assertFormPermission(
    formId,
    'submissions:view_test',
    'lodge:read'
  );
  const canViewReal =
    moduleScope === 'lodge'
      ? hasPermission(profile.roles, 'lodge:read')
      : hasPermission(profile.roles, 'submissions:view_real');

  const supabaseAdmin = getSupabaseAdmin();
  const { data: form, error: formError } = await supabaseAdmin
    .from('forms')
    .select('*, events:events!event_id(code, timezone)')
    .eq('id', formId)
    .single();

  if (formError || !form) throw new Error(`Form not found: ${formId}`);

  let query = supabaseAdmin
    .from('submissions')
    .select('*')
    .eq('form_id', formId)
    .order('created_at', { ascending: false });

  if (!canViewReal) {
    query = query.eq('is_test', true);
  }

  const { data: submissions, error: subError } = await query;
  if (subError) throw new Error(`Failed to fetch submissions: ${subError.message}`);

  return { form, submissions: submissions || [] };
}

export async function toggleSubmissionProcessedStatus(
  submissionId: string,
  currentStatus: boolean
) {
  const admin = getSupabaseAdmin();
  const { data: sub, error: fetchErr } = await admin
    .from('submissions')
    .select('form_id')
    .eq('id', submissionId)
    .single();

  if (fetchErr || !sub) throw new Error('Submission not found.');

  const { moduleScope } = await assertFormPermission(
    sub.form_id,
    'submissions:process',
    'lodge:process'
  );

  const { error } = await admin
    .from('submissions')
    .update({ is_processed: !currentStatus })
    .eq('id', submissionId);

  if (error) throw new Error('Failed to update status.');

  revalidatePath(
    moduleScope === 'lodge'
      ? '/admin/lodge'
      : '/admin/forms/[form_id]/submissions',
    'page'
  );
  return { success: true, newStatus: !currentStatus };
}

export async function toggleSubmissionArchivedStatus(
  submissionId: string,
  currentStatus: boolean
) {
  const admin = getSupabaseAdmin();
  const { data: sub, error: fetchErr } = await admin
    .from('submissions')
    .select('id, form_id, applicant_token, is_archived')
    .eq('id', submissionId)
    .single();

  if (fetchErr || !sub) throw new Error('Submission not found.');

  const { user, profile, moduleScope } = await assertFormPermission(
    sub.form_id,
    'submissions:archive',
    'lodge:archive'
  );

  const prevArchived = Boolean(sub.is_archived);
  const nextArchived = !currentStatus;

  const { error } = await admin
    .from('submissions')
    .update({ is_archived: nextArchived })
    .eq('id', submissionId);

  if (error) throw new Error('Failed to update archive status.');

  await logSubmissionStatusAudit({
    submissionId: sub.id,
    formId: sub.form_id,
    applicantToken: sub.applicant_token,
    actor: {
      id: user.id,
      name: profile.display_name,
      email: profile.email,
    },
    oldIsArchived: prevArchived,
    newIsArchived: nextArchived,
  });

  revalidatePath(
    moduleScope === 'lodge'
      ? '/admin/lodge'
      : '/admin/forms/[form_id]/submissions',
    'page'
  );
  revalidatePath('/admin/logs');
  return { success: true, newStatus: nextArchived };
}

export async function bulkMarkAsProcessed(submissionIds: string[]) {
  if (!submissionIds || submissionIds.length === 0) return { success: true };

  const admin = getSupabaseAdmin();
  const { data: rows, error: fetchErr } = await admin
    .from('submissions')
    .select('id, form_id')
    .in('id', submissionIds);

  if (fetchErr || !rows || rows.length === 0) return { success: true };

  const formIds = Array.from(new Set(rows.map((r) => r.form_id)));
  for (const fId of formIds) {
    const { profile, moduleScope } = await assertFormPermission(
      fId,
      'submissions:process',
      'lodge:process'
    );
    if (moduleScope === 'general') {
      const canExport =
        hasPermission(profile.roles, 'submissions:export_test') ||
        hasPermission(profile.roles, 'submissions:export_real');
      if (!canExport) {
        throw new Error('Forbidden: You must have export permissions to trigger this action.');
      }
    }
  }

  const { error } = await admin
    .from('submissions')
    .update({ is_processed: true })
    .in('id', submissionIds);

  if (error) throw new Error('Failed to bulk update submissions.');

  revalidatePath('/admin/forms/[form_id]/submissions', 'page');
  revalidatePath('/admin/lodge');
  return { success: true };
}

/**
 * Saves the form's status_config JSONB (independent of forms.schema lock).
 */
export async function saveFormStatusConfig(
  formId: string,
  rawConfig: FormStatusConfig
) {
  if (!formId) throw new Error('Form ID is required.');
  const { moduleScope } = await assertFormPermission(
    formId,
    'submissions:process',
    'lodge:manage'
  );

  const sanitized = normalizeStatusConfig(rawConfig);

  const seenKeys = new Set<string>();
  for (const field of sanitized.fields) {
    if (!field.key) {
      throw new Error('Each status field must have a unique key.');
    }
    if (seenKeys.has(field.key)) {
      throw new Error(`Duplicate status field key: "${field.key}".`);
    }
    seenKeys.add(field.key);

    if (((field as any).type || 'select') === 'select') {
      for (const opt of field.options || []) {
        if (!opt.value) {
          throw new Error(
            `All options in "${field.labelEn || field.labelZh || field.key}" must have a value key.`
          );
        }
      }
    }
  }

  const admin = getSupabaseAdmin();
  const { error } = await admin
    .from('forms')
    .update({ status_config: sanitized, updated_at: new Date().toISOString() })
    .eq('id', formId);

  if (error) {
    console.error('Failed to save status_config:', error);
    throw new Error(error.message || 'Failed to save status inquiry configuration.');
  }

  revalidatePath(
    moduleScope === 'lodge'
      ? '/admin/lodge'
      : '/admin/forms/[form_id]/submissions',
    'page'
  );
  revalidatePath('/[locale]/event/[id_or_slug]', 'page');
  revalidatePath('/[locale]/form/[slug]/status', 'page');
  revalidatePath('/admin/logs');
  return { success: true, status_config: sanitized };
}

/**
 * Updates a single status field value on a single submission row and writes a scoped audit diff.
 */
export async function updateSubmissionStatusField(
  submissionId: string,
  fieldKey: string,
  optionValue: string | null
) {
  if (!submissionId || !fieldKey) {
    throw new Error('Submission ID and field key are required.');
  }

  const admin = getSupabaseAdmin();
  const { data: existing, error: fetchError } = await admin
    .from('submissions')
    .select('id, form_id, applicant_token, status_data')
    .eq('id', submissionId)
    .single();

  if (fetchError || !existing) throw new Error('Submission not found.');

  const { user, profile, moduleScope } = await assertFormPermission(
    existing.form_id,
    'submissions:process',
    'lodge:process'
  );

  const prevStatusData: Record<string, any> =
    existing.status_data && typeof existing.status_data === 'object'
      ? (existing.status_data as Record<string, any>)
      : {};
  const nextStatusData: Record<string, any> = { ...prevStatusData };

  if (optionValue === null || optionValue === '') {
    delete nextStatusData[fieldKey];
  } else {
    nextStatusData[fieldKey] = optionValue;
  }

  const { error: updateError } = await admin
    .from('submissions')
    .update({ status_data: nextStatusData })
    .eq('id', submissionId);

  if (updateError) throw new Error('Failed to update submission status field.');

  await logSubmissionStatusAudit({
    submissionId: existing.id,
    formId: existing.form_id,
    applicantToken: existing.applicant_token,
    actor: {
      id: user.id,
      name: profile.display_name,
      email: profile.email,
    },
    oldStatusData: prevStatusData,
    newStatusData: nextStatusData,
  });

  revalidatePath(
    moduleScope === 'lodge'
      ? '/admin/lodge'
      : '/admin/forms/[form_id]/submissions',
    'page'
  );
  revalidatePath('/admin/logs');
  return { success: true, status_data: nextStatusData };
}

/**
 * Bulk updates a status field value across multiple selected submission rows and writes scoped audit diffs.
 */
export async function bulkUpdateSubmissionStatusField(
  submissionIds: string[],
  fieldKey: string,
  optionValue: string | null
) {
  if (!submissionIds || submissionIds.length === 0 || !fieldKey) {
    return { success: true };
  }

  const admin = getSupabaseAdmin();
  const { data: rows, error: fetchError } = await admin
    .from('submissions')
    .select('id, form_id, applicant_token, status_data')
    .in('id', submissionIds);

  if (fetchError || !rows || rows.length === 0) {
    throw new Error('Failed to fetch selected submissions.');
  }

  const formIds = Array.from(new Set(rows.map((r) => r.form_id)));
  let actorCtx: { id: string; name: string | null; email: string } | null = null;
  for (const fId of formIds) {
    const { user, profile } = await assertFormPermission(
      fId,
      'submissions:process',
      'lodge:process'
    );
    actorCtx = {
      id: user.id,
      name: profile.display_name,
      email: profile.email,
    };
  }

  await Promise.all(
    rows.map(async (row) => {
      const prevStatusData: Record<string, any> =
        row.status_data && typeof row.status_data === 'object'
          ? (row.status_data as Record<string, any>)
          : {};
      const nextStatusData: Record<string, any> = { ...prevStatusData };
      if (optionValue === null || optionValue === '') {
        delete nextStatusData[fieldKey];
      } else {
        nextStatusData[fieldKey] = optionValue;
      }

      const { error } = await admin
        .from('submissions')
        .update({ status_data: nextStatusData })
        .eq('id', row.id);

      if (!error && actorCtx) {
        await logSubmissionStatusAudit({
          submissionId: row.id,
          formId: row.form_id,
          applicantToken: row.applicant_token,
          actor: actorCtx,
          oldStatusData: prevStatusData,
          newStatusData: nextStatusData,
        });
      }
    })
  );

  revalidatePath('/admin/forms/[form_id]/submissions', 'page');
  revalidatePath('/admin/lodge');
  revalidatePath('/admin/logs');
  return { success: true };
}