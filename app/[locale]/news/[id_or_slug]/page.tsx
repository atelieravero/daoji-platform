// app/[locale]/news/[id_or_slug]/page.tsx
import React from 'react';
import { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import Link from 'next/link';
import { Calendar, MapPin, ArrowRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import {
  getPublicContentByIdOrSlug,
  buildPublicContentMetadata,
} from '@/lib/content-pages';
import { resolveBilingualText } from '@/lib/seo';
import { getContentCanonicalPath } from '@/lib/slug';
import { formatEventDateRange } from '@/lib/date';
import ContentArticleLayout from '@/components/public/ContentArticleLayout';

export const dynamic = 'force-dynamic';

interface NewsPageProps {
  params: Promise<{ locale: string; id_or_slug: string }>;
}

export async function generateMetadata({
  params,
}: NewsPageProps): Promise<Metadata> {
  const { locale, id_or_slug } = await params;
  const post = await getPublicContentByIdOrSlug(id_or_slug, 'news');
  return buildPublicContentMetadata(locale, post);
}

export default async function PublicNewsDetailPage({ params }: NewsPageProps) {
  const { locale, id_or_slug } = await params;
  const isZh = locale !== 'en';

  const [t, post] = await Promise.all([
    getTranslations('PostDetail'),
    getPublicContentByIdOrSlug(id_or_slug, 'news'),
  ]);

  if (!post) {
    notFound();
  }

  if (post.type !== 'news') {
    permanentRedirect(getContentCanonicalPath(locale, post));
  }

  const formattedPublishedDate = post.published_at
    ? new Date(post.published_at).toLocaleDateString(isZh ? 'zh-HK' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  const hasRelatedEvents = post.related_events && post.related_events.length > 0;

  const relatedEventsSidebar = hasRelatedEvents ? (
    <div className="bg-surface-card p-6 rounded-3xl border border-surface-dark shadow-xs space-y-4">
      <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-2">
        <Calendar className="w-4 h-4 text-primary" />
        <span>{t('relatedEventsTitle')}</span>
      </h2>

      <div className="space-y-3">
        {post.related_events.map((evt) => {
          const evtTitle = resolveBilingualText(locale, evt.title_zh, evt.title_en);
          const evtSchedule = formatEventDateRange(
            evt.start_date,
            evt.end_date,
            evt.timezone,
            evt.is_all_day,
            isZh ? 'zh-HK' : 'en-US',
            evt.recurrence_rule
          );
          const evtVenue = evt.is_in_person
            ? resolveBilingualText(
                locale,
                evt.venue_override_zh || evt.venues?.name_zh,
                evt.venue_override_en || evt.venues?.name_en
              )
            : null;

          return (
            <Link
              key={evt.id}
              href={`/${locale}/event/${evt.slug || evt.short_id}`}
              className="block p-4 rounded-2xl bg-surface-cream/75 hover:bg-surface-cream border border-surface-dark hover:border-primary/40 hover:shadow-xs transition-all group space-y-2.5"
            >
              {evt.banner_asset?.file_url && (
                <div className="w-full rounded-xl overflow-hidden border border-surface-dark bg-surface-card">
                  <img
                    src={evt.banner_asset.file_url}
                    alt={evtTitle}
                    className="w-full aspect-[1200/630] object-cover"
                  />
                </div>
              )}

              <div className="space-y-1">
                {evt.code && (
                  <span className="inline-block bg-primary-soft text-primary text-[10px] font-mono font-bold px-1.5 py-0.5 rounded border border-primary-border">
                    {evt.code}
                  </span>
                )}
                <h3 className="text-[15px] font-bold text-ink-primary group-hover:text-primary transition-colors leading-snug">
                  {evtTitle}
                </h3>
              </div>

              <div className="space-y-1 text-xs text-ink-body">
                <div className="flex items-start gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                  <span>{evtSchedule}</span>
                </div>
                {evtVenue && (
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                    <span className="truncate">{evtVenue}</span>
                  </div>
                )}
              </div>

              <div className="pt-1 flex items-center text-xs font-bold text-primary group-hover:text-primary-hover">
                <span>{t('viewEventDetails')}</span>
                <ArrowRight className="w-3.5 h-3.5 ml-1 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  ) : undefined;

  return (
    <ContentArticleLayout
      content={post}
      locale={locale}
      publishedLabel={
        formattedPublishedDate
          ? t('publishedOn', { date: formattedPublishedDate })
          : undefined
      }
      backLink={{ href: `/${locale}/news`, label: t('backToNews') }}
      sidebar={relatedEventsSidebar}
    />
  );
}