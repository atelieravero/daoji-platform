// app/admin/(dashboard)/forms/actions.ts
'use server';

import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';
import { requirePermission, resolveFormModuleScope } from '@/lib/auth-guards';
import { revalidatePath } from 'next/cache';

const getSupabaseAdmin = () => createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

/**
 * Fetches general-scope forms with linked event details, submission counts, and unprocessed flags.
 * Strictly excludes module_scope = 'lodge'.
 */
export async function getForms() {
  await requirePermission('submissions:view_test');
  const supabase = getSupabaseAdmin();

  const { data, error } = await supabase
    .from('forms')
    .select('*, events:events!forms_event_id_fkey(id, title_zh, title_en, code, short_id, status), submissions(is_test, is_processed)')
    .eq('module_scope', 'general')
    .order('created_at', { ascending: false });

  if (error) {
    const { data: fallbackForms, error: fallbackError } = await supabase
      .from('forms')
      .select('*, submissions(is_test, is_processed)')
      .eq('module_scope', 'general')
      .order('created_at', { ascending: false });

    if (fallbackError) throw new Error(fallbackError.message);

    const eventIds = (fallbackForms || []).map((f: any) => f.event_id).filter(Boolean);
    let eventsMap: Record<string, any> = {};

    if (eventIds.length > 0) {
      const { data: eventsList } = await supabase
        .from('events')
        .select('id, title_zh, title_en, code, short_id, status')
        .in('id', eventIds);

      (eventsList || []).forEach((e: any) => {
        eventsMap[e.id] = e;
      });
    }

    return (fallbackForms || []).map((form: any) => {
      const subs = form.submissions || [];
      const testCount = subs.filter((s: any) => s.is_test).length;
      const realCount = subs.filter((s: any) => !s.is_test).length;
      const unprocessedRealCount = subs.filter((s: any) => !s.is_test && !s.is_processed).length;
      const unprocessedTotalCount = subs.filter((s: any) => !s.is_processed).length;
      const hasUnprocessed = realCount > 0 ? unprocessedRealCount > 0 : unprocessedTotalCount > 0;

      return {
        ...form,
        events: form.event_id ? eventsMap[form.event_id] || null : null,
        real_count: realCount,
        test_count: testCount,
        unprocessed_count: realCount > 0 ? unprocessedRealCount : unprocessedTotalCount,
        has_unprocessed: hasUnprocessed,
      };
    });
  }

  return (data || []).map((form: any) => {
    const subs = form.submissions || [];
    const testCount = subs.filter((s: any) => s.is_test).length;
    const realCount = subs.filter((s: any) => !s.is_test).length;
    const unprocessedRealCount = subs.filter((s: any) => !s.is_test && !s.is_processed).length;
    const unprocessedTotalCount = subs.filter((s: any) => !s.is_processed).length;
    const hasUnprocessed = realCount > 0 ? unprocessedRealCount > 0 : unprocessedTotalCount > 0;

    return {
      ...form,
      real_count: realCount,
      test_count: testCount,
      unprocessed_count: realCount > 0 ? unprocessedRealCount : unprocessedTotalCount,
      has_unprocessed: hasUnprocessed,
    };
  });
}

async function assertGeneralFormOnly(formId: string) {
  const scope = await resolveFormModuleScope(formId);
  if (!scope) throw new Error('Form not found.');
  if (scope === 'lodge') {
    throw new Error('Forbidden: Lodge forms are isolated and must be managed inside /admin/lodge.');
  }
}

export async function deleteForm(id: string) {
  await requirePermission('forms:delete');
  await assertGeneralFormOnly(id);
  const supabase = await createClient();

  const { data: form, error: fetchError } = await supabase
    .from('forms')
    .select('status')
    .eq('id', id)
    .single();

  if (fetchError || !form) throw new Error('Form not found.');
  if (form.status !== 'draft') {
    throw new Error('Action blocked: Only draft forms can be deleted. Close the form instead.');
  }

  const { count, error: countError } = await supabase
    .from('submissions')
    .select('*', { count: 'exact', head: true })
    .eq('form_id', id);

  if (countError) throw new Error('Failed to verify form data.');
  if (count && count > 0) {
    throw new Error('Action blocked: Cannot delete a form that has existing submissions. Please clear the submissions first.');
  }

  const { error: deleteError } = await supabase
    .from('forms')
    .delete()
    .eq('id', id);

  if (deleteError) throw new Error('Failed to delete form from database.');

  revalidatePath('/admin/forms');
  revalidatePath('/admin/logs');
}

export async function updateFormStatus(id: string, newStatus: string) {
  await requirePermission('forms:update_status');
  await assertGeneralFormOnly(id);
  const supabase = await createClient();

  const { error: updateError } = await supabase
    .from('forms')
    .update({ status: newStatus })
    .eq('id', id);

  if (updateError) throw new Error('Failed to update form status.');

  revalidatePath('/admin/forms');
  revalidatePath('/admin/events');
  revalidatePath('/admin/logs');
  revalidatePath('/[locale]/events', 'page');
  revalidatePath('/zh/events');
  revalidatePath('/en/events');
}

export async function duplicateForm(id: string) {
  await requirePermission('forms:create');
  await assertGeneralFormOnly(id);
  const supabase = await createClient();

  const { data: original, error: fetchError } = await supabase
    .from('forms')
    .select('*')
    .eq('id', id)
    .single();

  if (fetchError || !original) throw new Error('Form not found for duplication.');

  const originalSchema =
    original.schema && typeof original.schema === 'object' && !Array.isArray(original.schema)
      ? (original.schema as Record<string, any>)
      : {};

  const uniqueSlug = original.slug
    ? `${original.slug}-copy-${Date.now().toString().slice(-4)}`
    : `form-${Date.now()}`;

  const duplicatedPayload = {
    event_id: original.event_id,
    slug: uniqueSlug,
    title: `${original.title} (Copy)`,
    is_followup: original.is_followup,
    module_scope: 'general',
    status: 'draft',
    schema: {
      ...originalSchema,
      titleEn: originalSchema.titleEn ? `${originalSchema.titleEn} (Copy)` : '',
      titleZh: originalSchema.titleZh ? `${originalSchema.titleZh} (複製)` : '',
    },
  };

  const { data: inserted, error: insertError } = await supabase
    .from('forms')
    .insert([duplicatedPayload])
    .select('id')
    .single();

  if (insertError || !inserted) {
    console.error('Insert error during duplication:', insertError);
    throw new Error(insertError?.message || 'Failed to duplicate form.');
  }

  revalidatePath('/admin/forms');
  revalidatePath('/admin/logs');
  return inserted.id;
}