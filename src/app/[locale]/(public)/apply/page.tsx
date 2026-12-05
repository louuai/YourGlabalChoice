import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { PageHeader } from '@/components/shared/page-header';
import { Section } from '@/components/shared/section';
import { Container } from '@/components/shared/container';
import { getRepositories } from '@/lib/data';
import {
  ApplyWizard,
  type ProgramOption,
} from '@/features/applications/components/apply-wizard';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'apply' });
  return buildMetadata({ locale, path: '/apply', title: t('title'), noIndex: true });
}

/**
 * THE STUDENT APPLICATION
 *
 * The public entry point of the whole product: everything the admin workspace
 * does downstream starts with this form.
 *
 * PROGRAMS COME FROM THE REPOSITORY, NOT FROM CONFIG
 *
 * `programs.list()` with an anonymous, non-admin context returns only
 * `is_active` rows — the same rule `programs_select_public` enforces in the
 * database. So an unpublished program is not merely hidden from the list, it
 * is not fetched, and the repository refuses an application against one even
 * if a stale tab submits its id.
 *
 * The `RepositoryContext` here is the narrowest one that exists: role
 * `partner` with no agency. That deliberately grants nothing — a partner with
 * no agency sees no students, no applications and no documents (see
 * `scopedStudents`) — while still reading the published catalogue. There is no
 * anonymous context type, and inventing one for a single read would be a new
 * abstraction for no gain.
 *
 * The wizard is a Client Component because a four-step form with file inputs
 * is client state. It receives a plain array; it does no fetching.
 */
export default async function ApplyPage({ params }: { params: Promise<{ locale: Locale }> }) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('apply');
  // The three academic categories, translated once for the option list.
  const tLevels = await getTranslations('programs.levels');

  const programs = await getRepositories().programs.list({ role: 'partner', agencyId: null });

  const options: ProgramOption[] = programs.map((program) => ({
    id: program.id,
    name: program.name,
    degree: program.degree,
    durationYears: program.durationYears,
    language: program.language,
    university: program.university,
    city: program.city,
    country: program.country,
    // Translated HERE, on the server, so the wizard never has to know how the
    // enum is spelled or which locale it is rendering.
    levelLabel: program.level ? tLevels(program.level) : null,
    speciality: program.speciality,
  }));

  return (
    <>
      <PageHeader title={t('title')} description={t('subtitle')} />

      <Section spacing="md">
        <Container>
          <ApplyWizard programs={options} locale={locale} />
        </Container>
      </Section>
    </>
  );
}
