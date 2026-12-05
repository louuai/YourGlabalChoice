import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Mail, MapPin, Phone } from 'lucide-react';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { Card } from '@/components/ui/card';
import { Reveal } from '@/components/motion';
import { ContactForm } from '@/features/contact/components/contact-form';
import { publishedContact } from '@/config/site';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'contact' });
  return buildMetadata({
    locale,
    path: '/contact',
    title: t('title'),
    description: t('subtitle'),
  });
}

export default async function ContactPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('contact');

  const { email, phone, address } = publishedContact();
  const details = [
    { icon: Mail, label: email.value, href: `mailto:${email.value}`, show: email.published },
    { icon: Phone, label: phone.value, href: `tel:${phone.value}`, show: phone.published },
    { icon: MapPin, label: address.value, href: null, show: address.published },
  ].filter((row) => row.show);

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <Section spacing="md">
        <Container>
          <div className="grid gap-12 lg:grid-cols-12 lg:gap-16">
            <Reveal className="lg:col-span-7">
              <Card variant="premium" padding="lg">
                <ContactForm />
              </Card>
            </Reveal>

            <Reveal direction="left" delay={0.1} className="lg:col-span-5">
              <ul className="flex flex-col gap-6">
                {details.map((detail) => (
                  <li key={detail.label} className="flex items-start gap-4">
                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
                      <detail.icon className="size-4.5" />
                    </span>
                    {detail.href ? (
                      <a
                        href={detail.href}
                        className="pt-2.5 text-lg transition-colors hover:text-accent-hover"
                      >
                        {detail.label}
                      </a>
                    ) : (
                      <span className="pt-2.5 text-lg">{detail.label}</span>
                    )}
                  </li>
                ))}
              </ul>
            </Reveal>
          </div>
        </Container>
      </Section>
    </>
  );
}
