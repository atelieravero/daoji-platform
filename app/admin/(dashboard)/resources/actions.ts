// app/admin/(dashboard)/resources/actions.ts
'use server';

import { createClient } from '@/lib/supabase/server';
import { hasPermission, Role } from '@/lib/permissions';
import { revalidatePath } from 'next/cache';
import { isReservedSlug, sanitizeSlug } from '@/lib/slug';
import { extractYouTubeId } from '@/lib/media-utils';
import { toTraditionalHK } from '@/lib/s2hk';

export type ResourceSourceType = 'asset' | 'youtube' | 'article' | 'external_link';
export type ResourceStatus = 'draft' | 'published' | 'unlisted' | 'archived';
export type CollectionType = 'audio_playlist' | 'video_playlist' | 'article_series';

export interface ResourcePermissions {
  canView: boolean;
  canCreate: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
  canUploadAssets: boolean;
}

export interface AdminPillarTag {
  id: string;
  short_id: string;
  slug: string;
  name_zh: string;
  name_en: string | null;
  color: string;
}

export interface AdminResourceRecord {
  id: string;
  short_id: string;
  slug: string | null;
  source_type: ResourceSourceType;
  target_asset_id: string | null;
  target_page_id: string | null;
  external_url: string | null;
  title_zh: string;
  title_en: string | null;
  description_zh: string | null;
  description_en: string | null;
  author_speaker_zh: string | null;
  author_speaker_en: string | null;
  cover_asset_id: string | null;
  duration_seconds: number | null;
  recorded_at: string | null;
  external_source_key: string | null;
  media_meta: Record<string, any>;
  is_featured: boolean;
  status: ResourceStatus;
  created_at: string;
  updated_at: string;
  target_asset?: {
    id: string;
    file_url: string;
    file_name: string;
    mime_type: string;
    file_size_bytes: number;
  } | null;
  cover_asset?: {
    id: string;
    file_url: string;
    file_name: string;
  } | null;
  tag_ids: string[];
  linked_articles: {
    id: string;
    short_id: string;
    slug: string | null;
    title_zh: string;
    relation_type: string;
    start_seconds: number | null;
  }[];
}

export interface AdminCollectionItemEntry {
  id: string;
  sort_order: number;
  resource_id: string | null;
  article_id: string | null;
  title_zh: string;
  title_en: string | null;
  subtitle?: string | null;
  short_id: string;
}

export interface AdminCollectionRecord {
  id: string;
  short_id: string;
  slug: string | null;
  collection_type: CollectionType;
  title_zh: string;
  title_en: string | null;
  description_zh: string | null;
  description_en: string | null;
  cover_asset_id: string | null;
  is_featured: boolean;
  status: ResourceStatus;
  created_at: string;
  updated_at: string;
  tag_ids: string[];
  items: AdminCollectionItemEntry[];
}

