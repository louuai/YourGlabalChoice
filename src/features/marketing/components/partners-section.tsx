import { useTranslations } from 'next-intl';
import { Activity, ArrowRight, FolderCheck, ShieldCheck } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Button } from '@/components/ui/button';
import { Reveal, Stagger, StaggerItem } from '@/components/motion';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { partnerBenefits } from '@/config/content';

const icons: Record<string, LucideIcon> = {
  shield: ShieldCheck,
  files: FolderCheck,
  activity: Activity,
};

/**
 * PARTNER AGENCIES
 *
 * The site has two audiences and they want different things. Rather than
 * splitting the whole page, agencies get one clearly-addressed band late on —
 * after the trust case has been made to everyone.
 */
export function PartnersSection() {
  const t = useTranslations();

  return (
    <Section tone="default" spacing="md">
      <Container>
        <div className="overflow-hidden rounded-4xl border border-border bg-surface-sunken">
          <div className="grid lg:grid-cols-12">
            <div className="flex flex-col justify-center gap-8 p-9 md:p-14 lg:col-span-6">
              <Reveal>
                <SectionHeading
                  eyebrow={t('home.partners.eyebrow')}
                  title={
                    <>
                      {t('home.partners.titleLead')}{' '}
                      <span className="accent-serif text-primary">
                        {t('home.partners.titleEmphasis')}
                      </span>
                    </>
                  }
                  description={t('home.partners.subtitle')}
                />
              </Reveal>

              <Reveal delay={0.1}>
                <div className="flex flex-wrap gap-3">
                  <Button asChild size="lg">
                    <Link href={routes.partners}>
                      {t('home.partners.primaryCta')}
                      <ArrowRight className="rtl:rotate-180" />
                    </Link>
                  </Button>
                  <Button asChild variant="outline" size="lg">
                    <Link href={routes.login}>{t('nav.partnerLogin')}</Link>
                  </Button>
                </div>
              </Reveal>
            </div>

            <Stagger
              className="flex flex-col border-t border-border lg:col-span-6 lg:border-s lg:border-t-0"
              stagger={0.1}
            >
              {partnerBenefits.map((benefit) => {
                const Icon = icons[benefit.icon] ?? ShieldCheck;
                return (
                  <StaggerItem
                    key={benefit.id}
                    className="flex gap-5 border-b border-border p-9 last:border-b-0 md:p-11"
                  >
                    <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-xl bg-accent-soft text-accent">
                      <Icon className="size-5" />
                    </span>
                    <div className="flex flex-col gap-1.5">
                      <h3 className="text-lg font-medium tracking-[-0.02em]">
                        {t(benefit.titleKey)}
                      </h3>
                      <p className="leading-relaxed text-muted-foreground">
                        {t(benefit.bodyKey)}
                      </p>
                    </div>
                  </StaggerItem>
                );
              })}
            </Stagger>
          </div>
        </div>
      </Container>
    </Section>
  );
}
