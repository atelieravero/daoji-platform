import type { Metadata } from 'next';
import React from 'react';

export const metadata: Metadata = {
  title: 'Daoji Admin',
  description:
    'Daoji Platform administrative workspace for Maggapaṭipadā Meditation Centre.',
  robots: {
    index: false,
    follow: false,
  },
};

export default function AdminRootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}
