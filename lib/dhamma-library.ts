// lib/dhamma-library.ts
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { resolveBilingualExcerpt } from '@/lib/seo';
import { isAudioResource, isPdfResource } from '@/lib/media-utils';

const PILLAR_SLUG_ORDER = [
  'guided-meditation',
  'dhamma-discourse',
  'dhamma-qa',
  'active-practice',
  'dialogue-interview',
  'ebooks',
];

export interface LibraryPillarTag {
  id: string;
  short_id: string;
  slug: string;
  name_zh: string;
  name_en: string | null;
  color: string;
}

export interface LibraryArticleRef {
  id: string;
  short_id: string;
  slug: string | null;
  title_zh: string;
  title_en: string | null;
}

export interface LibraryResourceItem {
  id: string;
  short_id: string;
  slug: string | null;
  kind: 'audio' | 'video' | 'ebook' | 'other';
  source_type: 'asset' | 'youtube' | 'article' | 'external_link';
  external_url: string | null;
  title_zh: string;
  title_en: string | null;
  description_zh: string | null;
  description_en: string | null;
  author_speaker_zh: string | null;
  author_speaker_en: string | null;
  duration_seconds: number | null;
  recorded_at: string | null;
  is_featured: boolean;
  media_meta: Record<string, any> | null;
  target_asset: {
    file_url: string;
    mime_type: string;
    file_size_bytes: number | null;
  } | null;
  cover_asset: {
    file_url: string;
  } | null;
  tag_slugs: string[];
  linked_articles: LibraryArticleRef[];
}

export interface LibraryTeachingItem {
  id: string;
  short_id: string;
  slug: string | null;
  title_zh: string;
  title_en: string | null;
  excerpt: string | null;
  published_at: string | null;
  is_pinned_in_feed: boolean;
  cover_url: string | null;
  tag_slugs: string[];
  has_audio: boolean;
  has_video: boolean;
}

export interface LibraryCollectionEntry {
  sort_order: number;
  resource_id: string | null;
  article_id: string | null;
}

export interface LibraryCollectionItem {
  id: string;
  short_id: string;
  slug: string | null;
  collection_type: 'audio_playlist' | 'video_playlist' | 'article_series';
  title_zh: string;
  title_en: string | null;
  description_zh: string | null;
  description_en: string | null;
  cover_url: string | null;
  is_featured: boolean;
  tag_slugs: string[];
  items: LibraryCollectionEntry[];
}

export interface PublicDhammaLibraryData {
  pillarTags: LibraryPillarTag[];
  resources: LibraryResourceItem[];
  teachings: LibraryTeachingItem[];
  collections: LibraryCollectionItem[];
}

async function fetchAllRows<T = any>(
  buildQuery: () => any,
  pageSize = 1000
): Promise<T[]> {
  const rows: T[] = [];
  let from = 0;
  while (true) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1);
    if (error) {
      console.error('[getPublicDhammaLibrary] Supabase query error:', error);
      break;
    }
    if (!data || data.length === 0) break;
    rows.push(...(data as T[]));
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return rows;
}

