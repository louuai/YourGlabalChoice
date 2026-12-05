import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FolderOpen } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { Pagination } from '@/components/dashboard/pagination';
import { EmptyState } from '@/components/ui/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { formatBytes } from '@/lib/utils';
import {
  documentKindOptions,
  documentStatusOptions,
  parseDocumentFilters,
} from '@/features/applications/filters';
import type { Locale } from '@/i18n/routing';
import type { DocumentStatus } from '@/types';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 12;

const tone: Record<DocumentStatus, 'warning' | 'success' | 'destructive'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'destructive',
};

/**
 * ADMIN — DOCUMENTS
 *
 * The review queue. Defaults to every status so the counts above the table are
 * meaningful; the status chips filter without leaving the page.
 *
 * There is no file preview. Documents live in a private bucket that is not
 * connected yet, and a fake preview would imply a capability that does not
 * exist. Metadata is shown instead, which is what a reviewer needs to decide
 * whether to open the real file once Storage is wired.
 */
export default async function AdminDocumentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: Locale }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const ctx = repositoryContext(user);
  const repos = getRepositories();
  const t = await getTranslations('crm');

  const filters = parseDocumentFilters(await searchParams, PAGE_SIZE);
  const [page, counts, agencies] = await Promise.all([
    repos.documents.list(ctx, filters),
    repos.documents.countByStatus(ctx),
    repos.partners.listAgencies(ctx),
  ]);

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader title={t('documents.title')} description={t('documents.subtitle')} />
      <MockDataNotice />

      {/* review queue summary */}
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
            searchPlaceholder={t('documents.searchPlaceholder')}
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
              {
                name: 'agency',
                label: t('columns.agency'),
                options: [
                  { value: 'all', label: t('filters.allAgencies') },
                  ...agencies.map((agency) => ({ value: agency.id, label: agency.name })),
                ],
              },
            ]}
          />
        </div>

        {page.items.length === 0 ? (
          <EmptyState
            icon={FolderOpen}
            title={t('empty.documentsTitle')}
            description={t('empty.documentsFilterBody')}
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
                  <Th className="text-end">{t('columns.review')}</Th>
                </tr>
              }
            >
              {page.items.map((document) => (
                <Tr key={document.id} className={document.status === 'pending' ? 'bg-gold-soft/40' : undefined}>
                  <Td>
                    <span className="block font-medium">{document.file_name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {formatBytes(document.size_bytes)}
                    </span>
                  </Td>
                  <Td>
                    <Link
                      href={`/admin/students/${document.student_id}`}
                      className="font-medium text-accent underline-offset-4 hover:underline"
                    >
                      {document.student_name}
                    </Link>
                    <span className="block text-xs text-muted-foreground">
                      {document.agency_name ?? t('source.direct')}
                    </span>
                  </Td>
                  <Td className="text-muted-foreground">{t(`documentKind.${document.kind}`)}</Td>
                  <Td>
                    <Badge variant={tone[document.status]} size="sm">
                      {t(`documentStatus.${document.status}`)}
                    </Badge>
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {formatDate(document.created_at, locale)}
                  </Td>
                  <Td className="text-end">
                    {/*
                      One primary action instead of inline approve/reject.
                      A decision made from a table row is a decision made
                      without looking at the document — the workspace shows the
                      file, the student and the application together, which is
                      the entire point of reviewing.
                    */}
                    <Button
                      asChild
                      size="sm"
                      variant={document.status === 'pending' ? 'outline' : 'ghost'}
                    >
                      <Link href={`${routes.admin.documents}/${document.id}`}>
                        {document.status === 'pending'
                          ? t('documents.review')
                          : t('actions.open')}
                      </Link>
                    </Button>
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
