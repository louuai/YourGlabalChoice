import { getLocale, getTranslations } from 'next-intl/server';
import { ArrowUpRight } from 'lucide-react';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { SectionHeading } from '@/components/shared/section-heading';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Reveal, Stagger, StaggerItem } from '@/components/motion';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { getRepositories } from '@/lib/data';
import { formatMoney } from '@/lib/format';
import type { Locale } from '@/i18n/routing';

/**
 * PROGRAMS, FROM THE CATALOGUE THE ADMIN MANAGES
 * ==============================================
 *
 * This section used to render a hardcoded list in `config/content.ts` with
 * invented durations gated behind a "publishable" flag. It now reads the same
 * `programs` table the admin edits and the application form offers, so there
 * is ONE catalogue: publish a program and it appears here, on `/apply`, and in
 * the admin table. Withdraw it and it leaves all three — while every existing
 * case keeps showing it.
 *
 * Nothing is invented any more. A field is rendered when the admin filled it
 * in and omitted when they did not, rather than shown as a placeholder.
 *
 * ANONYMOUS CONTEXT
 *
 * `role: 'partner'` with no agency is the narrowest context that exists: it
 * sees no students, no applications and no documents, and only published
 * programs — mirroring `programs_select_public` in the RLS migration. There is
 * no anonymous context type, and adding one for a single read would be an
 * abstraction for its own sake.
 *
 * The section renders nothing at all when the catalogue is empty. A marketing
 * block announcing zero programs is worse than no block.
 */
export async function ProgramsSection() {
  const t = await getTranslations();
  // The price is a number and has to be written the way the reader writes
  // numbers — "3 500 $" in French, "$3,500" in English. `getLocale` rather than
  // a prop, because every other string on this card already comes from the
  // request's locale and threading one through would be the odd one out.
  const locale = (await getLocale()) as Locale;

  const programs = await getRepositories().programs.list({ role: 'partner', agencyId: null });
  if (programs.length === 0) return null;

  return (
    <Section tone="default" spacing="md">
      <Container>
        <Reveal>
          <SectionHeading
            eyebrow={t('home.programs.eyebrow')}
            title={
              <>
                {t('home.programs.titleLead')}{' '}
                <span className="accent-serif text-primary">
                  {t('home.programs.titleEmphasis')}
                </span>
              </>
            }
            description={t('home.programs.subtitle')}
            size="lg"
            className="max-w-3xl"
            actions={
              <Button asChild variant="outline">
                <Link href={routes.apply}>{t('apply.title')}</Link>
              </Button>
            }
          />
        </Reveal>

        <Stagger className="mt-16 grid gap-6 md:grid-cols-3" stagger={0.12}>
          {programs.map((program) => (
            <StaggerItem key={program.id}>
              <Link
                href={routes.apply}
                className="group/card block h-full rounded-3xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4"
              >
                <article className="flex h-full flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-soft transition-[transform,box-shadow,border-color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/card:-translate-y-1.5 group-hover/card:border-accent/25 group-hover/card:shadow-premium">
                  <div className="frame-tint relative aspect-16/11 overflow-hidden bg-secondary">
                    {program.imageUrl && (
                      // A plain <img>: the URL is admin-supplied and may point
                      // at any host, which next/image refuses without a
                      // remotePatterns entry per domain.
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={program.imageUrl}
                        alt=""
                        className="absolute inset-0 size-full object-cover transition-transform duration-[900ms] ease-[cubic-bezier(0.16,1,0.3,1)] group-hover/card:scale-[1.06] motion-reduce:transition-none motion-reduce:group-hover/card:scale-100"
                      />
                    )}
                    {program.degree && (
                      <Badge variant="inverse" className="absolute end-4 top-4 z-10 backdrop-blur-md">
                        {program.degree}
                      </Badge>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col gap-5 p-7">
                    <div className="flex items-start justify-between gap-4">
                      <h3 className="text-2xl font-medium tracking-[-0.025em]">{program.name}</h3>
                      <ArrowUpRight
                        aria-hidden
                        className="mt-1 size-5 shrink-0 text-muted-foreground transition-[transform,color] duration-300 group-hover/card:-translate-y-0.5 group-hover/card:text-accent motion-reduce:transition-none rtl:-scale-x-100"
                      />
                    </div>

                    {program.description && (
                      <p className="text-sm leading-relaxed text-muted-foreground">
                        {program.description}
                      </p>
                    )}

                    {(program.durationYears || program.language ||
                      program.tariff.tuitionAmount !== null) && (
                      <dl className="mt-auto flex flex-col gap-0 text-sm">
                        {program.durationYears && (
                          <div className="flex items-center justify-between border-b border-border py-3 last:border-b-0">
                            <dt className="text-muted-foreground">{t('home.programs.duration')}</dt>
                            <dd>{t('programs.years', { count: program.durationYears })}</dd>
                          </div>
                        )}
                        {program.language && (
                          <div className="flex items-center justify-between border-b border-border py-3 last:border-b-0">
                            <dt className="text-muted-foreground">{t('home.programs.language')}</dt>
                            <dd>{program.language}</dd>
                          </div>
                        )}
                        {/*
                          THE PRICE, and only when the admin actually set one.
                          A row reading "Tuition —" tells a prospective student
                          nothing and invites them to assume the worst; the row
                          is simply absent until there is a figure, which is how
                          every other field on this card already behaves.

                          It comes last on purpose: duration and language are
                          what a student filters on, price is what they decide
                          on, and a decision belongs at the bottom of a card
                          whose whole surface is a link to the form.
                        */}
                        {program.tariff.tuitionAmount !== null && (
                          <div className="flex items-center justify-between border-b border-border py-3 last:border-b-0">
                            <dt className="text-muted-foreground">{t('home.programs.tuition')}</dt>
                            <dd className="font-medium tabular-nums">
                              {formatMoney(program.tariff.tuitionAmount, program.tariff.tuitionCurrency, locale)}
                              <span className="ms-1 text-2xs font-normal text-muted-foreground">
                                {t('home.programs.perYear')}
                              </span>
                            </dd>
                          </div>
                        )}
                      </dl>
                    )}

                    <p className="text-2xs text-muted-foreground">
                      {program.university} · {program.city}, {program.country}
                    </p>
                  </div>
                </article>
              </Link>
            </StaggerItem>
          ))}
        </Stagger>
      </Container>
    </Section>
  );
}