export interface PickerArticleOption {
  id: string;
  short_id: string;
  slug: string | null;
  title_zh: string;
  title_en: string | null;
  published_at: string | null;
  status: string;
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

function revalidateLibraryPaths() {
  revalidatePath('/admin/resources');
  revalidatePath('/admin/collections');
  revalidatePath('/admin/logs');
  revalidatePath('/zh/resources');
  revalidatePath('/en/resources');
  revalidatePath('/[locale]/resources', 'page');
  revalidatePath('/[locale]/teaching/[id_or_slug]', 'page');
}

export async function getResourcePermissionsAction(): Promise<ResourcePermissions> {
  const { user, roles } = await getAuthenticatedUserAndRoles();
  if (!user) {
    return {
      canView: false,
      canCreate: false,
      canEdit: false,
      canDelete: false,
      canPublish: false,
      canUploadAssets: false,
    };
  }
  return {
    canView: hasPermission(roles, 'resources:view'),
    canCreate: hasPermission(roles, 'resources:create'),
    canEdit: hasPermission(roles, 'resources:edit'),
    canDelete: hasPermission(roles, 'resources:delete'),
    canPublish: hasPermission(roles, 'resources:publish'),
    canUploadAssets: hasPermission(roles, 'assets:upload'),
  };
}

export async function getAdminResourcesWorkspaceDataAction(): Promise<{
  pillarTags: AdminPillarTag[];
  resources: AdminResourceRecord[];
  collections: AdminCollectionRecord[];
  error?: string;
}> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'resources:view')) {
    return { pillarTags: [], resources: [], collections: [], error: 'Permission denied.' };
  }

  const [
    tagsRes,
    taggablesRes,
    resourcesRes,
    articleLinksRes,
    collectionsRes,
    collectionItemsRes,
  ] = await Promise.all([
    supabase
      .from('tags')
      .select('id, short_id, slug, name_zh, name_en, color')
      .eq('is_pillar', true)
      .order('name_zh', { ascending: true }),
    supabase
      .from('taggables')
      .select('tag_id, taggable_id, taggable_type')
      .in('taggable_type', ['resource', 'collection']),
    supabase
      .from('resources')
      .select(
        `
        *,
        target_asset:assets!target_asset_id(id, file_url, file_name, mime_type, file_size_bytes),
        cover_asset:assets!cover_asset_id(id, file_url, file_name)
      `
      )
      .order('recorded_at', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .limit(1000),
    supabase
      .from('article_resources')
      .select(
        `
        resource_id,
        relation_type,
        start_seconds,
        sort_order,
        article:content_pages(id, short_id, slug, title_zh)
      `
      )
      .order('sort_order', { ascending: true }),
    supabase
      .from('collections')
      .select('*')
      .order('is_featured', { ascending: false })
      .order('created_at', { ascending: false }),
    supabase
      .from('collection_items')
      .select(
        `
        id,
        collection_id,
        sort_order,
        resource_id,
        article_id,
        resource:resources(id, short_id, title_zh, title_en, recorded_at, source_type),
        article:content_pages(id, short_id, title_zh, title_en, published_at)
      `
      )
      .order('sort_order', { ascending: true }),
  ]);

  const tagsByEntity = new Map<string, string[]>();
  for (const row of taggablesRes.data || []) {
    const key = `${row.taggable_type}:${row.taggable_id}`;
    if (!tagsByEntity.has(key)) tagsByEntity.set(key, []);
    tagsByEntity.get(key)!.push(row.tag_id);
  }

  const articlesByResource = new Map<string, AdminResourceRecord['linked_articles']>();
  for (const row of (articleLinksRes.data as any[]) || []) {
    if (!row.article) continue;
    if (!articlesByResource.has(row.resource_id)) {
      articlesByResource.set(row.resource_id, []);
    }
    articlesByResource.get(row.resource_id)!.push({
      id: row.article.id,
      short_id: row.article.short_id,
      slug: row.article.slug,
      title_zh: row.article.title_zh,
      relation_type: row.relation_type,
      start_seconds: row.start_seconds ?? null,
    });
  }

  const resources: AdminResourceRecord[] = ((resourcesRes.data as any[]) || []).map((r) => ({
    ...r,
    media_meta: r.media_meta || {},
    tag_ids: tagsByEntity.get(`resource:${r.id}`) || [],
    linked_articles: articlesByResource.get(r.id) || [],
  }));

  const itemsByCollection = new Map<string, AdminCollectionItemEntry[]>();
  for (const row of (collectionItemsRes.data as any[]) || []) {
    if (!itemsByCollection.has(row.collection_id)) {
      itemsByCollection.set(row.collection_id, []);
    }
    if (row.resource) {
      itemsByCollection.get(row.collection_id)!.push({
        id: row.id,
        sort_order: row.sort_order,
        resource_id: row.resource_id,
        article_id: null,
        short_id: row.resource.short_id,
        title_zh: row.resource.title_zh,
        title_en: row.resource.title_en,
        subtitle: row.resource.recorded_at
          ? String(row.resource.recorded_at).slice(0, 10)
          : row.resource.source_type,
      });
    } else if (row.article) {
      itemsByCollection.get(row.collection_id)!.push({
        id: row.id,
        sort_order: row.sort_order,
        resource_id: null,
        article_id: row.article_id,
        short_id: row.article.short_id,
        title_zh: row.article.title_zh,
        title_en: row.article.title_en,
        subtitle: row.article.published_at
          ? String(row.article.published_at).slice(0, 10)
          : null,
      });
    }
  }

  const collections: AdminCollectionRecord[] = ((collectionsRes.data as any[]) || []).map((c) => ({
    ...c,
    tag_ids: tagsByEntity.get(`collection:${c.id}`) || [],
    items: itemsByCollection.get(c.id) || [],
  }));

  return {
    pillarTags: (tagsRes.data as AdminPillarTag[]) || [],
    resources,
    collections,
  };
}

