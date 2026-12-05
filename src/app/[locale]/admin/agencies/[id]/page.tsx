import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  ArrowLeft,
  Building2,
  FileText,
  FolderOpen,
  Handshake,
  UserCog,
  Users,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Breadcrumbs } from '@/components/dashboard/breadcrumbs';
import { CrmSection, CrmField } from '@/components/dashboard/crm-section';
import { MetricCard } from '@/components/dashboard/metric-card';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { EmptyState } from '@/components/ui/states';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate, formatRelative } from '@/lib/format';
import { AgencyStatusBadge } from '@/features/agencies/components/agency-status-badge';
import { AgencyStatusActions } from '@/features/agencies/components/agency-status-actions';
import { AgencyFormDialog } from '@/features/agencies/components/agency-form-dialog';
import { AgencyUsersPanel } from '@/features/agencies/components/agency-users-panel';
import { AgencyCreateUserDialog } from '@/features/agencies/components/agency-create-user-dialog';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * ADMIN — AGENCY WORKSPACE
 * ========================
 *
 * One partner agency: who they are, whether they can log in, what they have
 * actually sent, and the two lists that make those numbers navigable.
 *
 * EVERY NUMBER ON THIS PAGE IS DERIVED, NONE IS STORED. There is no
 * `agency_stats` table and there must not be one: a denormalised counter is a
 * second source of truth that goes wrong the first time a student is deleted or
 * an application is withdrawn. `partners.stats` counts the same rows the
 * students and applications screens render.
 *
 * THE TWO LISTS REUSE THE EXISTING REPOSITORIES. `students.list` and
 * `applications.list` already take an `agencyId` filter — the same one the
 * admin roster's agency dropdown uses. This page passes it and renders the
 * result. There is no agency-specific student query, no second projection, and
 * therefore nothing that can disagree with the roster about the same student.
 *
 * WHY THE LISTS ARE PREVIEWS AND NOT PAGINATED TABLES. The full screens already
 * exist, already have search, filters and pagination, and already accept
 * `?agency=`. Rebuilding them here would be a second copy to keep in step; the
 * previews show the most recent handful and link across to the real thing with
 * the filter pre-applied.
 */
const PREVIEW_SIZE = 5;

