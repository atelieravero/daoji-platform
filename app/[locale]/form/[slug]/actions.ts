// app/[locale]/form/[slug]/actions.ts
'use server';

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { s3Client } from '@/lib/s3/client';
import { randomUUID } from 'crypto';
import {
  canonicalizeApplicantName,
  canonicalizePhoneSuffix,
  generateNumericToken,
} from '@/lib/applicant-identity';
import {
  evaluateDateField,
  getTodayIsoInTimeZone,
  shouldShowField,
} from '@/lib/form-engine-utils';
import {
  buildInitialStatusData,
  normalizeStatusConfig,
  PublicStatusStayRecord,
  resolveApplicantStatusItems,
  ResolvedPublicStatusItem,
} from '@/lib/status-inquiry';

const getSupabaseAdmin = () =>
  createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!
  );

/**
 * Resolves an event UUID or raw code string into the canonical uppercase event_code.
 * Falls back cleanly to `fallback` if a UUID event has no `code` populated yet.
 */
async function resolveEventCode(
  supabase: SupabaseClient,
  eventCodeOrId?: string | null,
  fallback: string = 'MMC'
): Promise<string> {
  const raw = (eventCodeOrId || '').trim();
  const cleanFallback = (fallback || '').trim().toUpperCase();
  if (!raw) return cleanFallback;

  if (raw.includes('-') && raw.length === 36) {
    const { data: evt } = await supabase
      .from('events')
      .select('code')
      .eq('id', raw)
      .single();
    if (evt?.code) return evt.code.trim().toUpperCase();
    return cleanFallback;
  }

  return raw.toUpperCase();
}

/**
 * Normalizes a raw 8-digit string or full token into [EVENT_CODE]-DDDD-DDDD.
 */
function normalizeApplicantToken(
  rawToken: string | undefined | null,
  eventCode: string
): string {
  const clean = (rawToken || '').replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';

  const prefix = `${eventCode}-`;
  const body = clean.startsWith(prefix) ? clean.slice(prefix.length) : clean;
  const digitsOnly = body.replace(/\D/g, '');

  if (digitsOnly.length === 8) {
    return `${eventCode}-${digitsOnly.slice(0, 4)}-${digitsOnly.slice(4)}`;
  }

  return clean;
}

export async function getPublicForm(slug: string) {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('forms')
    .select(
      '*, events:events!event_id(id, code, short_id, slug, title_zh, title_en, status, timezone)'
    )
    .eq('slug', slug)
    .single();

  if (error || !data) {
    return null;
  }

  return data;
}

/**
 * Validates applicant tokens scoped by event_code and environment mode (is_test).
 */
export async function verifyApplicantToken(
  token: string,
  eventCodeOrId: string,
  isTest: boolean = false,
  fallbackEventCode: string = ''
) {
  const supabase = getSupabaseAdmin();
  if (!token || (!eventCodeOrId && !fallbackEventCode)) {
    return { valid: false, message: 'Token and Event Code are required.' };
  }

  const targetCode = await resolveEventCode(
    supabase,
    eventCodeOrId,
    fallbackEventCode
  );
  const cleanToken = normalizeApplicantToken(token, targetCode);

  if (!cleanToken || !targetCode) {
    return { valid: false, message: 'Token and Event Code are required.' };
  }

  const { data: existingSubmissions, error } = await supabase
    .from('submissions')
    .select('id, is_test')
    .eq('applicant_token', cleanToken)
    .eq('event_code', targetCode)
    .eq('is_archived', false)
    .eq('is_test', Boolean(isTest))
    .limit(1);

  if (error || !existingSubmissions || existingSubmissions.length === 0) {
    return {
      valid: false,
      message: 'Invalid or expired access token for this event code.',
    };
  }

  return { valid: true, token: cleanToken };
}

/**
 * Self-service identity challenge recovery:
 * Recovers an applicant's token using Name and Mobile suffix (last 8 digits).
 * Matches strictly against active anchor rows (applicant_name IS NOT NULL) and fails if 0 or >1 matches exist.
 */
