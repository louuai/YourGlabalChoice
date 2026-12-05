import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CircleAlert, FolderOpen, Info } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { Pagination } from '@/components/dashboard/pagination';
import { EmptyState } from '@/components/ui/states';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import {
  parsePartnerDocumentFilters,
  documentKindOptions,
  documentStatusOptions,
} from '@/features/applications/filters';
import { partnerCaseload } from '@/features/partners/server/casework';
import { isSettled } from '@/features/partners/next-action';
import type { Locale } from '@/i18n/routing';
import type { DocumentStatus } from '@/types';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 10;

const documentTone: Record<DocumentStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
};

/**
 * PARTNER — DOCUMENTS
 *
 * Status visibility, not document management.
 *
 * There is no approve or reject control, and that is not a UI omission:
 * `documents.review()` returns `forbidden` for any non-admin caller, and the
 * `documents_update_admin` RLS policy refuses the write at the database. The
 * absent buttons simply agree with what the layers underneath already enforce.
 *
 * There is also no file access. `storage_path` is never rendered and no signed
 * URL is minted — the bucket is private, and issuing download links is its own
 * piece of work with its own audit requirements.
 *
 * The rejection reason IS shown. A partner who cannot see why a document was
 * refused cannot fix it, and would open a support ticket instead.
 *
 * WHAT IS OUTSTANDING IS SHOWN TOO, AND IT IS NOT IN THE TABLE.
 * The table below lists document ROWS, and a document nobody uploaded has no
 * row — so a page built only from rows can never show the thing an agency most
 * needs to see. The section above it is a projection over the requirement list
 * (`buildDossier`, via `partnerCaseload`): every mandatory slot still empty and
 * every document that came back rejected, each linking to the student page
 * where the upload control is. No new definition of "complete" appears here;
 * it is the same checklist the admin reads.
 */
