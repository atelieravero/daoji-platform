// app/[locale]/teaching/[id_or_slug]/page.tsx
import React from 'react';
import { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import { Headphones, PlayCircle, ExternalLink } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import {
  getPublicContentByIdOrSlug,
  buildPublicContentMetadata,
} from '@/lib/content-pages';
import { resolveBilingualText } from '@/lib/seo';
import { getContentCanonicalPath } from '@/lib/slug';
import ContentArticleLayout from '@/components/public/ContentArticleLayout';

export const dynamic = 'force-dynamic';

interface TeachingPageProps {
  params: Promise<{ locale: string; id_or_slug: string }>;
}

function extractYouTubeId(
  url?: string | null,
  mediaMeta?: Record<string, any> | null
): string | null {
  if (mediaMeta?.youtube_id && typeof mediaMeta.youtube_id === 'string') {
    return mediaMeta.youtube_id;
  }
  if (!url) return null;
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

function formatDuration(seconds?: number | null): string | null {
  if (!seconds || seconds <= 0) return null;
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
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

  const linkedResources = teaching.linked_resources || [];

  const originalRecordingDock =
    linkedResources.length > 0 ? (
      <section className="bg-surface-cream/70 p-5 md:p-6 rounded-3xl border border-surface-dark space-y-4">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-2">
          <Headphones className="w-4 h-4 text-primary" />
          <span>{t('originalRecording')}</span>
        </h2>

        <div className="space-y-3">
          {linkedResources.map((res) => {
            const resTitle = resolveBilingualText(
              locale,
              res.title_zh,
              res.title_en
            );
            const duration = formatDuration(res.duration_seconds);

            if (res.source_type === 'asset' && res.target_asset?.file_url) {
              return (
                <div
                  key={res.id}
                  className="bg-surface-card p-4 rounded-2xl border border-surface-dark space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-bold text-ink-primary">
                      {resTitle}
                    </span>
                    {duration && (
                      <span className="text-xs font-mono text-ink-muted shrink-0">
                        {duration}
                      </span>
                    )}
                  </div>
                  <audio
                    controls
                    preload="metadata"
                    src={res.target_asset.file_url}
                    className="w-full h-10"
                  />
                </div>
              );
            }

            if (res.source_type === 'youtube') {
              const ytId = extractYouTubeId(res.external_url, res.media_meta);
              return (
                <details
                  key={res.id}
                  className="bg-surface-card rounded-2xl border border-surface-dark overflow-hidden group"
                >
                  <summary className="px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer select-none list-none hover:bg-surface-cream/40 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PlayCircle className="w-4 h-4 text-primary shrink-0" />
                      <span className="text-sm font-bold text-ink-primary truncate">
                        {resTitle}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 text-xs text-ink-muted">
                      {duration && <span className="font-mono">{duration}</span>}
                      <span className="font-semibold text-primary">YouTube</span>
                    </div>
                  </summary>

                  {ytId ? (
                    <div className="p-4 pt-0">
                      <div className="relative w-full aspect-video rounded-xl overflow-hidden bg-black">
                        <iframe
                          src={`https://www.youtube-nocookie.com/embed/${ytId}`}
                          title={resTitle}
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                          className="absolute inset-0 w-full h-full border-0"
                        />
                      </div>
                    </div>
                  ) : res.external_url ? (
                    <div className="px-4 pb-4">
                      <a
                        href={res.external_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-link hover:text-link-hover"
                      >
                        <span>{res.external_url}</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  ) : null}
                </details>
              );
            }

            return null;
          })}
        </div>
      </section>
    ) : undefined;

  return (
    <ContentArticleLayout
      content={teaching}
      locale={locale}
      publishedLabel={
        formattedPublishedDate
          ? t('publishedOn', { date: formattedPublishedDate })
          : undefined
      }
      backLink={{ href: `/${locale}/resources`, label: t('backToResources') }}
      topSlot={originalRecordingDock}
    />
  );
}