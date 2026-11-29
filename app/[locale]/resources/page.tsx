// app/[locale]/resources/page.tsx
import React, { Suspense } from 'react';
import { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';
import { constructMetadata } from '@/lib/seo';
import { getPublicDhammaLibrary } from '@/lib/dhamma-library';
import DhammaLibraryClient from '@/components/public/library/DhammaLibraryClient';

export const dynamic = 'force-dynamic';

interface ResourcesPageProps {
  params: Promise<{ locale: string }>;
}

export async function generateMetadata({
  params,
}: ResourcesPageProps): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'Feed' });

  return constructMetadata({
    title: t('resourcesTitle'),
    description: t('resourcesSubtitle'),
    locale,
    path: '/resources',
    type: 'website',
  });
}

export default async function PublicResourcesPage({
  params,
}: ResourcesPageProps) {
  const { locale } = await params;
  const data = await getPublicDhammaLibrary(locale);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-surface-base py-16 px-6 text-center text-sm text-ink-muted">
          {locale === 'en' ? 'Loading Dhamma Library...' : '載入法寶文庫中...'}
        </div>
      }
    >
      <DhammaLibraryClient data={data} locale={locale} />
    </Suspense>
  );
}