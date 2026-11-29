// lib/content-pages.ts
import { getSupabaseAdmin } from '@/lib/supabase/server';
import { ContentPageRecord, ContentType } from '@/app/admin/(dashboard)/content/actions';
import type { Metadata } from 'next';
import {
  constructMetadata,
  resolveBilingualText,
  resolveBilingualExcerpt,
} from '@/lib/seo';
import { getContentPathPrefix } from '@/lib/slug';

export interface PublicRelatedEventItem {
  id: string;
  short_id: string;
  slug: string | null;
  code: string | null;
  title_zh: string;
  title_en: string | null;
  summary_zh: string | null;
  summary_en: string | null;
  start_date: string;
  end_date: string;
  timezone: string;
  is_all_day: boolean;
  recurrence_rule: any | null;
  is_in_person: boolean;
  venue_override_zh: string | null;
  venue_override_en: string | null;
  venues?: {
    name_zh: string;
    name_en: string | null;
  } | null;
  banner_asset?: {
    file_url: string;
  } | null;
}

export interface PublicLinkedResourceItem {
  id: string;
  short_id: string;
  slug: string | null;
  relation_type: 'source_audio' | 'source_video' | 'related';
  source_type: 'asset' | 'youtube' | 'article' | 'external_link';
  external_url: string | null;
  title_zh: string;
  title_en: string | null;
  author_speaker_zh: string | null;
  author_speaker_en: string | null;
  duration_seconds: number | null;
  recorded_at: string | null;
  start_seconds: number | null;
  media_meta: Record<string, any> | null;
  target_asset?: {
    file_url: string;
    mime_type: string;
  } | null;
  cover_asset?: {
    file_url: string;
  } | null;
}

export interface PublicArticleSeriesSibling {
  id: string;
  short_id: string;
  slug: string | null;
  title_zh: string;
  title_en: string | null;
}

export interface PublicArticleSeriesNav {
  collection_id: string;
  collection_short_id: string;
  collection_slug: string | null;
  title_zh: string;
  title_en: string | null;
  current_position: number;
  total_items: number;
  prev: PublicArticleSeriesSibling | null;
  next: PublicArticleSeriesSibling | null;
}

export interface PublicContentDetail extends ContentPageRecord {
  related_events: PublicRelatedEventItem[];
  linked_resources: PublicLinkedResourceItem[];
  series_navs: PublicArticleSeriesNav[];
}

/**
 * Dual-lookup resolver: Resolves a published or unlisted content_pages record by short_id OR vanity slug.
 * Does NOT filter out mismatched types in SQL so callers can issue a 301 permanentRedirect to the canonical route.
 * Skips secondary relation joins when `expectedType` does not match `page.type`.
 */
