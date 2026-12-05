import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { Card } from '@/components/ui/card';
import { VerifyForm } from '@/features/letters/components/verify-form';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'verify' });
  return buildMetadata({
    locale,
    path: '/verify',
    title: t('title'),
    description: t('subtitle'),
  });
}

export default async function VerifyPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ ref?: string }>;
}) {
  const { locale } = await params;
  const { ref } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations('verify');

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <Section spacing="md">
        <Container width="prose">
          <Card variant="premium" padding="lg">
            <VerifyForm defaultReference={ref ?? ''} />
          </Card>
        </Container>
      </Section>
    </>
  );
}
