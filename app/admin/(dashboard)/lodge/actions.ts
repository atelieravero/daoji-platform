// app/admin/(dashboard)/lodge/actions.ts
'use server';

import { revalidatePath } from 'next/cache';
import { getSupabaseAdmin } from '@/lib/supabase/server';
import {
  getActiveStaffContext,
  resolveFormModuleScope,
} from '@/lib/auth-guards';
import { hasPermission } from '@/lib/permissions';
import { logSubmissionStatusAudit } from '@/lib/audit';
import {
  normalizeStatusConfig,
  type FormStatusConfig,
} from '@/lib/status-inquiry';
import {
  normalizeLodgeConfig,
  type LodgeAuditLogItem,
  type LodgeConfig,
} from '@/lib/lodge';

async function requireLodgeFormPermission(
  formId: string,
  lodgePerm: 'lodge:read' | 'lodge:process' | 'lodge:archive' | 'lodge:manage'
) {
  const ctx = await getActiveStaffContext();
  if (!hasPermission(ctx.profile.roles, lodgePerm)) {
    throw new Error(`Forbidden: Missing required permission "${lodgePerm}".`);
  }
  const scope = await resolveFormModuleScope(formId);
  if (scope !== 'lodge') {
    throw new Error('Forbidden: Target form is not the designated Lodge form.');
  }
  return ctx;
}

export async function getLodgeWorkspaceData() {
  const ctx = await getActiveStaffContext();
  if (!hasPermission(ctx.profile.roles, 'lodge:read')) {
    throw new Error('Forbidden: Missing required permission "lodge:read".');
  }

  const adminDb = getSupabaseAdmin();
  const { data: lodgeForm, error: formError } = await adminDb
    .from('forms')
    .select(
      '*, events:events!event_id(id, code, short_id, slug, title_zh, title_en, status, timezone)'
    )
    .eq('module_scope', 'lodge')
    .maybeSingle();

  if (formError) {
    throw new Error(formError.message);
  }

  if (!lodgeForm) {
    let candidateForms: any[] = [];
    let availableEvents: any[] = [];

    if (hasPermission(ctx.profile.roles, 'lodge:manage')) {
      const [formsRes, eventsRes] = await Promise.all([
        adminDb
          .from('forms')
          .select(
            'id, title, slug, status, event_id, events:events!event_id(code, title_zh, timezone)'
          )
          .eq('module_scope', 'general')
          .eq('is_followup', false)
          .order('created_at', { ascending: false }),
        adminDb
          .from('events')
          .select('id, code, title_zh, title_en, status, timezone')
          .order('created_at', { ascending: false }),
      ]);

      candidateForms = formsRes.data || [];
      availableEvents = eventsRes.data || [];
    }

    return {
      form: null,
      submissions: [],
      candidateForms,
      availableEvents,
    };
  }

  const { data: submissions, error: subError } = await adminDb
    .from('submissions')
    .select('*')
    .eq('form_id', lodgeForm.id)
    .order('created_at', { ascending: false });

  if (subError) {
    throw new Error(subError.message);
  }

  return {
    form: lodgeForm,
    submissions: submissions || [],
    candidateForms: [],
    availableEvents: [],
  };
}

/**
 * One-time bootstrap: either promotes an existing general form to `module_scope = 'lodge'`
 * or creates a brand-new starter lodge form linked to an umbrella event.
 */
