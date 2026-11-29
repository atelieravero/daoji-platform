// app/[locale]/[id_or_slug]/page.tsx
import React from 'react';
import { Metadata } from 'next';
import { notFound, permanentRedirect } from 'next/navigation';
import {
  getPublicContentByIdOrSlug,
  buildPublicContentMetadata,
} from '@/lib/content-pages';
import { isReservedSlug, getContentCanonicalPath } from '@/lib/slug';
import ContentArticleLayout from '@/components/public/ContentArticleLayout';

export const dynamic = 'force-dynamic';

interface StaticPageProps {
  params: Promise<{ locale: string; id_or_slug: string }>;
}

export async function generateMetadata({
  params,
}: StaticPageProps): Promise<Metadata> {
  const { locale, id_or_slug } = await params;
  if (isReservedSlug(id_or_slug)) {
    return buildPublicContentMetadata(locale, null);
  }
  const page = await getPublicContentByIdOrSlug(id_or_slug, 'page');
  return buildPublicContentMetadata(locale, page);
}

export default async function PublicStaticPage({ params }: StaticPageProps) {
  const { locale, id_or_slug } = await params;

  if (isReservedSlug(id_or_slug)) {
    notFound();
  }

  const page = await getPublicContentByIdOrSlug(id_or_slug, 'page');

  if (!page) {
    notFound();
  }

  if (page.type !== 'page') {
    permanentRedirect(getContentCanonicalPath(locale, page));
  }

  return <ContentArticleLayout content={page} locale={locale} />;
}