// app/admin/(dashboard)/content/actions.ts
'use server';

import { createClient } from '@/lib/supabase/server';
import { hasPermission, Role } from '@/lib/permissions';
import { revalidatePath } from 'next/cache';
import { isReservedSlug, sanitizeSlug } from '@/lib/slug';
import {
  fetchAndParseWeChatArticle,
  ParsedWeChatArticle,
} from '@/lib/wechat-parser';

export type ContentType = 'page' | 'news' | 'teaching';
export type ContentStatus = 'draft' | 'published' | 'unlisted' | 'archived';
export type ArticleResourceRelation = 'source_audio' | 'source_video' | 'related';

export interface AttachedEventSummary {
  id: string;
  short_id: string;
  slug: string | null;
  code: string | null;
  title_zh: string;
  title_en: string | null;
  status: string;
}

export interface AttachedResourceSummary {
  id: string;
  short_id: string;
  slug: string | null;
  source_type: 'asset' | 'youtube' | 'article' | 'external_link';
  title_zh: string;
  title_en: string | null;
  duration_seconds: number | null;
  recorded_at: string | null;
  status: string;
  relation_type: ArticleResourceRelation;
  start_seconds: number | null;
}

export interface LinkedResourceInput {
  resource_id: string;
  relation_type: ArticleResourceRelation;
  start_seconds: number | null;
}

export interface ContentPageRecord {
  id: string;
  short_id: string;
  slug: string | null;
  type: ContentType;
  title_zh: string;
  title_en: string | null;
  summary_zh: string | null;
  summary_en: string | null;
  body_zh: string;
  body_en: string | null;
  cover_asset_id: string | null;
  cover_original_asset_id: string | null;
  is_pinned_in_feed: boolean;
  is_standalone: boolean;
  external_source_key?: string | null;
  status: ContentStatus;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  // Joined relations
  cover_asset?: { file_url: string } | null;
  cover_original_asset?: { file_url: string } | null;
  event_articles?: {
    event_id: string;
    sort_order: number;
    events: AttachedEventSummary | null;
  }[];
  article_resources?: {
    resource_id: string;
    relation_type: ArticleResourceRelation;
    start_seconds: number | null;
    sort_order: number;
    resource: Omit<AttachedResourceSummary, 'relation_type' | 'start_seconds'> | null;
  }[];
}

export interface ContentPermissions {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
}

async function getAuthenticatedUserAndRoles() {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return { user: null, roles: [] as Role[], supabase };
  }

  const { data: member } = await supabase
    .from('team_members')
    .select('roles, status')
    .eq('id', user.id)
    .single();

  if (!member || member.status !== 'active') {
    return { user: null, roles: [] as Role[], supabase };
  }

  return { user, roles: (member.roles || []) as Role[], supabase };
}

export async function getContentPermissionsAction(): Promise<ContentPermissions> {
  const { user, roles } = await getAuthenticatedUserAndRoles();
  if (!user) {
    return {
      canView: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canPublish: false,
    };
  }

  return {
    canView: hasPermission(roles, 'articles:view'),
    canCreate: hasPermission(roles, 'articles:create'),
    canEdit: hasPermission(roles, 'articles:edit'),
    canDelete: hasPermission(roles, 'articles:delete'),
    canPublish: hasPermission(roles, 'articles:publish'),
  };
}

export async function listContentPagesAction(params?: {
  type?: string;
  status?: string;
  search?: string;
  offset?: number;
  limit?: number;
}): Promise<{ data: ContentPageRecord[]; total: number; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'articles:view')) {
    return { data: [], total: 0, error: 'Permission denied.' };
  }

  const {
    type = 'all',
    status = 'all',
    search = '',
    offset = 0,
    limit = 50,
  } = params || {};

  let query = supabase
    .from('content_pages')
    .select(
      `
      *,
      cover_asset:assets!cover_asset_id(file_url),
      cover_original_asset:assets!cover_original_asset_id(file_url),
      event_articles(event_id, sort_order, events(id, short_id, slug, code, title_zh, title_en, status))
    `,
      { count: 'exact' }
    );

  if (type !== 'all') {
    query = query.eq('type', type);
  }

  if (status !== 'all') {
    query = query.eq('status', status);
  }

  if (search.trim()) {
    const q = search.trim();
    query = query.or(
      `title_zh.ilike.%${q}%,title_en.ilike.%${q}%,slug.ilike.%${q}%,short_id.ilike.%${q}%`
    );
  }

  query = query
    .order('is_pinned_in_feed', { ascending: false })
    .order('updated_at', { ascending: false })
    .range(offset, offset + limit - 1);

  const { data, count, error } = await query;
  if (error) return { data: [], total: 0, error: error.message };

  return { data: (data as ContentPageRecord[]) || [], total: count || 0 };
}

