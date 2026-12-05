import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { Stagger, StaggerItem } from '@/components/motion';
import { CtaSection, FaqSection } from '@/features/marketing/components';
import { journeyStages } from '@/config/content';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'admissions' });
  return buildMetadata({
    locale,
    path: '/admissions',
    title: t('title'),
    description: t('subtitle'),
  });
}

export default async function AdmissionsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();

  return (
    <>
      <PageHeader
        title={t('admissions.title')}
        description={t('admissions.subtitle')}
      />

      <Section spacing="md">
        <Container>
          <Stagger className="grid gap-x-10 gap-y-14 md:grid-cols-2 lg:grid-cols-3" stagger={0.09}>
            {journeyStages.map((step) => (
              <StaggerItem key={step.id} className="flex flex-col gap-4">
                <span className="tabular text-display-sm leading-none text-gold/45">
                  {String(step.id).padStart(2, '0')}
                </span>
                <h2 className="text-xl font-medium tracking-[-0.02em]">
                  {t(step.titleKey)}
                </h2>
                <p className="leading-relaxed text-muted-foreground">{t(step.bodyKey)}</p>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </Section>

      <FaqSection />
      <CtaSection />
    </>
  );
}