export async function getPublicContentByIdOrSlug(
  idOrSlug: string,
  expectedType?: ContentType
): Promise<PublicContentDetail | null> {
  const supabase = getSupabaseAdmin();
  const decoded = decodeURIComponent(idOrSlug).trim().replace(/"/g, '');

  if (!decoded) return null;

  const { data: page, error } = await supabase
    .from('content_pages')
    .select(
      `
      *,
      cover_asset:assets!cover_asset_id(file_url)
    `
    )
    .or(`short_id.eq."${decoded}",slug.eq."${decoded}"`)
    .in('status', ['published', 'unlisted'])
    .maybeSingle();

  if (error) {
    console.error('[getPublicContentByIdOrSlug] Supabase error:', error);
    return null;
  }

  if (!page) {
    console.warn(
      `[getPublicContentByIdOrSlug] No matching record for "${decoded}" (expectedType=${expectedType || 'any'})`
    );
    return null;
  }

  // If caller expects a specific type and this record belongs to another type,
  // return immediately so the route can 301 redirect without running relation joins.
  if (expectedType && page.type !== expectedType) {
    return {
      ...(page as ContentPageRecord),
      related_events: [],
      linked_resources: [],
      series_navs: [],
    };
  }

  let relatedEvents: PublicRelatedEventItem[] = [];
  if (page.type === 'news') {
    const { data: eventLinks, error: eventLinksError } = await supabase
      .from('event_articles')
      .select(
        `
        sort_order,
        event:events(
          id,
          short_id,
          slug,
          code,
          title_zh,
          title_en,
          summary_zh,
          summary_en,
          start_date,
          end_date,
          timezone,
          is_all_day,
          recurrence_rule,
          is_in_person,
          venue_override_zh,
          venue_override_en,
          status,
          venues(name_zh, name_en),
          banner_asset:assets!banner_asset_id(file_url)
        )
      `
      )
      .eq('article_id', page.id)
      .order('sort_order', { ascending: true });

    if (eventLinksError) {
      console.error('[getPublicContentByIdOrSlug] event_articles error:', eventLinksError);
    }

    relatedEvents = (eventLinks || [])
      .map((item: any) => item.event)
      .filter((evt: any) => evt && evt.status === 'published')
      .map(({ status, ...rest }: any) => rest as PublicRelatedEventItem);
  }

  let linkedResources: PublicLinkedResourceItem[] = [];
  let seriesNavs: PublicArticleSeriesNav[] = [];

  if (page.type === 'teaching') {
    const { data: resourceLinks, error: resourceLinksError } = await supabase
      .from('article_resources')
      .select(
        `
        relation_type,
        start_seconds,
        sort_order,
        resource:resources(
          id,
          short_id,
          slug,
          source_type,
          external_url,
          title_zh,
          title_en,
          author_speaker_zh,
          author_speaker_en,
          duration_seconds,
          recorded_at,
          media_meta,
          status,
          target_asset:assets!target_asset_id(file_url, mime_type),
          cover_asset:assets!cover_asset_id(file_url)
        )
      `
      )
      .eq('article_id', page.id)
      .order('sort_order', { ascending: true });

    if (resourceLinksError) {
      console.error('[getPublicContentByIdOrSlug] article_resources error:', resourceLinksError);
    }

    linkedResources = (resourceLinks || [])
      .filter(
        (item: any) =>
          item.resource && ['published', 'unlisted'].includes(item.resource.status)
      )
      .map((item: any) => {
        const { status, ...rest } = item.resource;
        return {
          ...rest,
          relation_type: item.relation_type,
          start_seconds: item.start_seconds ?? null,
        } as PublicLinkedResourceItem;
      });

    const { data: membershipRows, error: seriesError } = await supabase
      .from('collection_items')
      .select(
        `
        collection_id,
        collection:collections(
          id,
          short_id,
          slug,
          collection_type,
          title_zh,
          title_en,
          status
        )
      `
      )
      .eq('article_id', page.id);

    if (seriesError) {
      console.error('[getPublicContentByIdOrSlug] collection_items error:', seriesError);
    }

    const validSeries = (membershipRows || [])
      .map((row: any) => row.collection)
      .filter(
        (col: any) =>
          col &&
          col.collection_type === 'article_series' &&
          ['published', 'unlisted'].includes(col.status)
      );

    for (const col of validSeries) {
      const { data: siblings } = await supabase
        .from('collection_items')
        .select(
          `
          sort_order,
          article:content_pages(
            id,
            short_id,
            slug,
            title_zh,
            title_en,
            status
          )
        `
        )
        .eq('collection_id', col.id)
        .not('article_id', 'is', null)
        .order('sort_order', { ascending: true });

      const orderedArticles = (siblings || [])
        .map((s: any) => s.article)
        .filter((a: any) => a && (a.status === 'published' || a.id === page.id));

      const idx = orderedArticles.findIndex((a: any) => a.id === page.id);
      if (idx === -1) continue;

      const toSibling = (a: any): PublicArticleSeriesSibling | null =>
        a
          ? {
              id: a.id,
              short_id: a.short_id,
              slug: a.slug,
              title_zh: a.title_zh,
              title_en: a.title_en,
            }
          : null;

      seriesNavs.push({
        collection_id: col.id,
        collection_short_id: col.short_id,
        collection_slug: col.slug,
        title_zh: col.title_zh,
        title_en: col.title_en,
        current_position: idx + 1,
        total_items: orderedArticles.length,
        prev: toSibling(orderedArticles[idx - 1]),
        next: toSibling(orderedArticles[idx + 1]),
      });
    }
  }

  return {
    ...(page as ContentPageRecord),
    related_events: relatedEvents,
    linked_resources: linkedResources,
    series_navs: seriesNavs,
  };
}

export function buildPublicContentMetadata(
  locale: string,
  record: PublicContentDetail | null
): Metadata {
  if (!record) {
    return constructMetadata({ locale, title: 'Not Found' });
  }

  const title =
    resolveBilingualText(locale, record.title_zh, record.title_en) || undefined;
  const description = resolveBilingualExcerpt({
    locale,
    summaryZh: record.summary_zh,
    summaryEn: record.summary_en,
    bodyZh: record.body_zh,
    bodyEn: record.body_en,
    maxLength: 150,
  });

  const prefix = getContentPathPrefix(record.type).replace(/^\//, '');
  const identifier = record.slug || record.short_id;

  return constructMetadata({
    title,
    description,
    image: record.cover_asset?.file_url || undefined,
    path: `${prefix}${identifier}`,
    locale,
    type: record.type === 'page' ? 'website' : 'article',
  });
}