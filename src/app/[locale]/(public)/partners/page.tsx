import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Building2, FileCheck2, ShieldCheck } from 'lucide-react';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Reveal, Stagger, StaggerItem } from '@/components/motion';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { PartnerRegistrationForm } from '@/features/agencies/components/partner-registration-form';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'partners' });
  return buildMetadata({
    locale,
    path: '/partners',
    title: t('title'),
    description: t('subtitle'),
  });
}

export default async function PartnersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('partners');
  const tCommon = await getTranslations('common');
  const tAuth = await getTranslations('auth');

  const benefits = [
    { icon: ShieldCheck, title: t('benefit1Title'), body: t('benefit1Body') },
    { icon: FileCheck2, title: t('benefit2Title'), body: t('benefit2Body') },
    { icon: Building2, title: t('benefit3Title'), body: t('benefit3Body') },
  ];

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <Section spacing="md">
        <Container>
          <Stagger className="grid gap-6 md:grid-cols-3" stagger={0.1}>
            {benefits.map((benefit) => (
              <StaggerItem key={benefit.title}>
                <Card variant="premium" padding="lg" className="h-full">
                  <span className="mb-6 inline-flex size-12 items-center justify-center rounded-2xl bg-accent/12 text-gold-700">
                    <benefit.icon className="size-5" />
                  </span>
                  <h2 className="mb-3 text-xl font-medium tracking-tight">{benefit.title}</h2>
                  <p className="leading-relaxed text-muted-foreground">{benefit.body}</p>
                </Card>
              </StaggerItem>
            ))}
          </Stagger>
        </Container>
      </Section>

      {/*
        THE REGISTRATION FORM, not a link to /register.
        It used to send agencies to the STUDENT signup, which creates a
        `student` account with no agency — so an agency that followed the
        button ended up with an account that could never become a partner
        workspace, and no way to say who they were.

        The form registers the company and the person in one submission. It
        grants no access: the agency is created `pending` and an admin
        activates it. See `register_partner_agency()` for why that is enforced
        in the database rather than here.
      */}
      <Section tone="sunken" spacing="md" id="apply">
        <Container>
          <Reveal>
            <div className="mx-auto mb-10 flex max-w-2xl flex-col items-center gap-4 text-center">
              <h2 className="font-display text-display-sm">{t('applyTitle')}</h2>
              <p className="text-lg leading-relaxed text-muted-foreground">{t('applyBody')}</p>
            </div>
          </Reveal>

          <Reveal>
            <PartnerRegistrationForm />
          </Reveal>

          <Reveal>
            <div className="mx-auto mt-8 flex max-w-2xl flex-col items-center gap-3 text-center">
              <p className="text-sm text-muted-foreground">{t('register.alreadyRegistered')}</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Button asChild variant="outline">
                  <Link href={routes.login}>{tAuth('signIn')}</Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link href={routes.contact}>{tCommon('talkToAdvisor')}</Link>
                </Button>
              </div>
            </div>
          </Reveal>
        </Container>
      </Section>
    </>
  );
}