export async function getPublicDhammaLibrary(
  locale: string
): Promise<PublicDhammaLibraryData> {
  const supabase = getSupabaseAdmin();

  const [
    rawTags,
    rawTaggables,
    rawResources,
    rawTeachings,
    rawCollections,
    rawCollectionItems,
    rawArticleResources,
  ] = await Promise.all([
    fetchAllRows(() =>
      supabase
        .from('tags')
        .select('id, short_id, slug, name_zh, name_en, is_pillar, color')
        .eq('is_pillar', true)
    ),
    fetchAllRows(() =>
      supabase
        .from('taggables')
        .select('tag_id, taggable_id, taggable_type')
        .in('taggable_type', ['resource', 'content_page', 'collection'])
    ),
    fetchAllRows(() =>
      supabase
        .from('resources')
        .select(
          `
          id,
          short_id,
          slug,
          source_type,
          external_url,
          title_zh,
          title_en,
          description_zh,
          description_en,
          author_speaker_zh,
          author_speaker_en,
          duration_seconds,
          recorded_at,
          is_featured,
          media_meta,
          created_at,
          target_asset:assets!target_asset_id(file_url, mime_type, file_size_bytes),
          cover_asset:assets!cover_asset_id(file_url)
        `
        )
        .eq('status', 'published')
        .order('recorded_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
    ),
    fetchAllRows(() =>
      supabase
        .from('content_pages')
        .select(
          `
          id,
          short_id,
          slug,
          title_zh,
          title_en,
          summary_zh,
          summary_en,
          body_zh,
          body_en,
          published_at,
          is_pinned_in_feed,
          created_at,
          cover_asset:assets!cover_asset_id(file_url)
        `
        )
        .eq('type', 'teaching')
        .eq('status', 'published')
        .order('is_pinned_in_feed', { ascending: false })
        .order('published_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
    ),
    fetchAllRows(() =>
      supabase
        .from('collections')
        .select(
          `
          id,
          short_id,
          slug,
          collection_type,
          title_zh,
          title_en,
          description_zh,
          description_en,
          is_featured,
          created_at,
          cover_asset:assets!cover_asset_id(file_url)
        `
        )
        .eq('status', 'published')
        .order('is_featured', { ascending: false })
        .order('created_at', { ascending: false })
    ),
    fetchAllRows(() =>
      supabase
        .from('collection_items')
        .select('collection_id, resource_id, article_id, sort_order')
        .order('sort_order', { ascending: true })
    ),
    fetchAllRows(() =>
      supabase
        .from('article_resources')
        .select('article_id, resource_id, relation_type, sort_order')
        .order('sort_order', { ascending: true })
    ),
  ]);

  // 1. Sort pillar tags in canonical order
  const pillarTags: LibraryPillarTag[] = rawTags
    .filter((t) => Boolean(t.slug))
    .map((t) => ({
      id: t.id,
      short_id: t.short_id,
      slug: t.slug as string,
      name_zh: t.name_zh,
      name_en: t.name_en,
      color: t.color,
    }))
    .sort((a, b) => {
      const idxA = PILLAR_SLUG_ORDER.indexOf(a.slug);
      const idxB = PILLAR_SLUG_ORDER.indexOf(b.slug);
      const rankA = idxA === -1 ? 999 : idxA;
      const rankB = idxB === -1 ? 999 : idxB;
      if (rankA !== rankB) return rankA - rankB;
      return a.name_zh.localeCompare(b.name_zh, 'zh-Hant-HK');
    });

  const tagSlugById = new Map<string, string>(
    pillarTags.map((t) => [t.id, t.slug])
  );

  // 2. Index tag_slugs per entity
  const tagsByEntity = new Map<string, Set<string>>();
  for (const row of rawTaggables) {
    const slug = tagSlugById.get(row.tag_id);
    if (!slug) continue;
    const key = `${row.taggable_type}:${row.taggable_id}`;
    if (!tagsByEntity.has(key)) tagsByEntity.set(key, new Set());
    tagsByEntity.get(key)!.add(slug);
  }

  const getTagSlugs = (type: string, id: string): string[] =>
    Array.from(tagsByEntity.get(`${type}:${id}`) || []);

  // 3. Index published teachings & media resources for bi-directional pairing
  const teachingRefById = new Map<string, LibraryArticleRef>();
  for (const p of rawTeachings) {
    teachingRefById.set(p.id, {
      id: p.id,
      short_id: p.short_id,
      slug: p.slug,
      title_zh: p.title_zh,
      title_en: p.title_en,
    });
  }

  const resourceKindById = new Map<string, LibraryResourceItem['kind']>();
  for (const r of rawResources) {
    const slugs = getTagSlugs('resource', r.id);
    let kind: LibraryResourceItem['kind'] = 'other';
    if (r.source_type === 'youtube') {
      kind = 'video';
    } else if (isAudioResource(r)) {
      kind = 'audio';
    } else if (isPdfResource(r) || slugs.includes('ebooks')) {
      kind = 'ebook';
    }
    resourceKindById.set(r.id, kind);
  }

  const articlesByResourceId = new Map<string, LibraryArticleRef[]>();
  const articleMediaFlags = new Map<string, { hasAudio: boolean; hasVideo: boolean }>();

  for (const link of rawArticleResources) {
    const articleRef = teachingRefById.get(link.article_id);
    const resKind = resourceKindById.get(link.resource_id);

    if (articleRef) {
      if (!articlesByResourceId.has(link.resource_id)) {
        articlesByResourceId.set(link.resource_id, []);
      }
      const list = articlesByResourceId.get(link.resource_id)!;
      if (!list.some((a) => a.id === articleRef.id)) {
        list.push(articleRef);
      }
    }

    if (resKind === 'audio' || resKind === 'video') {
      const prev = articleMediaFlags.get(link.article_id) || {
        hasAudio: false,
        hasVideo: false,
      };
      if (resKind === 'audio') prev.hasAudio = true;
      if (resKind === 'video') prev.hasVideo = true;
      articleMediaFlags.set(link.article_id, prev);
    }
  }

  // 4. Build normalized resources list
  const publishedResourceIds = new Set<string>();
  const resources: LibraryResourceItem[] = rawResources.map((r) => {
    publishedResourceIds.add(r.id);
    const tagSlugs = getTagSlugs('resource', r.id);
    const kind = resourceKindById.get(r.id) || 'other';
    return {
      id: r.id,
      short_id: r.short_id,
      slug: r.slug,
      kind,
      source_type: r.source_type,
      external_url: r.external_url,
      title_zh: r.title_zh,
      title_en: r.title_en,
      description_zh: r.description_zh,
      description_en: r.description_en,
      author_speaker_zh: r.author_speaker_zh,
      author_speaker_en: r.author_speaker_en,
      duration_seconds: r.duration_seconds,
      recorded_at: r.recorded_at,
      is_featured: Boolean(r.is_featured),
      media_meta: r.media_meta || {},
      target_asset: r.target_asset || null,
      cover_asset: r.cover_asset || null,
      tag_slugs: tagSlugs,
      linked_articles: articlesByResourceId.get(r.id) || [],
    };
  });

  // 5. Build lightweight teachings list (pre-computed excerpts, no full Markdown bodies sent to client)
  const publishedTeachingIds = new Set<string>();
  const teachings: LibraryTeachingItem[] = rawTeachings.map((p) => {
    publishedTeachingIds.add(p.id);
    const flags = articleMediaFlags.get(p.id);
    return {
      id: p.id,
      short_id: p.short_id,
      slug: p.slug,
      title_zh: p.title_zh,
      title_en: p.title_en,
      excerpt:
        resolveBilingualExcerpt({
          locale,
          summaryZh: p.summary_zh,
          summaryEn: p.summary_en,
          bodyZh: p.body_zh,
          bodyEn: p.body_en,
          maxLength: 120,
        }) || null,
      published_at: p.published_at,
      is_pinned_in_feed: Boolean(p.is_pinned_in_feed),
      cover_url: p.cover_asset?.file_url || null,
      tag_slugs: getTagSlugs('content_page', p.id),
      has_audio: Boolean(flags?.hasAudio),
      has_video: Boolean(flags?.hasVideo),
    };
  });

  // 6. Group valid published collection items per collection
  const itemsByCollectionId = new Map<string, LibraryCollectionEntry[]>();
  for (const item of rawCollectionItems) {
    const validResource =
      item.resource_id && publishedResourceIds.has(item.resource_id);
    const validArticle =
      item.article_id && publishedTeachingIds.has(item.article_id);
    if (!validResource && !validArticle) continue;

    if (!itemsByCollectionId.has(item.collection_id)) {
      itemsByCollectionId.set(item.collection_id, []);
    }
    itemsByCollectionId.get(item.collection_id)!.push({
      sort_order: item.sort_order,
      resource_id: validResource ? item.resource_id : null,
      article_id: validArticle ? item.article_id : null,
    });
  }

  const collections: LibraryCollectionItem[] = rawCollections
    .map((col) => {
      const items = itemsByCollectionId.get(col.id) || [];
      return {
        id: col.id,
        short_id: col.short_id,
        slug: col.slug,
        collection_type: col.collection_type,
        title_zh: col.title_zh,
        title_en: col.title_en,
        description_zh: col.description_zh,
        description_en: col.description_en,
        cover_url: col.cover_asset?.file_url || null,
        is_featured: Boolean(col.is_featured),
        tag_slugs: getTagSlugs('collection', col.id),
        items,
      } as LibraryCollectionItem;
    })
    .filter((col) => col.items.length > 0);

  return {
    pillarTags,
    resources,
    teachings,
    collections,
  };
}