export async function saveResourceAction(input: {
  id?: string;
  source_type: ResourceSourceType;
  target_asset_id?: string | null;
  external_url?: string | null;
  title_zh: string;
  title_en?: string | null;
  description_zh?: string | null;
  description_en?: string | null;
  author_speaker_zh?: string | null;
  author_speaker_en?: string | null;
  cover_asset_id?: string | null;
  duration_seconds?: number | null;
  recorded_at?: string | null;
  media_meta?: Record<string, any>;
  is_featured?: boolean;
  slug?: string | null;
  status: ResourceStatus;
  tag_ids?: string[];
}): Promise<{ success: boolean; id?: string; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  const isUpdate = Boolean(input.id);
  const reqPerm = isUpdate ? 'resources:edit' : 'resources:create';

  if (!user || !hasPermission(roles, reqPerm)) {
    return { success: false, error: 'Permission denied.' };
  }

  if (!input.title_zh?.trim()) {
    return { success: false, error: 'Chinese title (中文標題) is required.' };
  }

  const cleanSlug = input.slug?.trim()
    ? sanitizeSlug(input.slug.trim()).replace(/^-|-$/g, '')
    : null;
  if (cleanSlug && isReservedSlug(cleanSlug)) {
    return { success: false, error: `"${cleanSlug}" is a reserved system slug.` };
  }

  let status: ResourceStatus = input.status || 'draft';
  if (!hasPermission(roles, 'resources:publish') && status !== 'draft') {
    status = 'draft';
  }

  const mediaMeta: Record<string, any> = { ...(input.media_meta || {}) };
  if (input.source_type === 'youtube' && input.external_url) {
    const ytId = extractYouTubeId(input.external_url, mediaMeta);
    if (ytId) {
      mediaMeta.youtube_id = ytId;
      if (!mediaMeta.thumbnail_url) {
        mediaMeta.thumbnail_url = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
      }
    }
  }

  const recordedAt = input.recorded_at?.trim()
    ? input.recorded_at.trim().length === 10
      ? `${input.recorded_at.trim()}T00:00:00Z`
      : input.recorded_at.trim()
    : null;

  const payload = {
    source_type: input.source_type,
    target_asset_id: input.source_type === 'asset' ? input.target_asset_id || null : null,
    external_url:
      input.source_type === 'youtube' || input.source_type === 'external_link'
        ? input.external_url?.trim() || null
        : null,
    title_zh: input.title_zh.trim(),
    title_en: input.title_en?.trim() || null,
    description_zh: input.description_zh?.trim() || null,
    description_en: input.description_en?.trim() || null,
    author_speaker_zh: input.author_speaker_zh?.trim() || null,
    author_speaker_en: input.author_speaker_en?.trim() || null,
    cover_asset_id: input.cover_asset_id || null,
    duration_seconds:
      typeof input.duration_seconds === 'number' && Number.isFinite(input.duration_seconds)
        ? Math.max(0, Math.round(input.duration_seconds))
        : null,
    recorded_at: recordedAt,
    media_meta: mediaMeta,
    is_featured: Boolean(input.is_featured),
    slug: cleanSlug || null,
    status,
    updated_at: new Date().toISOString(),
  };

  try {
    let savedId: string;
    if (isUpdate && input.id) {
      const { data, error } = await supabase
        .from('resources')
        .update(payload)
        .eq('id', input.id)
        .select('id')
        .single();
      if (error) throw error;
      savedId = data.id;
    } else {
      const { data, error } = await supabase
        .from('resources')
        .insert(payload)
        .select('id')
        .single();
      if (error) throw error;
      savedId = data.id;
    }

    if (Array.isArray(input.tag_ids)) {
      await supabase
        .from('taggables')
        .delete()
        .eq('taggable_id', savedId)
        .eq('taggable_type', 'resource');

      const uniqueTagIds = Array.from(new Set(input.tag_ids.filter(Boolean)));
      if (uniqueTagIds.length > 0) {
        const { error: tagErr } = await supabase.from('taggables').insert(
          uniqueTagIds.map((tagId) => ({
            tag_id: tagId,
            taggable_id: savedId,
            taggable_type: 'resource',
          }))
        );
        if (tagErr) throw tagErr;
      }
    }

    revalidateLibraryPaths();
    return { success: true, id: savedId };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to save resource.' };
  }
}