export default async function AdminAgencyDetailPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const agency = await repos.partners.getById(ctx, id);
  if (!agency) notFound();

  const t = await getTranslations('admin.agencies');
  const tCrm = await getTranslations('crm');
  const tUsers = await getTranslations('admin.agencies.users');

  /**
   * Four independent reads, in parallel.
   *
   * `commissionRate` is its own read for the same reason `passportNumber` is on
   * the student page: the column is revoked from `authenticated`, so it cannot
   * ride along on the agency row. Being parallel, it costs no extra latency.
   */
  const [stats, commissionRate, students, applications, users] = await Promise.all([
    repos.partners.stats(ctx, id),
    repos.partners.commissionRate(ctx, id),
    repos.students.list(ctx, { agencyId: id, page: 1, pageSize: PREVIEW_SIZE }),
    repos.applications.list(ctx, { agencyId: id, page: 1, pageSize: PREVIEW_SIZE }),
    repos.partners.users(ctx, id),
  ]);

  // The list screens, pre-filtered to this agency — one destination each.
  const studentsHref = `${routes.admin.students}?agency=${agency.id}`;
  const applicationsHref = `${routes.admin.applications}?agency=${agency.id}`;
  /**
   * NO `?back=` ON THE LINKS BELOW, on purpose.
   *
   * `encodeReturnTo` encodes FILTER STATE, not a destination — `decodeReturnTo`
   * rebuilds a query string onto a fixed base route (the students roster). It
   * cannot express "return to this agency", and bending it to would turn a
   * narrow, allow-listed helper into an open redirect surface. A student opened
   * from here therefore returns to the roster, and the breadcrumb at the top of
   * that page is the way back.
   */

  const inReview =
    (stats?.applicationsByStage.under_review ?? 0) +
    (stats?.applicationsByStage.documents_pending ?? 0);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: t('title'), href: routes.admin.agencies },
            { label: agency.name },
          ]}
        />
        <Button asChild variant="ghost" size="sm">
          <Link href={routes.admin.agencies}>
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {t('backToList')}
          </Link>
        </Button>
      </div>

      <MockDataNotice />

      {/* ---- header ---- */}
      <Card variant="surface" className="mb-4">
        <div className="flex flex-col gap-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-display text-2xl leading-tight tracking-tight">
                  {agency.name}
                </h1>
                <AgencyStatusBadge status={agency.status} size="md" />
              </div>
              <p className="text-sm text-muted-foreground">{agency.legal_name}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <AgencyFormDialog
                mode="edit"
                agency={{
                  id: agency.id,
                  name: agency.name,
                  legalName: agency.legal_name,
                  country: agency.country,
                  contactEmail: agency.contact_email ?? '',
                  contactPhone: agency.contact_phone ?? '',
                  // Stored as a fraction, edited as a percentage. Rounded to
                  // two decimals so 0.085 comes back as 8.5, not 8.499999.
                  commissionPercent:
                    commissionRate === null ? 0 : Math.round(commissionRate * 10000) / 100,
                  contractSignedAt: agency.contract_signed_at?.slice(0, 10) ?? '',
                }}
              />
              <AgencyStatusActions
                agencyId={agency.id}
                agencyName={agency.name}
                status={agency.status}
              />
            </div>
          </div>

          <dl className="grid gap-x-8 gap-y-4 border-t border-border pt-5 sm:grid-cols-3 lg:grid-cols-5">
            <CrmField label={t('columns.country')} value={agency.country} mono />
            <CrmField label={t('fields.contactEmail')} value={agency.contact_email} />
            <CrmField label={t('fields.contactPhone')} value={agency.contact_phone} />
            <CrmField
              label={t('fields.contractSignedAt')}
              value={
                agency.contract_signed_at
                  ? formatDate(agency.contract_signed_at, locale)
                  : t('contractUnsigned')
              }
            />
            {/*
              Admin only, and it is admin only in the database too: the column
              is revoked from `authenticated`, so the partner who owns this row
              cannot read their own commission through PostgREST either.
            */}
            <CrmField
              label={t('fields.commission')}
              value={
                commissionRate === null
                  ? null
                  : `${(Math.round(commissionRate * 10000) / 100).toString()} %`
              }
            />
            <CrmField
              label={t('columns.lastActivity')}
              value={
                stats?.lastActivityAt
                  ? formatRelative(stats.lastActivityAt, locale)
                  : t('neverActive')
              }
            />
            <CrmField label={t('fields.created')} value={formatDate(agency.created_at, locale)} />
            {/* The reference an admin quotes in an email. The internal uuid,
                shown in full rather than truncated, because a partial id is
                useless for the one thing it is for. */}
            <CrmField label={t('fields.reference')} value={agency.id} mono />
          </dl>
        </div>
      </Card>

      {agency.status !== 'active' && (
        <p className="mb-4 rounded-2xl border border-gold/35 bg-gold-soft/50 p-3.5 text-xs leading-relaxed">
          {t(`accessNotice.${agency.status}`)}
        </p>
      )}

      {/* ---- KPIs ---- */}
      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label={t('kpi.students')}
          value={String(stats?.students ?? 0)}
          icon={Users}
        />
        <MetricCard
          label={t('kpi.inReview')}
          value={String(inReview)}
          icon={FileText}
        />
        <MetricCard
          label={t('kpi.admitted')}
          value={String(stats?.applicationsByStage.admitted ?? 0)}
          icon={Handshake}
        />
        <MetricCard
          label={t('kpi.documentsPending')}
          value={String(stats?.documentsPending ?? 0)}
          icon={FolderOpen}
        />
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {/* ---- students ---- */}
        <CrmSection
          title={t('sections.students')}
          icon={Users}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href={studentsHref}>{t('viewAllStudents')}</Link>
            </Button>
          }
        >
          {students.items.length === 0 ? (
            <EmptyState
              icon={Users}
              size="sm"
              title={t('emptyStudentsTitle')}
              description={t('emptyStudentsBody')}
            />
          ) : (
            <DataTable
              head={
                <tr>
                  <Th>{tCrm('columns.student')}</Th>
                  <Th>{tCrm('columns.application')}</Th>
                  <Th>{tCrm('columns.updated')}</Th>
                </tr>
              }
            >
              {students.items.map((student) => (
                <Tr key={student.id}>
                  <Td>
                    <Link
                      href={`${routes.admin.students}/${student.id}`}
                      className="font-medium hover:text-accent"
                    >
                      {student.full_name}
                    </Link>
                  </Td>
                  <Td>
                    {/* The application reference, not a stage badge:
                        `StudentListRow` carries the reference but not the
                        stage, and joining one in here would mean a second
                        projection of a row the roster already defines. */}
                    {student.application_reference ? (
                      <span className="font-mono text-2xs">{student.application_reference}</span>
                    ) : (
                      <span className="text-2xs text-muted-foreground">{t('noApplication')}</span>
                    )}
                  </Td>
                  <Td className="text-2xs text-muted-foreground">
                    {formatRelative(student.updated_at, locale)}
                  </Td>
                </Tr>
              ))}
            </DataTable>
          )}
        </CrmSection>

        {/* ---- applications ---- */}
        <CrmSection
          title={t('sections.applications')}
          icon={FileText}
          action={
            <Button asChild variant="ghost" size="sm">
              <Link href={applicationsHref}>{t('viewAllApplications')}</Link>
            </Button>
          }
        >
          {applications.items.length === 0 ? (
            <EmptyState
              icon={FileText}
              size="sm"
              title={t('emptyApplicationsTitle')}
              description={t('emptyApplicationsBody')}
            />
          ) : (
            <DataTable
              head={
                <tr>
                  <Th>{tCrm('columns.application')}</Th>
                  <Th>{tCrm('columns.student')}</Th>
                  <Th>{tCrm('columns.stage')}</Th>
                </tr>
              }
            >
              {applications.items.map((application) => (
                <Tr key={application.id}>
                  <Td>
                    {/* The case workspace, not a second one. There is exactly
                        one case page in this product and it is authoritative. */}
                    <Link
                      href={`${routes.admin.students}/${application.student_id}`}
                      className="font-mono text-2xs font-medium hover:text-accent"
                    >
                      {application.reference}
                    </Link>
                  </Td>
                  <Td className="truncate">{application.student_name}</Td>
                  <Td>
                    <StageBadge stage={application.stage} />
                  </Td>
                </Tr>
              ))}
            </DataTable>
          )}
        </CrmSection>
      </div>

      {/*
        ACCESS, not "team". This section answers who can sign in for this
        agency — the same question `agencies.status` answers at company level,
        one row down. It sits after the pipeline because an admin opens this
        page to look at the pipeline; they come here when somebody says "I
        cannot log in".
      */}
      <CrmSection
        id="users"
        title={tUsers('sectionTitle')}
        icon={UserCog}
        className="mt-4"
        action={<AgencyCreateUserDialog agencyId={agency.id} agencyName={agency.name} />}
      >
        <AgencyUsersPanel users={users} agencyId={agency.id} locale={locale} canManage />
      </CrmSection>

      <p className="mt-4 flex items-start gap-1.5 text-2xs leading-relaxed text-muted-foreground">
        <Building2 aria-hidden className="mt-0.5 size-3 shrink-0" />
        {t('noDeleteNotice')}
      </p>
    </>
  );
}
