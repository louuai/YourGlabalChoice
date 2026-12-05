import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  CalendarCheck,
  FileCheck2,
  Home,
  LifeBuoy,
  Plane,
  Scale,
  ShieldCheck,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Reveal, ImageReveal } from '@/components/motion';
import { Stat } from '@/components/shared/stat';
import { published, statistics } from '@/config/content';
import { siteConfig } from '@/config/site';
import { media } from '@/config/media';
import {
  ABOUT_COMMITMENTS,
  ABOUT_PHASES,
  type AboutCommitment,
  type AboutPhase,
} from '@/config/about';

/**
 * Icons live here rather than in the config, so an id that names no icon is a
 * compile error instead of a blank square. See src/config/about.ts for where
 * every sentence on this page comes from — the signed study contract, and
 * nothing else.
 */
const PHASE_ICON: Record<AboutPhase, LucideIcon> = {
  admission: FileCheck2,
  visa: Plane,
  arrival: Home,
};

const COMMITMENT_ICON: Record<AboutCommitment, LucideIcon> = {
  protection: ShieldCheck,
  accountability: Scale,
  emergency: LifeBuoy,
  duration: CalendarCheck,
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'about' });
  return buildMetadata({ locale, path: '/about', title: t('title'), description: t('subtitle') });
}

export default async function AboutPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('about');
  const tStats = await getTranslations();
  // Empty until the client verifies a figure — see src/config/content.ts.
  const figures = published(statistics);

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <Section spacing="md">
        <Container>
          <div className="grid gap-14 lg:grid-cols-12 lg:gap-16">
            <Reveal className="lg:col-span-7">
              <p className="max-w-prose text-xl leading-relaxed">{t('body')}</p>
              {figures.length > 0 && (
                <dl className="mt-12 grid grid-cols-2 gap-10">
                  {figures.map((figure) => (
                    <Stat
                      key={figure.id}
                      value={figure.value}
                      suffix={figure.suffix}
                      label={tStats(figure.labelKey)}
                    />
                  ))}
                </dl>
              )}
            </Reveal>

            <Reveal direction="left" delay={0.1} className="lg:col-span-5">
              <ImageReveal
                src={media.library.src}
                alt={siteConfig.university.name}
                width={media.library.width}
                height={media.library.height}
                sizes="(max-width: 1024px) 100vw, 40vw"
                className="aspect-3/4 w-full shadow-premium"
              />
            </Reveal>
          </div>
        </Container>
      </Section>

      {/* ---- the mission, as the contract states it --------------------- */}
      <Section spacing="sm" tone="sunken">
        <Container>
          <Reveal>
            <div className="max-w-3xl">
              <SectionHeading
                eyebrow={t('mission.eyebrow')}
                title={t('mission.title')}
                description={t('mission.body')}
              />
            </div>
          </Reveal>
        </Container>
      </Section>

      {/* ---- the three phases of the service ---------------------------- */}
      <Section spacing="sm">
        <Container>
          <SectionHeading eyebrow={t('phases.eyebrow')} title={t('phases.title')} />

          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {ABOUT_PHASES.map((phase, index) => {
              const Icon = PHASE_ICON[phase];
              return (
                <Reveal
                  key={phase}
                  as="li"
                  delay={index * 0.08}
                  className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-6 shadow-soft"
                >
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-secondary text-sm font-semibold"
                    >
                      {index + 1}
                    </span>
                    <Icon aria-hidden className="size-5 text-accent" />
                  </div>
                  <h3 className="text-base font-semibold">{t(`phases.items.${phase}.title`)}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t(`phases.items.${phase}.body`)}
                  </p>
                </Reveal>
              );
            })}
          </ol>
        </Container>
      </Section>

      {/* ---- what the signed contract commits the company to ------------ */}
      <Section spacing="sm" tone="sunken">
        <Container>
          <SectionHeading
            eyebrow={t('commitments.eyebrow')}
            title={t('commitments.title')}
            description={t('commitments.description')}
          />

          <ul className="mt-10 grid gap-5 md:grid-cols-2">
            {ABOUT_COMMITMENTS.map((commitment, index) => {
              const Icon = COMMITMENT_ICON[commitment];
              return (
                <Reveal
                  key={commitment}
                  as="li"
                  delay={index * 0.06}
                  className="flex h-full gap-4 rounded-2xl border border-border bg-card p-6 shadow-soft"
                >
                  <Icon aria-hidden className="size-5 shrink-0 text-accent" />
                  <div className="flex flex-col gap-2">
                    <h3 className="text-base font-semibold">
                      {t(`commitments.items.${commitment}.title`)}
                    </h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {t(`commitments.items.${commitment}.body`)}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </ul>

          {/* Says where these came from. A commitment with no source is a
              slogan; this one names the document the student signs. */}
          <Reveal>
            <p className="mt-8 max-w-prose text-xs leading-relaxed text-muted-foreground">
              {t('commitments.source')}
            </p>
          </Reveal>
        </Container>
      </Section>
    </>
  );
}