export async function updateResourceStatusAction(
  id: string,
  status: ResourceStatus
): Promise<{ success: boolean; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'resources:publish')) {
    return { success: false, error: 'Permission denied.' };
  }

  const { error } = await supabase
    .from('resources')
    .update({ status, updated_at: new Date().toISOString() })
    .eq('id', id);

  if (error) return { success: false, error: error.message };
  revalidateLibraryPaths();
  return { success: true };
}

export async function deleteResourceAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'resources:delete')) {
    return { success: false, error: 'Permission denied.' };
  }

  const { error } = await supabase.from('resources').delete().eq('id', id);
  if (error) return { success: false, error: error.message };
  revalidateLibraryPaths();
  return { success: true };
}

export async function saveCollectionAction(input: {
  id?: string;
  collection_type: CollectionType;
  title_zh: string;
  title_en?: string | null;
  description_zh?: string | null;
  description_en?: string | null;
  slug?: string | null;
  is_featured?: boolean;
  status: ResourceStatus;
  tag_ids?: string[];
  ordered_target_ids?: string[];
}): Promise<{ success: boolean; id?: string; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  const isUpdate = Boolean(input.id);
  const reqPerm = isUpdate ? 'resources:edit' : 'resources:create';

  if (!user || !hasPermission(roles, reqPerm)) {
    return { success: false, error: 'Permission denied.' };
  }

  if (!input.title_zh?.trim()) {
    return { success: false, error: 'Chinese title (中文標題) is required.' };
  }

  const cleanSlug = input.slug?.trim()
    ? sanitizeSlug(input.slug.trim()).replace(/^-|-$/g, '')
    : null;
  if (cleanSlug && isReservedSlug(cleanSlug)) {
    return { success: false, error: `"${cleanSlug}" is a reserved system slug.` };
  }

  let status: ResourceStatus = input.status || 'draft';
  if (!hasPermission(roles, 'resources:publish') && status !== 'draft') {
    status = 'draft';
  }

  const payload = {
    collection_type: input.collection_type,
    title_zh: input.title_zh.trim(),
    title_en: input.title_en?.trim() || null,
    description_zh: input.description_zh?.trim() || null,
    description_en: input.description_en?.trim() || null,
    slug: cleanSlug || null,
    is_featured: Boolean(input.is_featured),
    status,
    updated_at: new Date().toISOString(),
  };

  try {
    let collectionId: string;
    if (isUpdate && input.id) {
      const { data, error } = await supabase
        .from('collections')
        .update(payload)
        .eq('id', input.id)
        .select('id')
        .single();
      if (error) throw error;
      collectionId = data.id;
    } else {
      const { data, error } = await supabase
        .from('collections')
        .insert(payload)
        .select('id')
        .single();
      if (error) throw error;
      collectionId = data.id;
    }

    if (Array.isArray(input.tag_ids)) {
      await supabase
        .from('taggables')
        .delete()
        .eq('taggable_id', collectionId)
        .eq('taggable_type', 'collection');
      const uniqueTags = Array.from(new Set(input.tag_ids.filter(Boolean)));
      if (uniqueTags.length > 0) {
        const { error: tagErr } = await supabase.from('taggables').insert(
          uniqueTags.map((tagId) => ({
            tag_id: tagId,
            taggable_id: collectionId,
            taggable_type: 'collection',
          }))
        );
        if (tagErr) throw tagErr;
      }
    }

    if (Array.isArray(input.ordered_target_ids)) {
      await supabase
        .from('collection_items')
        .delete()
        .eq('collection_id', collectionId);

      const uniqueTargets = Array.from(new Set(input.ordered_target_ids.filter(Boolean)));
      if (uniqueTargets.length > 0) {
        const isArticleSeries = input.collection_type === 'article_series';
        const rows = uniqueTargets.map((targetId, idx) => ({
          collection_id: collectionId,
          resource_id: isArticleSeries ? null : targetId,
          article_id: isArticleSeries ? targetId : null,
          sort_order: idx,
        }));
        const { error: itemsErr } = await supabase
          .from('collection_items')
          .insert(rows);
        if (itemsErr) throw itemsErr;
      }
    }

    revalidateLibraryPaths();
    return { success: true, id: collectionId };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed to save collection.' };
  }
}

