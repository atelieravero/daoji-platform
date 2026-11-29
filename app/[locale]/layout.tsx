import React from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import PublicShell from '@/components/shared/PublicShell';
import AudioPlayerProvider from '@/components/public/audio/AudioPlayerProvider';
import GlobalAudioBar from '@/components/public/audio/GlobalAudioBar';

const fetchDynamicNavItems = async () => {
  return [
    { href: '/lineage', label: { en: 'Our Lineage', zh: '傳承與歷史' } },
    { href: '/teachings', label: { en: 'Core Teachings', zh: '核心教義' } }
  ];
};

const fetchReservedFooterPages = async () => {
  return [
    { href: '/privacy', label: { en: 'Privacy Policy', zh: '隱私政策' } },
    { href: '/contact', label: { en: 'Contact Us', zh: '聯絡我們' } }
  ];
};

export default async function LocaleLayout({
  children,
  params
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }> | { locale: string };
}) {
  const resolvedParams = typeof (params as any).then === 'function' ? await params : params;
  const locale = (resolvedParams as any).locale;

  setRequestLocale(locale);

  const messages = await getMessages();
  const dynamicAboutPages = await fetchDynamicNavItems();
  const footerPages = await fetchReservedFooterPages();

  return (
    <NextIntlClientProvider messages={messages} locale={locale}>
      <AudioPlayerProvider>
        <PublicShell
          dynamicAboutPages={dynamicAboutPages}
          footerPages={footerPages}
          locale={locale as 'en' | 'zh'}
          dictionary={messages}
        >
          {children}
        </PublicShell>
        <GlobalAudioBar locale={locale} />
      </AudioPlayerProvider>
    </NextIntlClientProvider>
  );
}