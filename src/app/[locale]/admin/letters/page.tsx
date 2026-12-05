import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, Stamp } from 'lucide-react';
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
import { parseLetterFilters, letterStatusOptions } from '@/features/letters/filters';
import { siteConfig } from '@/config/site';
import type { Locale } from '@/i18n/routing';
import type { LetterStatus } from '@/types';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 12;

const statusTone: Record<LetterStatus, 'neutral' | 'success' | 'destructive'> = {
  draft: 'neutral',
  issued: 'success',
  revoked: 'destructive',
};

export default async function AdminLettersPage({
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

  const filters = parseLetterFilters(await searchParams, PAGE_SIZE);
  const [page, agencies] = await Promise.all([
    repos.letters.list(ctx, filters),
    repos.partners.listAgencies(ctx),
  ]);

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader title={t('letters.title')} description={t('letters.subtitle')} />
      <MockDataNotice />

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <FilterBar
            searchPlaceholder={t('letters.searchPlaceholder')}
            clearLabel={t('actions.clearFilters')}
            filters={[
              {
                name: 'status',
                label: t('columns.status'),
                options: letterStatusOptions.map((value) => ({
                  value,
                  label: value === 'all' ? t('filters.allStatuses') : t(`letterStatus.${value}`),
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
            icon={Stamp}
            title={t('empty.lettersTitle')}
            description={t('empty.lettersBody')}
          />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.reference')}</Th>
                  <Th>{t('columns.student')}</Th>
                  <Th>{t('columns.application')}</Th>
                  <Th>{t('columns.agency')}</Th>
                  <Th>{t('columns.university')}</Th>
                  <Th>{t('columns.issued')}</Th>
                  <Th>{t('columns.status')}</Th>
                  <Th>{t('columns.verification')}</Th>
                  <Th className="text-end">{t('columns.action')}</Th>
                </tr>
              }
            >
              {page.items.map((letter) => (
                <Tr key={letter.id}>
                  <Td className="tabular whitespace-nowrap font-mono text-xs">
                    {letter.reference}
                  </Td>
                  <Td className="font-medium">{letter.student_name}</Td>
                  <Td className="tabular whitespace-nowrap font-mono text-xs text-muted-foreground">
                    {letter.application_reference}
                  </Td>
                  <Td className="text-muted-foreground">
                    {letter.agency_name ?? t('source.direct')}
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {siteConfig.university.shortName}
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {letter.issued_at ? formatDate(letter.issued_at, locale) : '—'}
                  </Td>
                  <Td>
                    <Badge variant={statusTone[letter.status]} size="sm">
                      {t(`letterStatus.${letter.status}`)}
                    </Badge>
                  </Td>
                  <Td>
                    {/* Whether verification resolves — never the reference itself. */}
                    <span
                      className={
                        letter.verifiable ? 'text-xs text-success' : 'text-xs text-muted-foreground'
                      }
                    >
                      {letter.verifiable
                        ? t('letters.verificationActive')
                        : t('letters.verificationInactive')}
                    </span>
                  </Td>
                  <Td className="text-end">
                    <Link
                      href={`/admin/letters/${letter.id}`}
                      className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-accent underline-offset-4 hover:underline"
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
