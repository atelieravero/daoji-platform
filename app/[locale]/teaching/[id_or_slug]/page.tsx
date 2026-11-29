// app/[locale]/teaching/[id_or_slug]/page.tsx
import React from 'react';
import Link from 'next/link';
import { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { BookOpen, ChevronLeft, ChevronRight } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import {
  getPublicContentByIdOrSlug,
  buildPublicContentMetadata,
} from '@/lib/content-pages';
import { resolveBilingualText } from '@/lib/seo';
import { getContentCanonicalPath } from '@/lib/slug';
import ContentArticleLayout from '@/components/public/ContentArticleLayout';
import { TeachingMediaProvider } from '@/components/public/audio/TeachingMediaContext';
import OriginalRecordingDock from '@/components/public/audio/OriginalRecordingDock';

export const dynamic = 'force-dynamic';

interface TeachingPageProps {
  params: Promise<{ locale: string; id_or_slug: string }>;
}

export async function generateMetadata({
  params,
}: TeachingPageProps): Promise<Metadata> {
  const { locale, id_or_slug } = await params;
  const teaching = await getPublicContentByIdOrSlug(id_or_slug, 'teaching');
  return buildPublicContentMetadata(locale, teaching);
}

export default async function PublicTeachingDetailPage({
  params,
}: TeachingPageProps) {
  const { locale, id_or_slug } = await params;
  const isZh = locale !== 'en';

  const [t, teaching] = await Promise.all([
    getTranslations('TeachingDetail'),
    getPublicContentByIdOrSlug(id_or_slug, 'teaching'),
  ]);

  if (!teaching) {
    notFound();
  }

  if (teaching.type !== 'teaching') {
    permanentRedirect(getContentCanonicalPath(locale, teaching));
  }

  const formattedPublishedDate = teaching.published_at
    ? new Date(teaching.published_at).toLocaleDateString(
        isZh ? 'zh-HK' : 'en-US',
        { year: 'numeric', month: 'long', day: 'numeric' }
      )
    : null;

  const articlePath = `/teaching/${teaching.slug || teaching.short_id}`;
  const linkedResources = teaching.linked_resources || [];
  const primarySeries = teaching.series_navs?.[0] || null;

  const topSlot =
    linkedResources.length > 0 || primarySeries ? (
      <div className="space-y-4">
        {primarySeries && (
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-primary-soft border border-primary-border text-xs font-semibold text-primary">
            <BookOpen className="w-3.5 h-3.5" />
            <Link
              href={`/${locale}/resources?collection=${primarySeries.collection_slug || primarySeries.collection_short_id}`}
              className="hover:underline"
            >
              {resolveBilingualText(
                locale,
                primarySeries.title_zh,
                primarySeries.title_en
              )}
            </Link>
            <span className="text-ink-muted font-mono">
              ({primarySeries.current_position} / {primarySeries.total_items})
            </span>
          </div>
        )}

        {linkedResources.length > 0 && (
          <OriginalRecordingDock
            resources={linkedResources}
            locale={locale}
            articlePath={articlePath}
          />
        )}
      </div>
    ) : undefined;

  const bottomSlot =
    primarySeries && (primarySeries.prev || primarySeries.next) ? (
      <section className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
        {primarySeries.prev ? (
          <Link
            href={`/${locale}/teaching/${primarySeries.prev.slug || primarySeries.prev.short_id}`}
            className="group p-5 rounded-2xl bg-surface-card border border-surface-dark hover:border-primary-border transition-colors flex flex-col gap-1.5"
          >
            <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-ink-muted group-hover:text-primary">
              <ChevronLeft className="w-3.5 h-3.5" />
              {t('seriesPrev')}
            </span>
            <span className="text-sm font-bold text-ink-primary line-clamp-2">
              {resolveBilingualText(
                locale,
                primarySeries.prev.title_zh,
                primarySeries.prev.title_en
              )}
            </span>
          </Link>
        ) : (
          <div />
        )}

        {primarySeries.next && (
          <Link
            href={`/${locale}/teaching/${primarySeries.next.slug || primarySeries.next.short_id}`}
            className="group p-5 rounded-2xl bg-surface-card border border-surface-dark hover:border-primary-border transition-colors flex flex-col items-end text-right gap-1.5"
          >
            <span className="inline-flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-ink-muted group-hover:text-primary">
              {t('seriesNext')}
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
            <span className="text-sm font-bold text-ink-primary line-clamp-2">
              {resolveBilingualText(
                locale,
                primarySeries.next.title_zh,
                primarySeries.next.title_en
              )}
            </span>
          </Link>
        )}
      </section>
    ) : undefined;

  return (
    <TeachingMediaProvider>
      <ContentArticleLayout
        content={teaching}
        locale={locale}
        publishedLabel={
          formattedPublishedDate
            ? t('publishedOn', { date: formattedPublishedDate })
            : undefined
        }
        backLink={{ href: `/${locale}/resources`, label: t('backToResources') }}
        topSlot={topSlot}
        bottomSlot={bottomSlot}
      />
    </TeachingMediaProvider>
  );
}