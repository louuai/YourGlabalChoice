import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Stagger, StaggerItem } from '@/components/motion';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { getRepositories } from '@/lib/data';
import { formatMoney } from '@/lib/format';
import { CtaSection } from '@/features/marketing/components';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'programs' });
  return buildMetadata({
    locale,
    path: '/programs',
    title: t('title'),
    description: t('subtitle'),
  });
}

/**
 * Program specifications are gated behind `details.status` in
 * src/config/content.ts. Until the client confirms degree, duration, language
 * and intake, each program shows its name and a route to ask — never invented
 * numbers.
 */
/**
 * Reads the live catalogue, so it must not be statically cached — an admin
 * publishing a program has to be visible here on the next request.
 */
export const dynamic = 'force-dynamic';

export default async function ProgramsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations();
  // Narrowed once here rather than at each call site: the route only ever
  // matches a configured locale, and `formatMoney` needs the union.
  const currentLocale = locale as Locale;

  /**
   * The catalogue the admin manages, not a hardcoded list.
   *
   * This page still read `programs` from `config/content.ts` — three invented
   * entries with gradient placeholder images and details gated behind a
   * "publishable" flag. So a program an admin created and published appeared
   * on the landing page and in the application form, but not here, on the page
   * the header links to.
   *
   * `role: 'partner'` with no agency is the narrowest context available: it
   * sees no student data and only published programs, mirroring
   * `programs_select_public`.
   */
  const programs = await getRepositories().programs.list({ role: 'partner', agencyId: null });

  return (
    <>
      <PageHeader title={t('programs.title')} description={t('programs.subtitle')} />

      <Section spacing="md">
        <Container>
          {programs.length === 0 ? (
            // A real state: nothing is offered until an admin publishes it.
            <p className="rounded-2xl border border-dashed border-border px-6 py-12 text-center text-sm text-muted-foreground">
              {t('apply.program.noPrograms')}
            </p>
          ) : (
          <Stagger className="flex flex-col gap-6" stagger={0.1}>
            {programs.map((program) => (
              <StaggerItem key={program.id}>
                <Card variant="premium" padding="none" className="overflow-hidden">
                  <div className="grid md:grid-cols-12">
                    <div className="frame-tint relative aspect-16/10 bg-secondary md:col-span-4 md:aspect-auto">
                      {program.imageUrl && (
                        // Admin-supplied URL, any host: next/image would refuse
                        // it without a remotePatterns entry per domain.
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={program.imageUrl}
                          alt=""
                          className="absolute inset-0 size-full object-cover"
                        />
                      )}
                    </div>

                    <div className="flex flex-col gap-7 p-8 md:col-span-8 md:p-12">
                      <div className="flex flex-wrap items-center gap-3">
                        <h2 className="text-display-xs">{program.name}</h2>
                        {program.degree && <Badge variant="gold">{program.degree}</Badge>}
                      </div>

                      {program.description && (
                        <p className="max-w-prose leading-relaxed text-muted-foreground">
                          {program.description}
                        </p>
                      )}

                      {/*
                        Always rendered: the institution cell below is
                        unconditional, so this block never collapses. The grid
                        is four columns once a price exists and three when it
                        does not, rather than leaving a gap where a figure the
                        admin has not confirmed would go.
                      */}
                      <dl
                        className={
                          program.tariff.tuitionAmount !== null
                            ? 'grid gap-6 sm:grid-cols-4'
                            : 'grid gap-6 sm:grid-cols-3'
                        }
                      >
                          {program.durationYears && (
                            <div>
                              <dt className="text-2xs font-semibold uppercase text-muted-foreground">
                                {t('home.programs.duration')}
                              </dt>
                              <dd className="mt-1.5 text-lg">
                                {t('programs.years', { count: program.durationYears })}
                              </dd>
                            </div>
                          )}
                          {program.language && (
                            <div>
                              <dt className="text-2xs font-semibold uppercase text-muted-foreground">
                                {t('home.programs.language')}
                              </dt>
                              <dd className="mt-1.5 text-lg">{program.language}</dd>
                            </div>
                          )}
                          <div>
                            <dt className="text-2xs font-semibold uppercase text-muted-foreground">
                              {t('letters.institution')}
                            </dt>
                            <dd className="mt-1.5 text-lg">{program.city}, {program.country}</dd>
                          </div>
                          {program.tariff.tuitionAmount !== null && (
                            <div>
                              <dt className="text-2xs font-semibold uppercase text-muted-foreground">
                                {t('home.programs.tuition')}
                              </dt>
                              <dd className="mt-1.5 text-lg font-medium tabular-nums">
                                {formatMoney(
                                  program.tariff.tuitionAmount,
                                  program.tariff.tuitionCurrency,
                                  currentLocale,
                                )}
                                <span className="ms-1 text-2xs font-normal text-muted-foreground">
                                  {t('home.programs.perYear')}
                                </span>
                              </dd>
                            </div>
                          )}
                        </dl>

                      <div className="mt-auto flex flex-wrap gap-3">
                        <Button asChild size="lg">
                          <Link href={routes.apply}>{t('common.applyNow')}</Link>
                        </Button>
                        <Button asChild variant="outline" size="lg">
                          <Link href={routes.contact}>{t('programs.detailsCta')}</Link>
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              </StaggerItem>
            ))}
          </Stagger>
          )}
        </Container>
      </Section>

      <CtaSection />
    </>
  );
}
