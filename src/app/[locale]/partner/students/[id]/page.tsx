import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowLeft, FileText, FolderOpen, Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/states';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { CrmSection, CrmField } from '@/components/dashboard/crm-section';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { buildDossier, resolveEducationBackground } from '@/features/cases/requirements';
import { PartnerDossier } from '@/features/partners/components/partner-dossier';
import { PartnerNextActionLabel } from '@/features/partners/components/partner-next-action';
import { factsFromDossier, partnerNextAction } from '@/features/partners/next-action';
import { formatDate } from '@/lib/format';
import type { Locale } from '@/i18n/routing';
import type { DocumentStatus } from '@/types';

export const dynamic = 'force-dynamic';

const documentTone: Record<DocumentStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
};

/**
 * PARTNER — STUDENT DETAIL
 *
 * `getById` returns null for a student outside this partner's agency, and this
 * renders `notFound()` for null. So a partner who guesses another agency's
 * student id gets the same 404 as one who guesses a nonexistent id — the page
 * cannot be used to discover which ids are real.
 *
 * Deliberately absent compared with the admin view of the same student:
 *  · Email and phone. An agency contacts its students through its own records.
 *  · Date of birth and passport number — identity data, admin-only.
 *  · Every mutation EXCEPT ONE. No stage control, no document review, no
 *    letter action. Those are missing because the repository would refuse
 *    them anyway; the absent buttons are a courtesy, not the control.
 *
 * THE ONE MUTATION IS UPLOADING A DOCUMENT, and it is the reason this page
 * exists for an agency at all: the dossier is what the agency owes, and being
 * able to see what is missing without being able to supply it is a status
 * board rather than a workspace. `PartnerDossier` handles it; the checklist it
 * renders is `buildDossier()`, the same function the admin sees, so the two
 * roles never disagree about what is outstanding.
 */
