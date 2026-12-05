import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  ArrowLeft,
  ArrowRight,
  FolderOpen,
  GitBranch,
  History,
  Stamp,
  User,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { Breadcrumbs } from '@/components/dashboard/breadcrumbs';
import { CrmSection, CrmField } from '@/components/dashboard/crm-section';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { StageActions } from '@/features/applications/components/stage-actions';
import { StageProgress } from '@/features/applications/components/stage-progress';
import { DocumentTable, toDocumentRow } from '@/features/documents/components/document-table';
import { DocumentProgress } from '@/features/documents/components/document-progress';
import { LetterSection } from '@/features/letters/components/letter-section';
import { buildCaseTimeline } from '@/features/students/case-timeline';
import { CaseTimeline } from '@/features/students/components/case-timeline';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * ADMIN — APPLICATION DETAIL
 *
 * Everything needed to make a decision on one screen: who the applicant is,
 * where the application stands, whether the paperwork is complete, what has
 * already happened, and what may legally happen next.
 *
 * The screen shares its document table, progress bar, letter panel and
 * timeline with the student command center — one definition each, so the two
 * views of the same case cannot drift apart.
 *
 * Stage controls render only legal transitions and confirm before moving. That
 * is convenience and safety respectively; neither is the control. The server
 * action re-checks the role and the repository re-validates the transition
 * against the map, so a crafted request gets the same answer as a hidden
 * button.
 */
export default async function AdminApplicationDetailPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const detail = await repos.applications.getById(ctx, id);
  if (!detail) notFound();

  const { application, student, agency, timeline: events } = detail;

  const [documents, letters, summaries] = await Promise.all([
    repos.documents.listByStudent(ctx, student.id),
    repos.letters.listByStudent(ctx, student.id),
    repos.documents.summaryByStudent(ctx, [student.id]),
  ]);

  const t = await getTranslations('crm');

  const letter = letters[0] ?? null;
  const summary = summaries[student.id] ?? { total: 0, pending: 0, approved: 0, rejected: 0 };
  const timeline = buildCaseTimeline({ events, documents, letters });

  const studentHref = `${routes.admin.students}/${student.id}`;
  const documentsHref = `${routes.admin.documents}?q=${encodeURIComponent(student.full_name)}`;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: t('applications.title'), href: routes.admin.applications },
            { label: application.reference },
          ]}
        />
        <Button asChild variant="ghost" size="sm" className="-me-2">
          <Link href={routes.admin.applications}>
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {t('applications.backToList')}
          </Link>
        </Button>
      </div>

      <MockDataNotice />

      {/* ---- header ------------------------------------------------------ */}
      <Card variant="surface" padding="lg" className="mb-4">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="tabular truncate font-mono text-xl font-medium md:text-2xl">
                {application.reference}
              </h1>
              <Link
                href={studentHref}
                className="w-fit truncate text-sm text-accent underline-offset-4 hover:underline"
              >
                {student.full_name}
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <StageBadge stage={application.stage} size="sm" />
              <Badge variant={student.source === 'direct' ? 'accent' : 'neutral'} size="sm">
                {t(`source.${student.source}`)}
              </Badge>
              {agency && (
                <Badge variant="outline" size="sm">
                  {agency.name}
                </Badge>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <Button asChild size="sm">
              <Link href={studentHref}>
                <User />
                {t('actions.viewStudent')}
              </Link>
            </Button>
            <Button asChild size="sm" variant="outline">
              <Link href={documentsHref}>
                <FolderOpen />
                {t('actions.reviewDocuments')}
              </Link>
            </Button>
            <Button asChild size="sm" variant="ghost">
              <Link href={letter ? `${routes.admin.letters}/${letter.id}` : routes.admin.letters}>
                <Stamp />
                {t('detail.letter')}
              </Link>
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-6 xl:col-span-8">
          <CrmSection
            title={t('detail.documents')}
            icon={FolderOpen}
            action={
              <Button asChild variant="ghost" size="sm">
                <Link href={documentsHref}>
                  {t('actions.viewAll')}
                  <ArrowRight aria-hidden className="rtl:rotate-180" />
                </Link>
              </Button>
            }
          >
            {summary.total > 0 && <DocumentProgress summary={summary} className="mb-5" />}
            <DocumentTable
              documents={documents.map(toDocumentRow)}
              locale={locale}
              reviewHref={(documentId) => `${routes.admin.documents}/${documentId}`}
              emptyTitle={t('empty.documentsTitle')}
              emptyBody={t('empty.documentsStudentBody')}
            />
          </CrmSection>

          <CrmSection title={t('detail.timeline')} icon={History}>
            <CaseTimeline items={timeline} locale={locale} emptyBody={t('empty.timelineBody')} />
          </CrmSection>
        </div>

        <div className="flex flex-col gap-6 xl:col-span-4">
          <CrmSection title={t('detail.lifecycle')} icon={GitBranch}>
            <StageProgress stage={application.stage} />
          </CrmSection>

          <CrmSection title={t('detail.actions')} icon={ArrowRight}>
            <StageActions applicationId={application.id} stage={application.stage} />
          </CrmSection>

          <CrmSection title={t('detail.studentSummary')} icon={User}>
            <dl className="flex flex-col gap-4">
              <CrmField label={t('columns.student')} value={student.full_name} />
              <CrmField label={t('columns.email')} value={student.email} />
              <CrmField label={t('detail.nationality')} value={student.nationality} />
              <CrmField label={t('columns.agency')} value={agency?.name ?? null} />
            </dl>
          </CrmSection>

          <CrmSection title={t('detail.application')} icon={GitBranch}>
            <dl className="flex flex-col gap-4">
              <CrmField label={t('columns.reference')} value={application.reference} mono />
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
              <CrmField
                label={t('columns.updated')}
                value={formatDate(application.updated_at, locale)}
              />
            </dl>
          </CrmSection>

          <CrmSection title={t('detail.letter')} icon={Stamp}>
            <LetterSection
              letter={letter}
              applicationStage={application.stage}
              locale={locale}
            />
          </CrmSection>
        </div>
      </div>
    </>
  );
}