export async function bootstrapLodgeForm(
  params:
    | { mode: 'bind'; formId: string }
    | { mode: 'create'; eventId: string; title: string; slug: string }
) {
  const ctx = await getActiveStaffContext();
  if (!hasPermission(ctx.profile.roles, 'lodge:manage')) {
    throw new Error('Forbidden: Missing required permission "lodge:manage".');
  }

  const adminDb = getSupabaseAdmin();

  const { data: existingLodge } = await adminDb
    .from('forms')
    .select('id')
    .eq('module_scope', 'lodge')
    .maybeSingle();

  if (existingLodge) {
    throw new Error('A designated Lodge form already exists.');
  }

  if (params.mode === 'bind') {
    const { data: target, error: fetchErr } = await adminDb
      .from('forms')
      .select('id, is_followup, status_config, schema, lodge_config')
      .eq('id', params.formId)
      .single();

    if (fetchErr || !target) throw new Error('Target form not found.');
    if (target.is_followup) {
      throw new Error('Cannot designate a follow-up form as the Lodge intake form.');
    }

    // Auto-suggest initial lodge_config from existing status_config if empty
    const parsedStatus = normalizeStatusConfig(target.status_config);
    const existingCfg = normalizeLodgeConfig(target.lodge_config);
    const selectField = parsedStatus.fields.find(
      (f) => (f.type || 'select') === 'select'
    );
    const dateFields = parsedStatus.fields.filter((f) => f.type === 'date');

    const suggestedLodgeConfig: LodgeConfig = {
      statusKey: existingCfg.statusKey || selectField?.key || '',
      checkInKey: existingCfg.checkInKey || dateFields[0]?.key || '',
      checkOutKey: existingCfg.checkOutKey || dateFields[1]?.key || '',
      countedStatuses: existingCfg.countedStatuses,
      pendingStatuses: existingCfg.pendingStatuses,
      sexResponseKey: existingCfg.sexResponseKey,
      maleOptionValue: existingCfg.maleOptionValue,
      femaleOptionValue: existingCfg.femaleOptionValue,
      maleCapacity: existingCfg.maleCapacity,
      femaleCapacity: existingCfg.femaleCapacity,
    };

    const { error: updateErr } = await adminDb
      .from('forms')
      .update({
        module_scope: 'lodge',
        lodge_config: suggestedLodgeConfig,
        updated_at: new Date().toISOString(),
      })
      .eq('id', target.id);

    if (updateErr) throw new Error(updateErr.message);

    revalidatePath('/admin/lodge');
    revalidatePath('/admin/forms');
    return { success: true, formId: target.id };
  }

  // Create fresh Lodge form
  const cleanSlug = params.slug
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-zA-Z0-9\-_.~+%]/g, '')
    .replace(/^-|-$/g, '');

  if (!cleanSlug || !params.eventId || !params.title.trim()) {
    throw new Error('Event, title, and URL slug are required.');
  }

  const { data: evt } = await adminDb
    .from('events')
    .select('code')
    .eq('id', params.eventId)
    .single();

  const starterStatusConfig: FormStatusConfig = {
    enabled: true,
    historyLimit: 3,
    introZh: '',
    introEn: '',
    fields: [
      {
        id: 'sf_approval',
        key: 'approval',
        type: 'select',
        labelZh: '申請狀態',
        labelEn: 'Approval Status',
        defaultValue: 'pending',
        options: [
          {
            value: 'pending',
            labelZh: '審核中',
            labelEn: 'Pending',
            tone: 'warning',
            instructionZh: '',
            instructionEn: '',
          },
          {
            value: 'approved',
            labelZh: '已批准',
            labelEn: 'Approved',
            tone: 'success',
            instructionZh: '',
            instructionEn: '',
          },
          {
            value: 'cancelled',
            labelZh: '已取消',
            labelEn: 'Cancelled',
            tone: 'danger',
            instructionZh: '',
            instructionEn: '',
          },
        ],
      },
      {
        id: 'sf_checkin',
        key: 'actual_check_in',
        type: 'date',
        labelZh: '確認入住日期',
        labelEn: 'Confirmed Check-In',
        initFromResponseKey: 'arr_date',
        options: [],
      },
      {
        id: 'sf_checkout',
        key: 'actual_check_out',
        type: 'date',
        labelZh: '確認退房日期',
        labelEn: 'Confirmed Check-Out',
        initFromResponseKey: 'dep_date',
        options: [],
      },
    ],
  };

  const starterLodgeConfig: LodgeConfig = {
    statusKey: 'approval',
    checkInKey: 'actual_check_in',
    checkOutKey: 'actual_check_out',
    countedStatuses: ['approved'],
    pendingStatuses: ['pending'],
    sexResponseKey: 'sex',
    maleOptionValue: 'male',
    femaleOptionValue: 'female',
  };

  const { data: created, error: createErr } = await adminDb
    .from('forms')
    .insert({
      event_id: params.eventId,
      title: params.title.trim(),
      slug: cleanSlug,
      is_followup: false,
      module_scope: 'lodge',
      status: 'draft',
      status_config: starterStatusConfig,
      lodge_config: starterLodgeConfig,
      schema: {
        titleEn: params.title.trim(),
        titleZh: params.title.trim(),
        subtitleEn: '',
        subtitleZh: '',
        status: 'draft',
        interimEventCode: evt?.code || 'STAY',
        eventCode: evt?.code || 'STAY',
        isStandalone: true,
        successTitleEn: 'Application Received',
        successTitleZh: '申請已收到',
        successMessageEn:
          'Thank you. Please keep your Application Code for future stays and status inquiry.\n\n{{TOKEN_BOX}}',
        successMessageZh:
          '感謝您的申請。請妥善保存您的報名代碼，以便日後再次申請或查詢狀態。\n\n{{TOKEN_BOX}}',
        fields: [],
      },
    })
    .select('id')
    .single();

  if (createErr || !created) {
    throw new Error(createErr?.message || 'Failed to create Lodge form.');
  }

  revalidatePath('/admin/lodge');
  revalidatePath('/admin/forms');
  return { success: true, formId: created.id };
}

export async function updateLodgeStayStatusField(
  submissionId: string,
  fieldKey: string,
  newValue: string | null
) {
  const adminDb = getSupabaseAdmin();
  const { data: sub, error: fetchErr } = await adminDb
    .from('submissions')
    .select('id, form_id, applicant_token, status_data')
    .eq('id', submissionId)
    .single();

  if (fetchErr || !sub) throw new Error('Stay submission not found.');

  const ctx = await requireLodgeFormPermission(sub.form_id, 'lodge:process');

  const prevData =
    sub.status_data && typeof sub.status_data === 'object'
      ? (sub.status_data as Record<string, any>)
      : {};
  const nextData: Record<string, any> = { ...prevData };

  const cleanVal = newValue ? newValue.trim() : '';
  if (!cleanVal) {
    delete nextData[fieldKey];
  } else {
    nextData[fieldKey] = cleanVal;
  }

  const { error: updateErr } = await adminDb
    .from('submissions')
    .update({ status_data: nextData })
    .eq('id', submissionId);

  if (updateErr) throw new Error(updateErr.message);

  await logSubmissionStatusAudit({
    submissionId: sub.id,
    formId: sub.form_id,
    applicantToken: sub.applicant_token,
    actor: {
      id: ctx.user.id,
      name: ctx.profile.display_name,
      email: ctx.profile.email,
    },
    oldStatusData: prevData,
    newStatusData: nextData,
  });

  revalidatePath('/admin/lodge');
  return { success: true, status_data: nextData };
}

