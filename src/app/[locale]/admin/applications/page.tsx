import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, FileText } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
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
import { parseApplicationFilters, sourceOptions, stageOptions } from '@/features/applications/filters';
import type { Locale } from '@/i18n/routing';

/** Authenticated CRM screens are never static. */
export const dynamic = 'force-dynamic';

const PAGE_SIZE = 12;

export default async function AdminApplicationsPage({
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

  const filters = parseApplicationFilters(await searchParams, PAGE_SIZE);
  const [page, agencies] = await Promise.all([
    repos.applications.list(ctx, filters),
    repos.partners.listAgencies(ctx),
  ]);

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader
        title={t('applications.title')}
        description={t('applications.subtitle')}
      />
      <MockDataNotice />

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <FilterBar
            searchPlaceholder={t('applications.searchPlaceholder')}
            clearLabel={t('actions.clearFilters')}
            filters={[
              {
                name: 'stage',
                label: t('columns.stage'),
                options: stageOptions.map((value) => ({
                  value,
                  label: value === 'all' ? t('filters.allStages') : t(`stage.${value}`),
                })),
              },
              {
                name: 'source',
                label: t('columns.source'),
                options: sourceOptions.map((value) => ({
                  value,
                  label: value === 'all' ? t('filters.allSources') : t(`source.${value}`),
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
            icon={FileText}
            title={t('empty.applicationsTitle')}
            description={t('empty.applicationsBody')}
          />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.reference')}</Th>
                  <Th>{t('columns.student')}</Th>
                  <Th>{t('columns.source')}</Th>
                  <Th>{t('columns.agency')}</Th>
                  <Th>{t('columns.stage')}</Th>
                  <Th>{t('columns.created')}</Th>
                  <Th>{t('columns.updated')}</Th>
                  <Th className="text-end">{t('columns.action')}</Th>
                </tr>
              }
            >
              {page.items.map((application) => (
                <Tr key={application.id}>
                  <Td className="tabular whitespace-nowrap font-mono text-xs">
                    {application.reference}
                  </Td>
                  <Td className="font-medium">{application.student_name}</Td>
                  <Td>
                    <Badge
                      variant={application.student_source === 'direct' ? 'accent' : 'neutral'}
                      size="sm"
                    >
                      {t(`source.${application.student_source}`)}
                    </Badge>
                  </Td>
                  <Td className="text-muted-foreground">{application.agency_name ?? '—'}</Td>
                  <Td><StageBadge stage={application.stage} /></Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {formatDate(application.created_at, locale)}
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {formatDate(application.updated_at, locale)}
                  </Td>
                  <Td className="text-end">
                    <Link
                      href={`/admin/applications/${application.id}`}
                      className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-accent underline-offset-4 hover:underline"
                    >
                      {t('actions.review')}
                      <ArrowRight aria-hidden className="size-3.5 rtl:rotate-180" />
                    </Link>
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
