import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, FileText } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { Pagination } from '@/components/dashboard/pagination';
import { EmptyState } from '@/components/ui/states';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { parsePartnerApplicationFilters, stageOptions } from '@/features/applications/filters';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 10;

/**
 * PARTNER — APPLICATIONS
 *
 * The same `ApplicationRepository` the admin list uses. No second application
 * model, no partner-specific query — the agency narrowing is a property of the
 * context, not of the screen.
 *
 * Read-only by construction: `advanceStage` returns `forbidden` for any
 * non-admin caller, so there is no stage control to render. The row links to
 * the student rather than to an application detail page, because a partner's
 * next question is always about the person, not the record.
 */
export default async function PartnerApplicationsPage({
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

  const filters = parsePartnerApplicationFilters(await searchParams, PAGE_SIZE);
  const page = await repos.applications.list(ctx, filters);

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader
        title={tp('applications.title')}
        description={tp('applications.subtitle')}
      />
      <MockDataNotice />

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <FilterBar
            searchPlaceholder={tp('applications.searchPlaceholder')}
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
            ]}
          />
        </div>

        {page.items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title={t('empty.applicationsTitle')}
            description={tp('empty.applicationsBody')}
          />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.reference')}</Th>
                  <Th>{t('columns.student')}</Th>
                  <Th>{t('columns.stage')}</Th>
                  <Th>{t('detail.submitted')}</Th>
                  <Th>{t('columns.updated')}</Th>
                  <Th className="text-end">{t('columns.action')}</Th>
                </tr>
              }
            >
              {page.items.map((application) => (
                <Tr key={application.id}>
                  <Td className="tabular font-mono text-xs">{application.reference}</Td>
                  <Td className="font-medium">{application.student_name}</Td>
                  <Td>
                    <StageBadge stage={application.stage} />
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {application.submitted_at ? formatDate(application.submitted_at, locale) : '—'}
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {formatDate(application.updated_at, locale)}
                  </Td>
                  <Td className="text-end">
                    <Link
                      href={`/partner/students/${application.student_id}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-accent underline-offset-4 hover:underline"
                    >
                      {t('actions.open')}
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