export async function deleteCollectionAction(
  id: string
): Promise<{ success: boolean; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'resources:delete')) {
    return { success: false, error: 'Permission denied.' };
  }

  const { error } = await supabase.from('collections').delete().eq('id', id);
  if (error) return { success: false, error: error.message };
  revalidateLibraryPaths();
  return { success: true };
}

export async function searchTeachingsForCollectionAction(
  search = ''
): Promise<PickerArticleOption[]> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'resources:view')) return [];

  let query = supabase
    .from('content_pages')
    .select('id, short_id, slug, title_zh, title_en, published_at, status')
    .eq('type', 'teaching')
    .neq('status', 'archived')
    .order('published_at', { ascending: false, nullsFirst: false })
    .limit(40);

  if (search.trim()) {
    const q = search.trim();
    query = query.or(`title_zh.ilike.%${q}%,title_en.ilike.%${q}%,short_id.ilike.%${q}%`);
  }

  const { data } = await query;
  return (data as PickerArticleOption[]) || [];
}

/**
 * Parses `+`-delimited or space-delimited audio filenames using shared server-side s2hk + glossary.
 */
export async function parseAudioFilenamesS2HKAction(
  fileNames: string[]
): Promise<
  {
    originalFileName: string;
    titleZh: string;
    speakerZh: string;
    speakerEn: string | null;
    recordedAt: string | null;
    suggestedTagSlug: string;
    language: string | null;
  }[]
