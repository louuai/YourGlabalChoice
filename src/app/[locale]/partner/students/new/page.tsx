import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { AgencyAccessNotice } from '@/features/agencies/components/agency-access-notice';
import { Card } from '@/components/ui/card';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import {
  ApplyWizard,
  type ProgramOption,
} from '@/features/applications/components/apply-wizard';
import { submitPartnerApplication } from '@/features/partners/server/actions';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * PARTNER — REGISTER A STUDENT
 *
 * The agency's reason to exist in this product: it is a SOURCE OF STUDENTS,
 * and this is where one enters the system. The form is the public applicant's
 * form — literally the same component — because an application filed by an
 * agency and one filed by a student must be the same object by the time an
 * admin opens it.
 *
 * WHAT MAKES IT THE AGENCY'S STUDENT IS NOT ON THIS PAGE. There is no agency
 * picker, no hidden input, and nothing in the FormData that names an agency.
 * `submitPartnerApplication` reads it from the session, the repository scopes
 * by it, and `submit_partner_application()` re-derives it from
 * `current_agency_id()` inside the database. Three independent derivations,
 * none of them reachable from the browser.
 *
 * THE CATALOGUE IS READ WITH THE PARTNER'S OWN CONTEXT, so the programs
 * offered here are exactly the published ones — the same rule
 * `programs_select_public` enforces, not a copy of it.
 */
export default async function PartnerNewStudentPage({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireRole('partner');
  const ctx = repositoryContext(user);
  const tp = await getTranslations('partner');
  const tLevels = await getTranslations('programs.levels');

  const programs = await getRepositories().programs.list(ctx);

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
      <DashboardPageHeader title={tp('intake.title')} description={tp('intake.subtitle')} />
      <MockDataNotice />
      {/*
        A pending or suspended agency cannot file a student — the database
        refuses it — so the notice belongs above the form rather than as the
        error they meet after typing everything in.
      */}
      <AgencyAccessNotice />

      <Card variant="surface" className="mt-2">
        <ApplyWizard
          programs={options}
          locale={locale}
          action={submitPartnerApplication}
          variant="partner"
          errorNamespace="partner.intake.errors"
          successNamespace="partner.intake.success"
        />
      </Card>
    </>
  );
}
