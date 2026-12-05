import { useTranslations } from 'next-intl';
import { MessageCircleQuestion } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { Reveal } from '@/components/motion';
import { JsonLd } from '@/components/shared/json-ld';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { faqKeys } from '@/config/content';

export function FaqSection() {
  const t = useTranslations('home.faq');

  const faqJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqKeys.map((key) => ({
      '@type': 'Question',
      name: t(`q${key}`),
      acceptedAnswer: { '@type': 'Answer', text: t(`a${key}`) },
    })),
  };

  return (
    <Section tone="sunken" spacing="md" id="faq">
      <JsonLd data={faqJsonLd} />
      <Container>
        <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
          <div className="lg:col-span-4">
            <div className="lg:sticky lg:top-32">
              <Reveal>
                <SectionHeading
                  eyebrow={t('eyebrow')}
                  title={
                    <>
                      {t('titleLead')}{' '}
                      <span className="accent-serif text-primary">{t('titleEmphasis')}</span>
                    </>
                  }
                  size="lg"
                />
              </Reveal>

              <Reveal delay={0.1} className="mt-10">
                <div className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-card p-6">
                  <span className="inline-flex size-11 items-center justify-center rounded-xl bg-accent-soft text-accent">
                    <MessageCircleQuestion className="size-5" />
                  </span>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t('helpBody')}
                  </p>
                  <Button asChild variant="outline" size="sm">
                    <Link href={routes.contact}>{t('helpCta')}</Link>
                  </Button>
                </div>
              </Reveal>
            </div>
          </div>

          <Reveal delay={0.08} className="lg:col-span-8">
            <Accordion type="single" collapsible className="w-full">
              {faqKeys.map((key) => (
                <AccordionItem key={key} value={`faq-${key}`}>
                  <AccordionTrigger>{t(`q${key}`)}</AccordionTrigger>
                  <AccordionContent>{t(`a${key}`)}</AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Reveal>
        </div>
      </Container>
    </Section>
  );
}
