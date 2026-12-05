import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowLeft, FileText, FolderOpen, ShieldCheck, User } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Breadcrumbs } from '@/components/dashboard/breadcrumbs';
import { CrmSection, CrmField } from '@/components/dashboard/crm-section';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { DocumentViewer } from '@/features/documents/components/document-viewer';
import { viewerKindFor } from '@/features/documents/viewer-kind';
import { ReviewPanel } from '@/features/documents/components/review-panel';
import { DocumentRail } from '@/features/documents/components/document-rail';
import type { Locale } from '@/i18n/routing';
import type { DocumentStatus } from '@/types';

export const dynamic = 'force-dynamic';

const TONE: Record<DocumentStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
};

/** Bytes as something a human reads. */
function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * ADMIN — DOCUMENT REVIEW WORKSPACE
 *
 * One screen for one decision. The reviewer should never have to ask what
 * they are looking at, whose it is, or what happens when they click.
 *
 * LAYOUT
 *   Desktop — viewer left (two thirds), context and actions right.
 *   Mobile  — viewer first, then context, then actions. Same order of
 *             importance, stacked; nothing is hidden behind a tab.
 *
 * SECURITY NOTES
 *
 * `storage_path` is never rendered and never sent to the client. The only way
 * to the file is a signed URL minted server-side, for this request, expiring
 * in sixty seconds — and only after the repository confirmed the caller may
 * read the row. In mock mode there is no bucket, so the URL is null and the
 * viewer states that plainly rather than faking a preview.
 *
 * `passport_number` and `date_of_birth` are not shown. A reviewer checking a
 * diploma does not need them, and this screen is opened all day.
 *
 * Approve and reject are Server Actions that re-check the admin role and the
 * rejection-reason rule. The buttons on this page are convenience.
 */
export default async function AdminDocumentReviewPage({
  params,
}: {
  params: Promise<{ locale: Locale; id: string }>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const ctx = repositoryContext(user);
  const repos = getRepositories();

  const detail = await repos.documents.getById(ctx, id);
  // Null covers both "no such document" and "not yours" — a guessed id is
  // indistinguishable from a nonexistent one.
  if (!detail) notFound();

  const { document, student, agency, application, siblings, nextPendingId } = detail;

  // Minted only after the read above succeeded.
  const signed = await repos.documents.signedUrl(ctx, id);

  const t = await getTranslations('crm');

  const studentHref = `${routes.admin.students}/${student.id}`;
  const applicationHref = application
    ? `${routes.admin.applications}/${application.id}`
    : null;
  const nextPendingHref = nextPendingId
    ? `${routes.admin.documents}/${nextPendingId}`
    : null;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Breadcrumbs
          items={[
            { label: t('documents.title'), href: routes.admin.documents },
            { label: document.file_name },
          ]}
        />
        <Button asChild variant="ghost" size="sm" className="-me-2">
          <Link href={routes.admin.documents}>
            <ArrowLeft aria-hidden className="rtl:rotate-180" />
            {t('documents.backToList')}
          </Link>
        </Button>
      </div>

      <MockDataNotice />

      {/* ---- header: what am I looking at, and whose is it? ------------- */}
      <Card variant="surface" padding="lg" className="mb-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-col gap-2.5">
            <h1 className="truncate text-xl font-medium tracking-[-0.02em] md:text-2xl">
              {document.file_name}
            </h1>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={TONE[document.status]} size="sm">
                {t(`documentStatus.${document.status}`)}
              </Badge>
              <Badge variant="outline" size="sm">
                {t(`documentKind.${document.kind}`)}
              </Badge>
              <Link
                href={studentHref}
                className="text-sm text-accent underline-offset-4 hover:underline"
              >
                {student.full_name}
              </Link>
              {agency && (
                <span className="text-sm text-muted-foreground">· {agency.name}</span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap gap-2">
            <Button asChild size="sm" variant="outline">
              <Link href={studentHref}>
                <User />
                {t('actions.viewStudent')}
              </Link>
            </Button>
            {applicationHref && (
              <Button asChild size="sm" variant="ghost">
                <Link href={applicationHref}>
                  <FileText />
                  {t('actions.openApplication')}
                </Link>
              </Button>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-4 xl:grid-cols-12">
        {/* ---- viewer -------------------------------------------------- */}
        <div className="xl:col-span-8">
          <DocumentViewer
            url={signed?.url ?? null}
            kind={viewerKindFor(document.mime_type)}
            fileName={document.file_name}
          />
        </div>

        {/* ---- context + decision -------------------------------------- */}
        <div className="flex flex-col gap-4 xl:col-span-4">
          <CrmSection title={t('reviewPanel.title')} icon={ShieldCheck}>
            <ReviewPanel
              documentId={document.id}
              status={document.status}
              rejectionReason={document.rejection_reason}
              nextPendingHref={nextPendingHref}
            />
          </CrmSection>

          <CrmSection title={t('rail.title')} icon={FolderOpen}>
            <DocumentRail siblings={siblings} currentId={document.id} />
          </CrmSection>

          <CrmSection title={t('detail.documentInfo')} icon={FileText}>
            <dl className="flex flex-col gap-4">
              <CrmField label={t('columns.kind')} value={t(`documentKind.${document.kind}`)} />
              <CrmField label={t('detail.fileSize')} value={formatBytes(document.size_bytes)} />
              <CrmField label={t('detail.fileType')} value={document.mime_type} />
              <CrmField
                label={t('columns.uploaded')}
                value={formatDate(document.created_at, locale)}
              />
              <CrmField
                label={t('detail.reviewedAt')}
                value={document.reviewed_at ? formatDate(document.reviewed_at, locale) : null}
              />
            </dl>
          </CrmSection>

          <CrmSection title={t('detail.studentSummary')} icon={User}>
            <dl className="flex flex-col gap-4">
              <CrmField label={t('columns.student')} value={student.full_name} />
              <CrmField label={t('detail.nationality')} value={student.nationality} />
              <CrmField label={t('columns.agency')} value={agency?.name ?? t('source.direct')} />
              {application && (
                <div className="flex flex-col gap-1">
                  <dt className="text-2xs font-semibold uppercase text-muted-foreground">
                    {t('detail.application')}
                  </dt>
                  <dd className="flex flex-wrap items-center gap-2">
                    <span className="tabular font-mono text-xs">{application.reference}</span>
                    <StageBadge stage={application.stage} size="sm" />
                  </dd>
                </div>
              )}
            </dl>
          </CrmSection>
        </div>
      </div>
    </>
  );
}
