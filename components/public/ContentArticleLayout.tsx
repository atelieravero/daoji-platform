// components/public/ContentArticleLayout.tsx
import React from 'react';
import Link from 'next/link';
import { ArrowLeft, Clock } from 'lucide-react';
import { PublicContentDetail } from '@/lib/content-pages';
import { resolveBilingualText } from '@/lib/seo';
import MarkdownRenderer from '@/components/shared/MarkdownRenderer';
import StandaloneNotifier from '@/components/public/StandaloneNotifier';

interface ContentArticleLayoutProps {
  content: PublicContentDetail;
  locale: string;
  publishedLabel?: string;
  backLink?: {
    href: string;
    label: string;
  };
  /** Optional dock rendered between header and Markdown body (e.g. Original Recording dock) */
  topSlot?: React.ReactNode;
  /** Optional footer rendered below Markdown body (e.g. Article Series Prev/Next) */
  bottomSlot?: React.ReactNode;
  /** Optional sticky right sidebar on desktop / stacked card on mobile (e.g. Related Events) */
  sidebar?: React.ReactNode;
}

export default function ContentArticleLayout({
  content,
  locale,
  publishedLabel,
  backLink,
  topSlot,
  bottomSlot,
  sidebar,
}: ContentArticleLayoutProps) {
  const isZh = locale !== 'en';
  const title = resolveBilingualText(locale, content.title_zh, content.title_en);
  const body = resolveBilingualText(locale, content.body_zh, content.body_en);
  const hasSidebar = Boolean(sidebar);

  const formattedPublishedDate = content.published_at
    ? new Date(content.published_at).toLocaleDateString(isZh ? 'zh-HK' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : null;

  const dateDisplay = formattedPublishedDate
    ? publishedLabel ||
      (isZh
        ? `發佈於 ${formattedPublishedDate}`
        : `Published on ${formattedPublishedDate}`)
    : null;

  return (
    <div className="min-h-screen bg-surface-base py-10 px-6 md:px-12 font-sans text-ink-body">
      <StandaloneNotifier
        isStandalone={Boolean(content.is_standalone)}
        locale={locale}
        forceStandaloneParam={false}
      />

      <div
        className={`mx-auto space-y-8 ${hasSidebar ? 'max-w-6xl' : 'max-w-4xl'}`}
      >
        {/* BACK NAV */}
        {!content.is_standalone && backLink && (
          <Link
            href={backLink.href}
            className="group inline-flex items-center text-[13px] font-semibold text-ink-muted hover:text-primary transition-colors"
          >
            <ArrowLeft className="w-4 h-4 mr-1.5 transition-transform group-hover:-translate-x-0.5" />
            <span>{backLink.label}</span>
          </Link>
        )}

        {/* MAIN GRID: SINGLE COLUMN OR 2-COLUMN WITH STICKY SIDEBAR */}
        <div
          className={
            hasSidebar
              ? 'grid grid-cols-1 lg:grid-cols-12 gap-8 items-start'
              : 'space-y-8'
          }
        >
          {/* MAIN ARTICLE COLUMN */}
          <article className={hasSidebar ? 'lg:col-span-8 space-y-6' : 'space-y-6'}>
            {content.cover_asset?.file_url && (
              <div className="w-full rounded-3xl overflow-hidden shadow-xs border border-surface-dark bg-surface-cream">
                <img
                  src={content.cover_asset.file_url}
                  alt={title}
                  className="w-full h-auto object-contain block"
                />
              </div>
            )}

            <header className="space-y-3">
              {dateDisplay && (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                  <Clock className="w-3.5 h-3.5 text-primary" />
                  <time dateTime={content.published_at || undefined}>
                    {dateDisplay}
                  </time>
                </div>
              )}

              <h1 className="text-[26px] md:text-4xl font-extrabold text-ink-primary tracking-tight leading-[1.25]">
                {title}
              </h1>
            </header>

            {topSlot}

            {body && (
              <div className="bg-surface-card p-8 md:p-10 rounded-3xl border border-surface-dark shadow-xs">
                <MarkdownRenderer
                  content={body}
                  baseHeadingLevel={2}
                  linkedResources={content.linked_resources}
                  locale={locale}
                  articlePath={
                    content.type === 'teaching'
                      ? `/teaching/${content.slug || content.short_id}`
                      : null
                  }
                  className="text-base leading-[1.8] text-ink-body"
                />
              </div>
            )}

            {bottomSlot}
          </article>

          {/* OPTIONAL STICKY SIDEBAR */}
          {hasSidebar && (
            <aside className="lg:col-span-4 lg:sticky lg:top-8 space-y-4">
              {sidebar}
            </aside>
          )}
        </div>
      </div>
    </div>
  );
}