export async function getContentPageAction(
  id: string
): Promise<{ data?: ContentPageRecord; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'articles:view')) {
    return { error: 'Permission denied.' };
  }

  const { data, error } = await supabase
    .from('content_pages')
    .select(
      `
      *,
      cover_asset:assets!cover_asset_id(file_url),
      cover_original_asset:assets!cover_original_asset_id(file_url),
      event_articles(event_id, sort_order, events(id, short_id, slug, code, title_zh, title_en, status)),
      article_resources(
        resource_id,
        relation_type,
        start_seconds,
        sort_order,
        resource:resources(id, short_id, slug, source_type, title_zh, title_en, duration_seconds, recorded_at, status)
      )
    `
    )
    .eq('id', id)
    .single();

  if (error || !data) {
    return { error: error?.message || 'Content record not found.' };
  }
  return { data: data as unknown as ContentPageRecord };
}

export async function searchResourcesForArticleAction(
  search = ''
): Promise<Omit<AttachedResourceSummary, 'relation_type' | 'start_seconds'>[]> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'articles:view')) return [];

  let query = supabase
    .from('resources')
    .select(
      'id, short_id, slug, source_type, title_zh, title_en, duration_seconds, recorded_at, status'
    )
    .in('source_type', ['asset', 'youtube'])
    .neq('status', 'archived')
    .order('recorded_at', { ascending: false, nullsFirst: false })
    .limit(40);

  if (search.trim()) {
    const q = search.trim();
    query = query.or(
      `title_zh.ilike.%${q}%,title_en.ilike.%${q}%,short_id.ilike.%${q}%`
    );
  }

  const { data } = await query;
  return (data as any[]) || [];
}

export async function importWeChatUrlAction(
  url: string
): Promise<{ success: boolean; data?: ParsedWeChatArticle; error?: string }> {
  const { user, roles } = await getAuthenticatedUserAndRoles();
  if (
    !user ||
    (!hasPermission(roles, 'articles:create') &&
      !hasPermission(roles, 'articles:edit'))
  ) {
    return { success: false, error: 'Permission denied.' };
  }

  try {
    const parsed = await fetchAndParseWeChatArticle(url);
    return { success: true, data: parsed };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Failed to fetch and parse WeChat article.',
    };
  }
}

function revalidateContentRoutes(
  record?: { short_id?: string | null; slug?: string | null } | null
) {
  revalidatePath('/admin/content');
  revalidatePath('/admin/resources');
  revalidatePath('/[locale]/news', 'page');
  revalidatePath('/[locale]/resources', 'page');
  revalidatePath('/[locale]/events', 'page');

  const keys = [record?.short_id, record?.slug].filter(Boolean) as string[];
  for (const key of keys) {
    for (const loc of ['zh', 'en']) {
      revalidatePath(`/${loc}/news/${key}`);
      revalidatePath(`/${loc}/teaching/${key}`);
      revalidatePath(`/${loc}/post/${key}`);
      revalidatePath(`/${loc}/${key}`);
    }
  }
}