export default async function PartnerDocumentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireRole('partner');
  const ctx = repositoryContext(user);
  const repos = getRepositories();
  const t = await getTranslations('crm');
  const tp = await getTranslations('partner');

  const filters = parsePartnerDocumentFilters(await searchParams, PAGE_SIZE);
  const [page, counts, caseload] = await Promise.all([
    repos.documents.list(ctx, filters),
    repos.documents.countByStatus(ctx),
    partnerCaseload(ctx),
  ]);

  /**
   * One row per OUTSTANDING SLOT, not per student: an agency owing a diploma
   * for one student and a passport for another has two separate things to do,
   * and collapsing them into one line per student hides the second.
   */
  const outstanding = caseload.flatMap(({ student, dossier }) =>
    // Nothing is owed on a case that has arrived, been refused or been
    // withdrawn. Listing its empty slots would be asking an agency to work on
    // a case that no longer exists.
    isSettled(student.status)
      ? []
      : dossier.slots
          .filter(
            (slot) => slot.status === 'rejected' || (slot.mandatory && slot.status === 'missing'),
          )
          .map((slot) => ({
            key: `${student.id}-${slot.kind}`,
            studentId: student.id,
            studentName: student.full_name,
            kind: slot.kind,
            status: slot.status,
            reason: slot.rejectionReason,
          })),
  );

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader title={tp('documents.title')} description={tp('documents.subtitle')} />
      <MockDataNotice />

      {/*
        UPLOADING HAPPENS ON THE STUDENT, NOT HERE.
        A document belongs to a dossier, and a file chooser on a cross-student
        list is a file chooser with no slot to put the result in — the kind of
        control that files a diploma as a passport. This points at the place
        where the requirement, the rejection reason and the upload sit
        together.
      */}
      <Card
        variant="surface"
        padding="sm"
        className="mb-6 flex items-start gap-3 border-dashed text-sm"
      >
        <Info aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        <p className="text-muted-foreground">{tp('documents.uploadNotice')}</p>
      </Card>

      {outstanding.length > 0 && (
        <Card variant="surface" padding="none" className="mb-6 border-destructive/30">
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <CircleAlert aria-hidden className="size-4 text-destructive" />
              {tp('documents.outstandingTitle')}
            </h2>
            <span className="text-2xs text-muted-foreground">
              {tp('documents.outstandingCount', { count: outstanding.length })}
            </span>
          </div>

          <ul className="divide-y divide-border">
            {outstanding.slice(0, 12).map((item) => (
              <li key={item.key} className="px-5 py-3">
                <Link
                  href={`/partner/students/${item.studentId}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 underline-offset-4 hover:underline"
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="text-sm font-medium text-accent">{item.studentName}</span>
                    <span className="text-xs text-muted-foreground">
                      {t(`documentKind.${item.kind}`)}
                      {item.status === 'rejected' && item.reason ? ` — ${item.reason}` : ''}
                    </span>
                  </span>
                  <Badge
                    variant={item.status === 'rejected' ? 'destructive' : 'neutral'}
                    size="sm"
                  >
                    {item.status === 'rejected'
                      ? tp('dossier.replace')
                      : tp('dossier.upload')}
                  </Badge>
                </Link>
              </li>
            ))}
          </ul>

          {outstanding.length > 12 && (
            <p className="border-t border-border px-5 py-3 text-2xs text-muted-foreground">
              {tp('documents.outstandingMore', { count: outstanding.length - 12 })}
            </p>
          )}
        </Card>
      )}

      <div className="mb-6 grid gap-4 sm:grid-cols-3">
        {(['pending', 'approved', 'rejected'] as const).map((status) => (
          <Card key={status} variant="surface" padding="sm" className="flex flex-col gap-2">
            <span className="text-2xs font-semibold uppercase text-muted-foreground">
              {t(`documentStatus.${status}`)}
            </span>
            <span className="tabular font-display text-3xl leading-none">{counts[status]}</span>
          </Card>
        ))}
      </div>

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <FilterBar
            searchPlaceholder={tp('documents.searchPlaceholder')}
            clearLabel={t('actions.clearFilters')}
            filters={[
              {
                name: 'status',
                label: t('columns.status'),
                options: documentStatusOptions.map((value) => ({
                  value,
                  label: value === 'all' ? t('filters.allStatuses') : t(`documentStatus.${value}`),
                })),
              },
              {
                name: 'kind',
                label: t('columns.kind'),
                options: documentKindOptions.map((value) => ({
                  value,
                  label: value === 'all' ? t('filters.allKinds') : t(`documentKind.${value}`),
                })),
              },
            ]}
          />
        </div>

        {page.items.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={t('empty.documentsTitle')}
            description={tp('empty.documentsBody')}
          />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.document')}</Th>
                  <Th>{t('columns.student')}</Th>
                  <Th>{t('columns.kind')}</Th>
                  <Th>{t('columns.status')}</Th>
                  <Th>{t('columns.uploaded')}</Th>
                </tr>
              }
            >
              {page.items.map((document) => (
                <Tr key={document.id}>
                  <Td className="font-medium">{document.file_name}</Td>
                  <Td>
                    <Link
                      href={`/partner/students/${document.student_id}`}
                      className="text-accent underline-offset-4 hover:underline"
                    >
                      {document.student_name}
                    </Link>
                  </Td>
                  <Td className="text-muted-foreground">{t(`documentKind.${document.kind}`)}</Td>
                  <Td>
                    <div className="flex flex-col gap-1">
                      <Badge variant={documentTone[document.status]} size="sm" className="self-start">
                        {t(`documentStatus.${document.status}`)}
                      </Badge>
                      {document.status === 'rejected' && document.rejection_reason && (
                        <span className="max-w-[28ch] text-xs text-muted-foreground">
                          {document.rejection_reason}
                        </span>
                      )}
                    </div>
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {formatDate(document.created_at, locale)}
                  </Td>
                </Tr>
              ))}
            </DataTable>

            <div className="p-4">
              <Pagination
                page={page.page}
                pageCount={page.pageCount}
                total={page.total}
                label={t('pagination.showing', { from, to, total: page.total })}
                previousLabel={t('pagination.previous')}
                nextLabel={t('pagination.next')}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