export async function recoverApplicantToken(params: {
  eventCode: string;
  name: string;
  phone: string;
  isTest?: boolean;
}): Promise<{ success: boolean; token?: string; error?: string }> {
  const supabase = getSupabaseAdmin();
  const cleanName = canonicalizeApplicantName(params.name);
  const cleanPhone = canonicalizePhoneSuffix(params.phone);
  const isTest = Boolean(params.isTest);

  if (!cleanName || !cleanPhone) {
    return {
      success: false,
      error: 'Please provide both your full name and an 8+ digit phone number.',
    };
  }

  const targetCode = await resolveEventCode(supabase, params.eventCode, '');
  if (!targetCode) {
    return { success: false, error: 'Event code is required.' };
  }

  const { data: matches, error } = await supabase
    .from('submissions')
    .select('applicant_token, applicant_name, applicant_phone_suffix')
    .eq('event_code', targetCode)
    .eq('applicant_name', cleanName)
    .eq('applicant_phone_suffix', cleanPhone)
    .eq('is_archived', false)
    .eq('is_test', isTest)
    .not('applicant_name', 'is', null)
    .neq('applicant_name', '')
    .not('applicant_phone_suffix', 'is', null)
    .neq('applicant_phone_suffix', '');

  if (error) {
    console.error('Error recovering applicant token:', error);
    return {
      success: false,
      error: 'Failed to verify identity. Please try again.',
    };
  }

  if (!matches || matches.length === 0) {
    return {
      success: false,
      error:
        'No matching application found. Please verify your name and phone number.',
    };
  }

  if (matches.length > 1) {
    return {
      success: false,
      error:
        'Multiple active applications found with these details. Please contact the organizers directly.',
    };
  }

  return {
    success: true,
    token: matches[0].applicant_token,
  };
}

/**
 * Submits a public form record:
 * 1. Validates two-tier date rules strictly in the linked event's IANA timezone
 * 2. Supports returning-guest inline applicant_token reuse on non-followup forms
 *    while forcing returning rows' anchor columns to NULL (1 active anchor per token)
 * 3. Atomically initializes `submissions.status_data` from `status_config`
 */