> {
  const { user, roles } = await getAuthenticatedUserAndRoles();
  if (!user || !hasPermission(roles, 'resources:create')) return [];

  const speakerEnMap: Record<string, string> = {
    阿贊耀: 'Ajahn Yiu',
    阿贊甘哈: 'Ajahn Ganha',
  };

  return fileNames.map((fileName) => {
    const stem = fileName.replace(/\.[^.]+$/, '').trim();
    const parts = stem
      .split(/\s*\+\s*/)
      .map((p) => p.trim())
      .filter(Boolean);

    const extractDate = (s: string) => {
      const m = s.match(/(20\d{2})[年.\-/](\d{1,2})[月.\-/](\d{1,2})日?/);
      if (m) return `${m[1]}-${String(m[2]).padStart(2, '0')}-${String(m[3]).padStart(2, '0')}`;
      const c = s.match(/\b(20\d{2})(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\b/);
      if (c) return `${c[1]}-${c[2]}-${c[3]}`;
      return null;
    };

    let recordedAt = extractDate(stem);
    let speakerZh = '阿贊耀';
    let topicRaw = stem;

    if (parts.length >= 3 && extractDate(parts[0])) {
      recordedAt = extractDate(parts[0]);
      speakerZh = toTraditionalHK(parts[1]);
      topicRaw = parts.slice(2).join(' - ');
    } else if (parts.length === 2 && extractDate(parts[0])) {
      recordedAt = extractDate(parts[0]);
      topicRaw = parts[1];
    } else if (recordedAt) {
      topicRaw = stem
        .replace(/(20\d{2})[年.\-/](\d{1,2})[月.\-/](\d{1,2})日?/, '')
        .replace(/阿[赞贊]耀/g, '')
        .replace(/^[\s+\-_｜|]+/, '')
        .trim();
    }

    const topicZh = toTraditionalHK(topicRaw)
      .replace(/\s*[-–—－]\s*/g, ' - ')
      .replace(/\s{2,}/g, ' ')
      .trim();

    const titleZh =
      recordedAt && topicZh ? `${recordedAt} ${topicZh}` : topicZh || toTraditionalHK(stem);

    let suggestedTagSlug = 'dhamma-discourse';
    if (/引[导導]|靜坐|禅坐|禪坐/.test(stem)) suggestedTagSlug = 'guided-meditation';
    else if (/答疑|問答|问答|Q&A/i.test(stem)) suggestedTagSlug = 'dhamma-qa';
    else if (/對談|对谈|訪談|访谈/.test(stem)) suggestedTagSlug = 'dialogue-interview';

    let language: string | null = 'mandarin';
    if (/粵語|粤语|廣東話|广东话|Cantonese/i.test(stem)) language = 'cantonese';
    else if (/英語|英语|英文|English/i.test(stem)) language = 'english';

    return {
      originalFileName: fileName,
      titleZh,
      speakerZh,
      speakerEn: speakerEnMap[speakerZh] || null,
      recordedAt,
      suggestedTagSlug,
      language,
    };
  });
}

/**
 * Registers a single uploaded MP3 into `assets`, `resources`, `taggables`, and optional `audio_playlist`.
 */
export async function commitBatchAudioItemAction(input: {
  fileUrl: string;
  s3Key: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  titleZh: string;
  speakerZh: string;
  speakerEn?: string | null;
  recordedAt?: string | null;
  durationSeconds?: number | null;
  language?: string | null;
  tagId?: string | null;
  collectionId?: string | null;
  status: ResourceStatus;
}): Promise<{ success: boolean; resourceId?: string; error?: string }> {
  const { user, roles, supabase } = await getAuthenticatedUserAndRoles();
  if (
    !user ||
    !hasPermission(roles, 'assets:upload') ||
    !hasPermission(roles, 'resources:create')
  ) {
    return { success: false, error: 'Permission denied.' };
  }

  let status: ResourceStatus = input.status || 'draft';
  if (!hasPermission(roles, 'resources:publish') && status !== 'draft') {
    status = 'draft';
  }

  try {
    const { data: asset, error: assetErr } = await supabase
      .from('assets')
      .insert({
        file_url: input.fileUrl,
        s3_key: input.s3Key,
        file_name: input.fileName,
        mime_type: input.mimeType || 'audio/mpeg',
        file_size_bytes: input.fileSizeBytes,
        alt_text_zh: input.titleZh.trim(),
        is_system: false,
        created_by: user.id,
      })
      .select('id')
      .single();

    if (assetErr || !asset) throw assetErr || new Error('Failed registering audio asset.');

    const recordedAt = input.recordedAt?.trim()
      ? input.recordedAt.trim().length === 10
        ? `${input.recordedAt.trim()}T00:00:00Z`
        : input.recordedAt.trim()
      : null;

    const { data: resRow, error: resErr } = await supabase
      .from('resources')
      .insert({
        source_type: 'asset',
        target_asset_id: asset.id,
        title_zh: input.titleZh.trim(),
        author_speaker_zh: input.speakerZh.trim() || null,
        author_speaker_en: input.speakerEn?.trim() || null,
        duration_seconds:
          typeof input.durationSeconds === 'number' && input.durationSeconds > 0
            ? Math.round(input.durationSeconds)
            : null,
        recorded_at: recordedAt,
        media_meta: {
          format: 'mp3',
          file_size_bytes: input.fileSizeBytes,
          language: input.language || null,
          original_filename: input.fileName,
        },
        status,
        updated_at: new Date().toISOString(),
      })
      .select('id')
      .single();

    if (resErr || !resRow) throw resErr || new Error('Failed creating audio resource.');

    if (input.tagId) {
      await supabase.from('taggables').upsert(
        {
          tag_id: input.tagId,
          taggable_id: resRow.id,
          taggable_type: 'resource',
        },
        { onConflict: 'tag_id,taggable_id,taggable_type' }
      );
    }

    if (input.collectionId) {
      const { data: maxRow } = await supabase
        .from('collection_items')
        .select('sort_order')
        .eq('collection_id', input.collectionId)
        .order('sort_order', { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextOrder = (maxRow?.sort_order ?? -1) + 1;
      await supabase.from('collection_items').insert({
        collection_id: input.collectionId,
        resource_id: resRow.id,
        article_id: null,
        sort_order: nextOrder,
      });
    }

    revalidateLibraryPaths();
    return { success: true, resourceId: resRow.id };
  } catch (err: any) {
    return { success: false, error: err.message || 'Failed committing audio item.' };
  }
}