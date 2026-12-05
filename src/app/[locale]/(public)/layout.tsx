import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SiteHeader } from '@/components/layout/site-header';
import { SiteFooter } from '@/components/layout/site-footer';
import { ScrollProgress } from '@/components/motion';
import { JsonLd } from '@/components/shared/json-ld';
import { SkipLink } from '@/components/shared/skip-link';
import { LenisProvider } from '@/providers/lenis-provider';
import { organizationJsonLd } from '@/lib/seo';

/**
 * Marketing surface: smooth scrolling, sticky transparent header,
 * inverse footer, and organisation structured data.
 */
export default async function PublicLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('common');

  return (
    <LenisProvider>
      <SkipLink label={t('skipToContent')} />
      <JsonLd data={organizationJsonLd()} />
      <ScrollProgress />
      <SiteHeader />
      <main id="main" tabIndex={-1} className="flex min-h-dvh flex-col focus:outline-none">
        {children}
      </main>
      <SiteFooter />
    </LenisProvider>
  );
}