export async function submitPublicForm(payload: {
  form_id: string;
  event_id: string;
  answers: Record<string, any>;
  is_test?: boolean;
  applicant_token?: string;
  interim_event_code?: string;
  locale?: string | null;
}) {
  const supabase = getSupabaseAdmin();
  const isTest = Boolean(payload.is_test);
  const isZh = payload.locale !== 'en';

  // 1. Load authoritative form schema, status_config, module_scope, and linked event timezone
  const { data: formRecord, error: formError } = await supabase
    .from('forms')
    .select(
      'id, event_id, schema, is_followup, status, status_config, module_scope, events:events!event_id(code, timezone)'
    )
    .eq('id', payload.form_id)
    .single();

  if (formError || !formRecord) {
    throw new Error('Form not found.');
  }

  if (!isTest && formRecord.status !== 'open') {
    throw new Error('This form is not currently accepting submissions.');
  }

  const linkedEvent = Array.isArray(formRecord.events)
    ? formRecord.events[0]
    : formRecord.events;

  const resolvedCode =
    linkedEvent?.code?.trim().toUpperCase() ||
    (await resolveEventCode(
      supabase,
      formRecord.event_id || payload.event_id,
      payload.interim_event_code || 'MMC'
    ));

  const eventTimezone = linkedEvent?.timezone || 'Asia/Hong_Kong';
  const todayIso = getTodayIsoInTimeZone(eventTimezone);

  // 2. Reconstruct visible fields & enforce server-side two-tier date rules
  const fields: any[] = Array.isArray(formRecord.schema?.fields)
    ? formRecord.schema.fields
    : [];
  const rawAnswers =
    payload.answers && typeof payload.answers === 'object' ? payload.answers : {};
  const visibleAnswers: Record<string, any> = {};
  const visibleFields: any[] = [];

  for (const field of fields) {
    const visible = shouldShowField(field, visibleAnswers);
    if (visible) {
      visibleFields.push(field);
      if (field.dataKey) {
        visibleAnswers[field.dataKey] = rawAnswers[field.dataKey];
      }
    }
  }

  for (const field of visibleFields) {
    if (field.type === 'date' && field.dataKey) {
      const val = visibleAnswers[field.dataKey];
      const check = evaluateDateField(val, field, visibleAnswers, todayIso);
      if (!check.valid) {
        const fieldLabel = isZh
          ? field.labelZh || field.labelEn || field.dataKey
          : field.labelEn || field.labelZh || field.dataKey;
        const msg = isZh ? check.errorZh : check.errorEn;
        throw new Error(`DATE_RULE:${fieldLabel}: ${msg}`);
      }
    }
  }

  // 3. Detect inline applicant_token reuse (non-followup forms) or pre-gate token (followup forms)
  const visibleTokenField = visibleFields.find(
    (f: any) => f.type === 'applicant_token'
  );
  const rawInlineToken = visibleTokenField
    ? visibleAnswers[visibleTokenField.dataKey]
    : undefined;

  const rawIncomingToken = formRecord.is_followup
    ? payload.applicant_token
    : rawInlineToken || payload.applicant_token;

  const normalizedIncomingToken = normalizeApplicantToken(
    rawIncomingToken,
    resolvedCode
  );
  const isReusingExistingToken = Boolean(normalizedIncomingToken);

  let activeToken: string;

  if (isReusingExistingToken) {
    let tokenQuery = supabase
      .from('submissions')
      .select('id')
      .eq('applicant_token', normalizedIncomingToken)
      .eq('event_code', resolvedCode)
      .eq('is_archived', false)
      .eq('is_test', isTest);

    // For lodge forms with a configured name anchor, returning guests must match an active anchor row
    const hasNameAnchor = fields.some((f: any) => f.is_identity_name);
    if (
      formRecord.module_scope === 'lodge' &&
      !formRecord.is_followup &&
      hasNameAnchor
    ) {
      tokenQuery = tokenQuery
        .not('applicant_name', 'is', null)
        .neq('applicant_name', '');
    }

    const { data: existingSubmissions, error: tokenError } =
      await tokenQuery.limit(1);

    if (tokenError || !existingSubmissions || existingSubmissions.length === 0) {
      throw new Error('Invalid or expired access token for this event code.');
    }

    activeToken = normalizedIncomingToken;
  } else {
    if (formRecord.is_followup) {
      throw new Error('Invalid or expired access token for this event code.');
    }
    activeToken = generateNumericToken(resolvedCode);
  }

  // 4. Resolve identity anchors ONLY for first-time initial submissions (never for returning/followup rows)
  let applicantName: string | null = null;
  let applicantPhoneSuffix: string | null = null;

  if (!formRecord.is_followup && !isReusingExistingToken) {
    const nameField = visibleFields.find((f: any) => f.is_identity_name);
    const phoneField = visibleFields.find((f: any) => f.is_identity_phone);

    const rawName = nameField ? visibleAnswers[nameField.dataKey] : null;
    const rawPhone = phoneField ? visibleAnswers[phoneField.dataKey] : null;

    applicantName = canonicalizeApplicantName(rawName) || null;
    applicantPhoneSuffix = canonicalizePhoneSuffix(rawPhone) || null;
  }

  // 5. Atomically initialize operational status_data from status_config
  const statusConfig = normalizeStatusConfig(formRecord.status_config);
  const initialStatusData = buildInitialStatusData(statusConfig, visibleAnswers);

  // 6. Insert submission and return committed response JSONB
  const { data: insertedSubmission, error: insertError } = await supabase
    .from('submissions')
    .insert([
      {
        form_id: formRecord.id,
        event_id: formRecord.event_id || payload.event_id,
        event_code: resolvedCode,
        locale: payload.locale ?? null,
        response: visibleAnswers,
        status_data: initialStatusData,
        applicant_token: activeToken,
        applicant_name: applicantName,
        applicant_phone_suffix: applicantPhoneSuffix,
        is_archived: false,
        is_test: isTest,
      },
    ])
    .select('applicant_token, response')
    .single();

  if (insertError) {
    console.error('Submission error:', insertError);
    throw new Error('Failed to submit form. Please try again.');
  }

  return {
    success: true,
    applicant_token: insertedSubmission?.applicant_token || activeToken,
    response:
      (insertedSubmission?.response as Record<string, any>) || visibleAnswers,
  };
}

export async function getPresignedUploadUrl(
  fileName: string,
  contentType: string,
  isTest: boolean = false
) {
  try {
    const uniqueId = randomUUID();
    const extension = fileName.split('.').pop() || 'file';
    const folder = isTest ? 'submissions/test' : 'submissions/real';
    const objectKey = `${folder}/${uniqueId}.${extension}`;

    const command = new PutObjectCommand({
      Bucket: process.env.S3_BUCKET_NAME!,
      Key: objectKey,
      ContentType: contentType,
    });

    const signedUrl = await getSignedUrl(s3Client, command, { expiresIn: 900 });

    return { success: true, signedUrl, fileKey: objectKey };
  } catch (error: any) {
    console.error('Error generating pre-signed URL:', error);
    return { success: false, error: 'Failed to generate secure upload URL.' };
  }
}

/**
 * Stateless, Zero-PII Application Status Inquiry (Multi-Stay Ready):
 * Step 1: Authenticate via Application Code OR Name + Mobile Suffix-8 (anchor rows only).
 * Step 2: Fetch up to `status_config.historyLimit` newest non-archived stays for that token,
 * selecting ONLY applicant_token, created_at, and status_data (never submissions.response).
 */
