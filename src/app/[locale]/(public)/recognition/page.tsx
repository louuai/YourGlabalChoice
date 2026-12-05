import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BadgeCheck, FileStack, MessagesSquare, StampIcon } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Reveal } from '@/components/motion';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import {
  RECOGNITION_ROUTES,
  RECOGNITION_STEPS,
  type RecognitionStep,
} from '@/config/recognition';

/**
 * "WHY CHINA?"
 * ============
 *
 * The question every applicant asks before any other, and the page the header
 * button points at.
 *
 * WHAT IS AND IS NOT SAID HERE
 *
 * Every claim is one the agency already makes on its own site. In particular
 * this page never states that a given country will recognise a given degree —
 * that is a decision belonging to a professional body in the country the
 * student wants to work in, it varies enormously, and a study-abroad site that
 * asserts it is writing a cheque somebody else has to honour. What the page
 * says instead is what China offers, and what the agency does about it.
 *
 * THE TABLE IS A TABLE, not a grid of divs, because it is one: five claims
 * compared across three columns. Screen readers announce the row heading with
 * each cell, which a div grid cannot do. It scrolls inside its own container
 * on small screens rather than making the page scroll sideways.
 *
 * RTL: Arabic is this site's first language, so this file uses logical
 * properties only — `text-start`, `ms-`, `ps-`. No `left`, `right`, `ml-`
 * or `pl-` anywhere.
 */

const STEP_ICON: Record<RecognitionStep, LucideIcon> = {
  consultation: MessagesSquare,
  file: FileStack,
  visa: StampIcon,
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'recognition' });
  return buildMetadata({
    locale,
    path: '/recognition',
    title: t('title'),
    description: t('subtitle'),
  });
}

export default async function RecognitionPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('recognition');

  return (
    <>
      <PageHeader eyebrow={t('eyebrow')} title={t('title')} description={t('subtitle')}>
        <div>
          <Badge variant="accent" size="lg" className="gap-2">
            <BadgeCheck aria-hidden />
            {t('accreditation')}
          </Badge>
        </div>
      </PageHeader>

      {/* ---- 1. the question, answered ---------------------------------- */}
      <Section spacing="sm">
        <Container>
          <Reveal>
            <div className="border-s-4 border-accent bg-card p-6 shadow-soft md:p-8">
              <h2 className="text-2xl font-display font-normal">{t('question')}</h2>
              <p className="mt-4 max-w-prose text-lg leading-relaxed text-muted-foreground">
                {t('answer')}
              </p>
            </div>
          </Reveal>
        </Container>
      </Section>

      {/* ---- 2. the five routes ----------------------------------------- */}
      <Section spacing="sm" tone="sunken">
        <Container>
          <SectionHeading eyebrow={t('routes.eyebrow')} title={t('routes.title')} />

          <Reveal>
            {/* The table scrolls inside this box; the page never scrolls
                sideways because of it. */}
            <div className="mt-10 overflow-x-auto rounded-2xl border border-border bg-card shadow-soft">
              <table className="w-full min-w-[46rem] border-collapse text-start">
                <caption className="sr-only">{t('routes.title')}</caption>
                <thead>
                  <tr className="bg-surface-inverse text-surface-inverse-foreground">
                    <th scope="col" className="px-5 py-4 text-start text-xs font-semibold uppercase">
                      {t('routes.columns.country')}
                    </th>
                    <th scope="col" className="px-5 py-4 text-start text-xs font-semibold uppercase">
                      {t('routes.columns.system')}
                    </th>
                    <th scope="col" className="px-5 py-4 text-start text-xs font-semibold uppercase">
                      {t('routes.columns.mechanism')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {RECOGNITION_ROUTES.map((route) => (
                    <tr key={route.id} className="border-t border-border align-top">
                      <th scope="row" className="px-5 py-5 text-start text-sm font-semibold">
                        <span aria-hidden className="me-2">
                          {route.flags.join(' ')}
                        </span>
                        {t(`routes.items.${route.id}.country`)}
                      </th>
                      <td className="px-5 py-5">
                        {/* The board's own name for the procedure, in its own
                            script — see src/config/recognition.ts. */}
                        <Badge variant="info" size="md" className="whitespace-nowrap">
                          {route.system}
                        </Badge>
                      </td>
                      <td className="px-5 py-5 text-sm leading-relaxed text-muted-foreground">
                        {t(`routes.items.${route.id}.mechanism`)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Reveal>
        </Container>
      </Section>

      {/* ---- 3. the three steps ----------------------------------------- */}
      <Section spacing="sm">
        <Container>
          <SectionHeading eyebrow={t('steps.eyebrow')} title={t('steps.title')} />

          <ol className="mt-10 grid gap-5 md:grid-cols-3">
            {RECOGNITION_STEPS.map((step, index) => {
              const Icon = STEP_ICON[step];
              // `as="li"` rather than a wrapping div: only <li> is valid inside
              // <ol>, and the numbering here is semantic.
              return (
                <Reveal
                  key={step}
                  as="li"
                  delay={index * 0.08}
                  className="flex h-full flex-col gap-3 rounded-2xl border border-border bg-card p-6 shadow-soft"
                >
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent text-sm font-semibold text-accent-foreground"
                    >
                      {index + 1}
                    </span>
                    <Icon aria-hidden className="size-5 text-accent" />
                  </div>
                  <h3 className="text-base font-semibold">{t(`steps.items.${step}.title`)}</h3>
                  <p className="text-sm leading-relaxed text-muted-foreground">
                    {t(`steps.items.${step}.body`)}
                  </p>
                </Reveal>
              );
            })}
          </ol>
        </Container>
      </Section>

      {/* ---- 4. the document's closing note ------------------------------ */}
      <Section spacing="sm" tone="sunken">
        <Container>
          <Reveal>
            <div className="flex flex-col items-start gap-5 rounded-2xl border border-accent/25 bg-accent-soft p-8 md:p-10">
              <h2 className="text-2xl font-display font-normal">{t('cta.title')}</h2>
              <p className="max-w-prose text-base leading-relaxed">{t('cta.body')}</p>
              <div className="flex flex-wrap gap-3">
                <Button asChild>
                  <Link href={routes.apply}>{t('cta.action')}</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={routes.programs}>{t('cta.secondary')}</Link>
                </Button>
              </div>
            </div>
          </Reveal>
        </Container>
      </Section>
    </>
  );
}