export default async function PartnerStudentDetailPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireRole('partner');
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const detail = await repos.students.getById(ctx, id);
  if (!detail) notFound();

  const [applications, documents] = await Promise.all([
    repos.applications.listByStudent(ctx, id),
    repos.documents.listByStudent(ctx, id),
  ]);

  const t = await getTranslations('crm');
  const tp = await getTranslations('partner');
  const { student } = detail;
  const application = applications[0] ?? null;

  /**
   * The checklist, built server-side by the SAME function the admin screen
   * calls. The background comes from the stored column, not from a guess
   * reconstructed out of what happens to have been uploaded — see
   * `resolveEducationBackground` for why inferring it was circular.
   */
  const background = resolveEducationBackground(
    application?.education_background ?? null,
    documents,
  );
  const dossier = buildDossier(documents, background);

  /**
   * What the agency should do next — derived from the stage the application
   * already has and the checklist above, never stored. See
   * `features/partners/next-action.ts` for why this is not `nextActionFor()`,
   * which answers the same question in admin verbs.
   */
  const action = partnerNextAction(
    application?.stage ?? student.status,
    factsFromDossier(dossier),
  );

  const dossierCounts = [
    { key: 'approved', value: dossier.approved, tone: 'text-success' },
    { key: 'pending', value: dossier.pending, tone: 'text-gold-deep' },
    { key: 'rejected', value: dossier.rejected, tone: 'text-destructive' },
    {
      key: 'missing',
      // Mandatory slots only. An unfilled optional slot is not an outstanding
      // task, and counting it would make every dossier look incomplete.
      value: dossier.slots.filter((slot) => slot.mandatory && slot.status === 'missing').length,
      tone: 'text-muted-foreground',
    },
  ] as const;

  // The timeline lives on the application detail, which is scoped the same way.
  const applicationDetail = application
    ? await repos.applications.getById(ctx, application.id)
    : null;
  const timeline = applicationDetail?.timeline ?? [];

  return (
    <>
      <Button asChild variant="ghost" size="sm" className="-ms-2 mb-4">
        <Link href={routes.partner.students}>
          <ArrowLeft aria-hidden className="rtl:rotate-180" />
          {tp('students.backToList')}
        </Link>
      </Button>

      <MockDataNotice />

      <Card variant="surface" padding="lg" className="mb-6">
        <div className="flex flex-col gap-3">
          <h1 className="text-2xl font-medium tracking-[-0.02em] md:text-3xl">
            {student.full_name}
          </h1>
          <div className="flex flex-wrap items-center gap-2">
            <StageBadge stage={student.status} />
            {application && (
              <span className="tabular font-mono text-xs text-muted-foreground">
                {application.reference}
              </span>
            )}
          </div>

          {/* THE ANSWER TO "what do I do now", above everything else on the
              page. An agency that has to read a checklist to work out whether
              anything is owed will not read it. */}
          <div
            className={
              action.needsPartner
                ? 'rounded-xl border border-destructive/35 bg-destructive/8 px-4 py-3'
                : 'rounded-xl border border-border bg-secondary/50 px-4 py-3'
            }
          >
            <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {tp('columns.nextAction')}
            </p>
            <PartnerNextActionLabel action={action} className="mt-1" />
          </div>

          {/* The dossier in four numbers: what is done, what is with YCG, what
              came back, and what was never supplied. */}
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {dossierCounts.map((count) => (
              <div
                key={count.key}
                className="rounded-xl border border-border bg-card px-3 py-2"
              >
                <dt className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                  {tp(`dossier.${count.key}`)}
                </dt>
                <dd className={`tabular mt-0.5 font-display text-2xl leading-none ${count.tone}`}>
                  {count.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-6 xl:col-span-8">
          <CrmSection title={t('detail.studentSummary')} icon={Users}>
            <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
              <CrmField label={t('columns.student')} value={student.full_name} />
              <CrmField label={t('detail.nationality')} value={student.nationality} />
              <CrmField label={t('columns.stage')} value={t(`stage.${student.status}`)} />
              <CrmField
                label={t('columns.created')}
                value={formatDate(student.created_at, locale)}
              />
            </dl>
          </CrmSection>

          <CrmSection title={tp('dossier.title')} icon={FolderOpen}>
            <PartnerDossier studentId={student.id} slots={dossier.slots} />
          </CrmSection>

          <CrmSection title={t('detail.documents')} icon={FolderOpen}>
            {documents.length === 0 ? (
              <EmptyState
                icon={FolderOpen}
                title={t('empty.documentsTitle')}
                description={tp('empty.documentsBody')}
                size="sm"
              />
            ) : (
              <DataTable
                className="-mx-6"
                head={
                  <tr>
                    <Th>{t('columns.document')}</Th>
                    <Th>{t('columns.kind')}</Th>
                    <Th>{t('columns.status')}</Th>
                    <Th>{t('columns.uploaded')}</Th>
                  </tr>
                }
              >
                {documents.map((document) => (
                  <Tr key={document.id}>
                    <Td className="font-medium">{document.file_name}</Td>
                    <Td className="text-muted-foreground">{t(`documentKind.${document.kind}`)}</Td>
                    <Td>
                      <Badge variant={documentTone[document.status]} size="sm">
                        {t(`documentStatus.${document.status}`)}
                      </Badge>
                    </Td>
                    <Td className="whitespace-nowrap text-muted-foreground">
                      {formatDate(document.created_at, locale)}
                    </Td>
                  </Tr>
                ))}
              </DataTable>
            )}
          </CrmSection>
        </div>

        <div className="flex flex-col gap-6 xl:col-span-4">
          <CrmSection title={t('detail.application')} icon={FileText}>
            {application ? (
              <dl className="flex flex-col gap-4">
                <CrmField label={t('columns.reference')} value={application.reference} mono />
                <CrmField label={t('columns.stage')} value={t(`stage.${application.stage}`)} />
                <CrmField
                  label={t('detail.submitted')}
                  value={
                    application.submitted_at ? formatDate(application.submitted_at, locale) : null
                  }
                />
                <CrmField
                  label={t('detail.decided')}
                  value={application.decided_at ? formatDate(application.decided_at, locale) : null}
                />
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">{tp('empty.applicationsBody')}</p>
            )}
          </CrmSection>

          <CrmSection title={t('detail.timeline')} icon={FileText}>
            {timeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('empty.timelineBody')}</p>
            ) : (
              <ol className="relative flex flex-col gap-5 ps-5">
                <span aria-hidden className="absolute bottom-2 start-[3px] top-2 w-px bg-border" />
                {timeline.map((event) => (
                  <li key={event.id} className="relative">
                    <span
                      aria-hidden
                      className="absolute -start-5 top-1.5 size-[7px] rounded-full bg-accent ring-4 ring-card"
                    />
                    <p className="text-sm font-medium">{t(`stage.${event.stage}`)}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(event.created_at, locale)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </CrmSection>
        </div>
      </div>
    </>
  );
}