export async function inquireApplicantStatus(params: {
  formId: string;
  eventCode: string;
  mode: 'token' | 'identity';
  token?: string;
  name?: string;
  phone?: string;
  isTest?: boolean;
}): Promise<{
  success: boolean;
  applicantToken?: string;
  historyLimit?: number;
  records?: PublicStatusStayRecord[];
  items?: ResolvedPublicStatusItem[];
  errorCode?:
    | 'invalid_token'
    | 'missing_identity'
    | 'not_found'
    | 'multiple_matches'
    | 'disabled';
}> {
  const supabase = getSupabaseAdmin();
  const isTest = Boolean(params.isTest);

  // 1. Fetch form status_config & event code
  const { data: formRecord, error: formError } = await supabase
    .from('forms')
    .select('id, event_id, status_config, schema')
    .eq('id', params.formId)
    .single();

  if (formError || !formRecord) {
    return { success: false, errorCode: 'not_found' };
  }

  const statusConfig = normalizeStatusConfig(formRecord.status_config);
  if (!statusConfig.enabled && !isTest) {
    return { success: false, errorCode: 'disabled' };
  }

  const targetCode = await resolveEventCode(
    supabase,
    formRecord.event_id,
    params.eventCode || formRecord.schema?.interimEventCode || 'MMC'
  );

  // 2. Step 1: Resolve verified applicant_token (Zero-PII)
  let resolvedToken: string | null = null;

  if (params.mode === 'token') {
    const cleanToken = normalizeApplicantToken(params.token, targetCode);
    if (!cleanToken) {
      return { success: false, errorCode: 'invalid_token' };
    }

    const { data: rows, error } = await supabase
      .from('submissions')
      .select('applicant_token')
      .eq('form_id', formRecord.id)
      .eq('event_code', targetCode)
      .eq('applicant_token', cleanToken)
      .eq('is_archived', false)
      .eq('is_test', isTest)
      .limit(1);

    if (error || !rows || rows.length === 0) {
      return { success: false, errorCode: 'invalid_token' };
    }
    resolvedToken = rows[0].applicant_token;
  } else {
    const cleanName = canonicalizeApplicantName(params.name || '');
    const cleanPhone = canonicalizePhoneSuffix(params.phone || '');

    if (!cleanName || !cleanPhone) {
      return { success: false, errorCode: 'missing_identity' };
    }

    const { data: matches, error } = await supabase
      .from('submissions')
      .select('applicant_token')
      .eq('form_id', formRecord.id)
      .eq('event_code', targetCode)
      .eq('applicant_name', cleanName)
      .eq('applicant_phone_suffix', cleanPhone)
      .eq('is_archived', false)
      .eq('is_test', isTest)
      .not('applicant_name', 'is', null)
      .neq('applicant_name', '')
      .not('applicant_phone_suffix', 'is', null)
      .neq('applicant_phone_suffix', '');

    if (error || !matches || matches.length === 0) {
      return { success: false, errorCode: 'not_found' };
    }

    const distinctTokens = Array.from(
      new Set(matches.map((m) => m.applicant_token).filter(Boolean))
    );
    if (distinctTokens.length !== 1 || matches.length > 1) {
      return { success: false, errorCode: 'multiple_matches' };
    }

    resolvedToken = distinctTokens[0] as string;
  }

  if (!resolvedToken) {
    return { success: false, errorCode: 'not_found' };
  }

  // 3. Step 2: Fetch up to `historyLimit` newest stays (strictly ZERO submissions.response)
  const limit = Math.max(1, statusConfig.historyLimit ?? 1);
  const { data: stayRows, error: staysError } = await supabase
    .from('submissions')
    .select('applicant_token, created_at, status_data')
    .eq('form_id', formRecord.id)
    .eq('event_code', targetCode)
    .eq('applicant_token', resolvedToken)
    .eq('is_archived', false)
    .eq('is_test', isTest)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (staysError || !stayRows || stayRows.length === 0) {
    return { success: false, errorCode: 'not_found' };
  }

  const records: PublicStatusStayRecord[] = stayRows.map((row: any) => ({
    createdAt: row.created_at,
    items: resolveApplicantStatusItems(
      statusConfig,
      row.status_data,
      resolvedToken!
    ),
  }));

  return {
    success: true,
    applicantToken: resolvedToken,
    historyLimit: limit,
    records,
    items: records[0]?.items || [],
  };
}