import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { siteConfig } from '@/config/site';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'nav' });
  return buildMetadata({ locale, path: '/privacy', title: t('privacy'), noIndex: true });
}

export default async function LegalPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('nav');

  return (
    <>
      <PageHeader title={t('privacy')} />
      <Section spacing="md">
        <Container width="prose">
          <p className="text-lg leading-relaxed text-muted-foreground">
            Placeholder document. Replace with counsel-reviewed copy before launch.
            Controller: {siteConfig.legalName}, {siteConfig.contact.address.value}.
          </p>
        </Container>
      </Section>
    </>
  );
}
