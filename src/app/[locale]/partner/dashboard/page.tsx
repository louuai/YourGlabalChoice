import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CircleAlert, FileText, FolderClock, GraduationCap, UserPlus, Users } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MetricCard } from '@/components/dashboard/metric-card';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { AgencyAccessNotice } from '@/features/agencies/components/agency-access-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { EmptyState } from '@/components/ui/states';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { partnerCaseload, CASELOAD_LIMIT } from '@/features/partners/server/casework';
import { PartnerNextActionLabel } from '@/features/partners/components/partner-next-action';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * PARTNER DASHBOARD
 *
 * An operational workspace, not a control centre. The partner's question on
 * arrival is "what is waiting on me and what moved" — so the page answers that
 * and stops.
 *
 * Every number is a count of rows this caller can actually reach through the
 * shared repositories. There is no conversion rate, no commission figure and
 * no trend arrow: none of those has an agreed definition yet, and a plausible
 * invented metric is worse than an absent one.
 *
 * THE FIRST METRIC IS THE ONLY ONE THAT ASKS ANYTHING OF THE READER.
 * "Needs your attention" counts the cases where the AGENCY is the blocker — a
 * rejected document to replace, a mandatory slot never filled. Everything else
 * on this page is progress somebody else is making. It is first, and it is the
 * only one rendered in the destructive tone, because a dashboard where every
 * tile is equally loud tells you nothing.
 *
 * IT IS DERIVED, NOT STORED. `partnerCaseload` composes the students this
 * caller may see with the checklist `buildDossier()` produced; the "next
 * action" is a pure function of the stage and that checklist. No second
 * lifecycle, no new column.
 *
 * Note what is NOT counted here that the admin dashboard counts: letters and
 * partner agencies. Letters are an admin instrument, and an agency has no
 * business seeing a directory of other agencies.
 */