export async function toggleLodgeStayProcessed(
  submissionId: string,
  currentProcessed: boolean
) {
  const adminDb = getSupabaseAdmin();
  const { data: sub, error: fetchErr } = await adminDb
    .from('submissions')
    .select('id, form_id')
    .eq('id', submissionId)
    .single();

  if (fetchErr || !sub) throw new Error('Stay submission not found.');
  await requireLodgeFormPermission(sub.form_id, 'lodge:process');

  const nextProcessed = !currentProcessed;
  const { error: updateErr } = await adminDb
    .from('submissions')
    .update({ is_processed: nextProcessed })
    .eq('id', submissionId);

  if (updateErr) throw new Error(updateErr.message);

  revalidatePath('/admin/lodge');
  return { success: true, is_processed: nextProcessed };
}

export async function toggleLodgeStayArchived(
  submissionId: string,
  currentArchived: boolean
) {
  const adminDb = getSupabaseAdmin();
  const { data: sub, error: fetchErr } = await adminDb
    .from('submissions')
    .select('id, form_id, applicant_token, is_archived')
    .eq('id', submissionId)
    .single();

  if (fetchErr || !sub) throw new Error('Stay submission not found.');
  const ctx = await requireLodgeFormPermission(sub.form_id, 'lodge:archive');

  const nextArchived = !currentArchived;
  const { error: updateErr } = await adminDb
    .from('submissions')
    .update({ is_archived: nextArchived })
    .eq('id', submissionId);

  if (updateErr) throw new Error(updateErr.message);

  await logSubmissionStatusAudit({
    submissionId: sub.id,
    formId: sub.form_id,
    applicantToken: sub.applicant_token,
    actor: {
      id: ctx.user.id,
      name: ctx.profile.display_name,
      email: ctx.profile.email,
    },
    oldIsArchived: Boolean(sub.is_archived),
    newIsArchived: nextArchived,
  });

  revalidatePath('/admin/lodge');
  return { success: true, is_archived: nextArchived };
}

export async function getLodgeStayAuditLogs(
  submissionId: string
): Promise<LodgeAuditLogItem[]> {
  const adminDb = getSupabaseAdmin();
  const { data: sub, error: fetchErr } = await adminDb
    .from('submissions')
    .select('id, form_id')
    .eq('id', submissionId)
    .single();

  if (fetchErr || !sub) return [];
  await requireLodgeFormPermission(sub.form_id, 'lodge:read');

  const { data: logs, error } = await adminDb
    .from('audit_logs')
    .select(
      'id, operation, old_values, new_values, actor_name, actor_email, created_at'
    )
    .eq('table_name', 'submissions')
    .eq('record_id', submissionId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !logs) return [];
  return logs as LodgeAuditLogItem[];
}

export async function updateLodgeFormStatus(
  formId: string,
  nextStatus: 'draft' | 'open' | 'closed'
) {
  await requireLodgeFormPermission(formId, 'lodge:manage');
  const adminDb = getSupabaseAdmin();

  const { error } = await adminDb
    .from('forms')
    .update({ status: nextStatus, updated_at: new Date().toISOString() })
    .eq('id', formId);

  if (error) throw new Error(error.message);
  revalidatePath('/admin/lodge');
  return { success: true, status: nextStatus };
}

export async function saveLodgeStatusConfig(
  formId: string,
  nextConfig: FormStatusConfig
) {
  await requireLodgeFormPermission(formId, 'lodge:manage');
  const normalized = normalizeStatusConfig(nextConfig);
  const adminDb = getSupabaseAdmin();

  const { error } = await adminDb
    .from('forms')
    .update({
      status_config: normalized,
      updated_at: new Date().toISOString(),
    })
    .eq('id', formId);

  if (error) throw new Error(error.message);
  revalidatePath('/admin/lodge');
  return { success: true, status_config: normalized };
}

export async function saveLodgeConfig(
  formId: string,
  nextConfig: LodgeConfig
) {
  await requireLodgeFormPermission(formId, 'lodge:manage');
  const normalized = normalizeLodgeConfig(nextConfig);
  const adminDb = getSupabaseAdmin();

  const { error } = await adminDb
    .from('forms')
    .update({
      lodge_config: normalized,
      updated_at: new Date().toISOString(),
    })
    .eq('id', formId);

  if (error) throw new Error(error.message);
  revalidatePath('/admin/lodge');
  return { success: true, lodge_config: normalized };
}