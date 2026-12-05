import type { Metadata, Viewport } from 'next';
import { notFound } from 'next/navigation';
import { NextIntlClientProvider, hasLocale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { routing, getDirection, localeMeta, type Locale } from '@/i18n/routing';
import { AppProviders } from '@/providers';
import { fontVariables } from '@/lib/fonts';
import { buildMetadata } from '@/lib/seo';
import { cn } from '@/lib/utils';
import '../globals.css';

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fbfaf7' },
    { media: '(prefers-color-scheme: dark)', color: '#0b1524' },
  ],
  width: 'device-width',
  initialScale: 1,
  colorScheme: 'light',
};

/** Pre-render every locale at build time. */
export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) return buildMetadata();
  return buildMetadata({ locale: locale as Locale });
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;

  if (!hasLocale(routing.locales, locale)) notFound();

  // Enables static rendering for this locale segment.
  setRequestLocale(locale);

  const typedLocale = locale as Locale;

  return (
    <html
      lang={localeMeta[typedLocale].htmlLang}
      dir={getDirection(typedLocale)}
      suppressHydrationWarning
    >
      <body className={cn(fontVariables, 'min-h-dvh')}>
        <NextIntlClientProvider>
          <AppProviders>{children}</AppProviders>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