export async function saveContentPageAction(
  pageData: Partial<ContentPageRecord>,
  linkedEventIds?: string[],
  linkedResources?: LinkedResourceInput[]
): Promise<{ success: boolean; data?: ContentPageRecord; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  const isUpdate = Boolean(pageData.id);
  const requiredPerm = isUpdate ? 'articles:edit' : 'articles:create';

  if (!user || !hasPermission(roles, requiredPerm)) {
    return { success: false, error: 'Permission denied to save content.' };
  }

  if (!pageData.title_zh?.trim()) {
    return { success: false, error: 'Chinese title (中文標題) is required.' };
  }

  const slug = pageData.slug?.trim()
    ? sanitizeSlug(pageData.slug.trim()).replace(/^-|-$/g, '')
    : null;
  if (slug && isReservedSlug(slug)) {
    return {
      success: false,
      error: `"${slug}" is a system-reserved path and cannot be used as a URL slug.`,
    };
  }

  const contentType: ContentType =
    pageData.type === 'page' || pageData.type === 'teaching'
      ? pageData.type
      : 'news';
  let desiredStatus: ContentStatus = pageData.status || 'draft';

  const canPublish = hasPermission(roles, 'articles:publish');
  if (!canPublish && desiredStatus !== 'draft') {
    if (isUpdate && pageData.id) {
      const { data: existing } = await supabase
        .from('content_pages')
        .select('status')
        .eq('id', pageData.id)
        .single();
      desiredStatus = (existing?.status as ContentStatus) || 'draft';
    } else {
      desiredStatus = 'draft';
    }
  }

  const publishedAt =
    pageData.published_at !== undefined &&
    pageData.published_at !== null &&
    pageData.published_at !== ''
      ? pageData.published_at
      : desiredStatus === 'published'
        ? new Date().toISOString()
        : null;

  try {
    const payload = {
      type: contentType,
      title_zh: pageData.title_zh.trim(),
      title_en: pageData.title_en?.trim() || null,
      summary_zh: pageData.summary_zh?.trim() || null,
      summary_en: pageData.summary_en?.trim() || null,
      body_zh: pageData.body_zh || '',
      body_en: pageData.body_en || null,
      cover_asset_id: pageData.cover_asset_id || null,
      cover_original_asset_id:
        pageData.cover_original_asset_id || pageData.cover_asset_id || null,
      is_pinned_in_feed:
        contentType === 'news' ? Boolean(pageData.is_pinned_in_feed) : false,
      is_standalone: Boolean(pageData.is_standalone),
      status: desiredStatus,
      published_at: publishedAt,
      slug: slug || null,
      updated_at: new Date().toISOString(),
    };

    let res;
    if (isUpdate && pageData.id) {
      res = await supabase
        .from('content_pages')
        .update(payload)
        .eq('id', pageData.id)
        .select()
        .single();
    } else {
      res = await supabase
        .from('content_pages')
        .insert(payload)
        .select()
        .single();
    }

    if (res.error) {
      if (res.error.code === '23505' && res.error.message.includes('slug')) {
        return {
          success: false,
          error: 'This URL slug is already in use by another content record.',
        };
      }
      throw res.error;
    }

    const savedId = res.data.id as string;

    // Sync event_articles (News only)
    if (contentType !== 'news') {
      await supabase.from('event_articles').delete().eq('article_id', savedId);
    } else if (Array.isArray(linkedEventIds)) {
      await supabase.from('event_articles').delete().eq('article_id', savedId);
      const uniqueIds = Array.from(new Set(linkedEventIds.filter(Boolean)));
      if (uniqueIds.length > 0) {
        const junctionRows = uniqueIds.map((eventId, idx) => ({
          event_id: eventId,
          article_id: savedId,
          sort_order: idx,
        }));
        const { error: junctionErr } = await supabase
          .from('event_articles')
          .insert(junctionRows);
        if (junctionErr) throw junctionErr;
      }
    }

    // Sync article_resources (Teaching only)
    if (contentType !== 'teaching') {
      await supabase.from('article_resources').delete().eq('article_id', savedId);
    } else if (Array.isArray(linkedResources)) {
      await supabase.from('article_resources').delete().eq('article_id', savedId);
      const seen = new Set<string>();
      const deduped = linkedResources.filter((r) => {
        if (!r.resource_id || seen.has(r.resource_id)) return false;
        seen.add(r.resource_id);
        return true;
      });
      if (deduped.length > 0) {
        const rows = deduped.map((r, idx) => ({
          article_id: savedId,
          resource_id: r.resource_id,
          relation_type: r.relation_type || 'source_audio',
          start_seconds:
            typeof r.start_seconds === 'number' && r.start_seconds >= 0
              ? Math.round(r.start_seconds)
              : null,
          sort_order: idx,
        }));
        const { error: resLinkErr } = await supabase
          .from('article_resources')
          .insert(rows);
        if (resLinkErr) throw resLinkErr;
      }
    }

    const fullRecord = await getContentPageAction(savedId);
    revalidateContentRoutes(fullRecord.data || res.data);

    return {
      success: true,
      data: fullRecord.data || (res.data as ContentPageRecord),
    };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to save content.' };
  }
}

export async function updateContentStatusAction(
  id: string,
  newStatus: ContentStatus
): Promise<{ success: boolean; data?: ContentPageRecord; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'articles:publish')) {
    return {
      success: false,
      error: 'Permission denied to change publication status.',
    };
  }

  try {
    const { data: existing, error: fetchErr } = await supabase
      .from('content_pages')
      .select('published_at, short_id, slug')
      .eq('id', id)
      .single();

    if (fetchErr || !existing) {
      return { success: false, error: 'Content record not found.' };
    }

    const publishedAt =
      newStatus === 'published' && !existing.published_at
        ? new Date().toISOString()
        : existing.published_at;

    const { error } = await supabase
      .from('content_pages')
      .update({
        status: newStatus,
        published_at: publishedAt,
        updated_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) throw error;

    const updated = await getContentPageAction(id);
    revalidateContentRoutes(updated.data || existing);
    return { success: true, data: updated.data };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to update status.' };
  }
}

export async function deleteContentPageAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'articles:delete')) {
    return {
      success: false,
      error: 'Permission denied: You cannot delete content records.',
    };
  }

  try {
    const { error } = await supabase.from('content_pages').delete().eq('id', id);
    if (error) throw error;

    revalidateContentRoutes();
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to delete content.' };
  }
}