export default async function PartnerDashboardPage({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireRole('partner');
  const ctx = repositoryContext(user);
  const repos = getRepositories();
  const t = await getTranslations('crm');
  const tp = await getTranslations('partner');

  // Identical repositories to the admin screens. The narrowing happens inside,
  // driven by `ctx` — there is no partner-specific query here to keep in step.
  const [students, byStage, documentCounts, recentApplications, caseload] = await Promise.all([
    repos.students.count(ctx),
    repos.applications.countByStage(ctx),
    repos.documents.countByStatus(ctx),
    repos.applications.recent(ctx, 6),
    /**
     * The caseload behind "needs your attention". Capped at
     * `CASELOAD_LIMIT` most-recently-updated students — stated rather than
     * hidden, and the section links to the full list.
     */
    partnerCaseload(ctx),
  ]);

  const needsAttention = caseload.filter((entry) => entry.action.needsPartner);

  // "In progress" means submitted and not yet resolved. Leads have not been
  // submitted; rejected, withdrawn and arrived are finished.
  const inProgress =
    (byStage.documents_pending ?? 0) +
    (byStage.under_review ?? 0) +
    (byStage.admitted ?? 0) +
    (byStage.letter_issued ?? 0) +
    (byStage.visa_processing ?? 0);

  const metrics = [
    {
      key: 'needsAttention',
      value: needsAttention.length,
      icon: CircleAlert,
      href: routes.partner.students,
      urgent: true,
    },
    {
      key: 'underReview',
      /**
       * WITH YCG RIGHT NOW: submitted and not yet decided. Deliberately not
       * the same as "in progress" below, which includes cases already admitted
       * and moving towards travel.
       */
      value: (byStage.documents_pending ?? 0) + (byStage.under_review ?? 0),
      icon: FolderClock,
      href: routes.partner.applications,
      urgent: false,
    },
    {
      key: 'admitted',
      /**
       * ADMITTED AND BEYOND, not the `admitted` stage alone. A case that has
       * moved on to a letter, a visa or arrival was still admitted, and an
       * agency counting its admissions would be baffled to watch the number
       * fall as its students progressed.
       */
      value:
        (byStage.admitted ?? 0) +
        (byStage.letter_issued ?? 0) +
        (byStage.visa_processing ?? 0) +
        (byStage.arrived ?? 0),
      icon: GraduationCap,
      href: routes.partner.applications,
      urgent: false,
    },
    {
      key: 'myStudents',
      value: students,
      icon: Users,
      href: routes.partner.students,
      urgent: false,
    },
    {
      key: 'applicationsInProgress',
      value: inProgress,
      icon: FileText,
      href: routes.partner.applications,
      urgent: false,
    },
    {
      key: 'documentsPending',
      value: documentCounts.pending,
      icon: FolderClock,
      href: routes.partner.documents,
      urgent: false,
    },
  ] as const;

  return (
    <>
      <DashboardPageHeader
        title={tp('dashboard.title')}
        description={tp('dashboard.subtitle')}
        actions={
          <Button asChild variant="primary" size="sm">
            <Link href={routes.partner.newStudent}>
              <UserPlus aria-hidden />
              {tp('intake.cta')}
            </Link>
          </Button>
        }
      />
      <MockDataNotice />
      {/*
        Above the metrics, because when it renders it is the only thing on this
        page that means anything: a pending or suspended agency reads no rows,
        so every number below it is a zero that would otherwise read as "your
        pipeline is empty" rather than "you do not have access yet".
      */}
      <AgencyAccessNotice />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((metric) => (
          <Link
            key={metric.key}
            href={metric.href}
            className="rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
          >
            <MetricCard
              label={tp(`metrics.${metric.key}`)}
              value={String(metric.value)}
              icon={metric.icon}
              className={
                metric.urgent && metric.value > 0
                  ? 'h-full border-destructive/35 transition-colors hover:border-destructive/60'
                  : 'h-full transition-colors hover:border-accent/30'
              }
            />
          </Link>
        ))}
      </div>

      {needsAttention.length > 0 && (
        <Card variant="surface" padding="none" className="mt-6 border-destructive/30">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <CircleAlert aria-hidden className="size-4 text-destructive" />
              {tp('dashboard.attention')}
            </h2>
            <Button asChild variant="ghost" size="sm">
              <Link href={routes.partner.students}>{t('actions.viewAll')}</Link>
            </Button>
          </div>

          {/* Each row is a link to the ONE place the work can be done: the
              student's dossier, where the missing slot and the rejection
              reason are, and where the upload control lives. */}
          <ul className="divide-y divide-border">
            {needsAttention.slice(0, 6).map(({ student, action }) => (
              <li key={student.id} className="px-5 py-3">
                <Link
                  href={`/partner/students/${student.id}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg underline-offset-4 hover:underline"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-medium text-accent">{student.full_name}</span>
                    <PartnerNextActionLabel action={action} className="text-xs" />
                  </span>
                  <span className="text-2xs text-muted-foreground">
                    {student.application_reference ?? '—'}
                  </span>
                </Link>
              </li>
            ))}
          </ul>

          {/* The cap, said out loud. A count that silently stops at 200 reads
              as a fact rather than as a page size. */}
          {caseload.length >= CASELOAD_LIMIT && (
            <p className="border-t border-border px-5 py-3 text-2xs text-muted-foreground">
              {tp('dashboard.attentionCapped', { limit: CASELOAD_LIMIT })}
            </p>
          )}
        </Card>
      )}

      <Card variant="surface" padding="none" className="mt-6">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold">{tp('dashboard.recentlyUpdated')}</h2>
          <Button asChild variant="ghost" size="sm">
            <Link href={routes.partner.applications}>{t('actions.viewAll')}</Link>
          </Button>
        </div>

        {recentApplications.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={t('empty.applicationsTitle')}
            description={tp('empty.applicationsBody')}
            size="sm"
          />
        ) : (
          <DataTable
            head={
              <tr>
                <Th>{t('columns.reference')}</Th>
                <Th>{t('columns.student')}</Th>
                <Th>{t('columns.stage')}</Th>
                <Th>{t('columns.updated')}</Th>
              </tr>
            }
          >
            {recentApplications.map((application) => (
              <Tr key={application.id}>
                <Td className="tabular font-mono text-xs">{application.reference}</Td>
                <Td className="font-medium">{application.student_name}</Td>
                <Td>
                  <StageBadge stage={application.stage} />
                </Td>
                <Td className="whitespace-nowrap text-muted-foreground">
                  {formatDate(application.updated_at, locale)}
                </Td>
              </Tr>
            ))}
          </DataTable>
        )}
      </Card>
    </>
  );
}
