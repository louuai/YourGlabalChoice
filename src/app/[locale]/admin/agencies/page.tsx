import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BellRing, Building2 } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { Pagination } from '@/components/dashboard/pagination';
import { EmptyState } from '@/components/ui/states';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatRelative } from '@/lib/format';
import {
  agencySortOptions,
  agencyStatusOptions,
  parseAgencyFilters,
} from '@/features/agencies/filters';
import { AgencyStatusBadge } from '@/features/agencies/components/agency-status-badge';
import { AgencyFormDialog } from '@/features/agencies/components/agency-form-dialog';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * ADMIN — THE PARTNER NETWORK
 * ===========================
 *
 * Which agencies introduce students to YCG, whether each is currently allowed
 * to, and whether it is actually sending anyone.
 *
 * THE TWO NUMBERS ARE THE POINT. A table of names, countries and statuses
 * answers "who did we sign", which an admin already knows. `studentCount` and
 * `activeApplicationCount` answer "which of these is a real channel and which
 * went quiet after the contract was signed" — the question that changes what
 * the admin does next. `lastActivityAt` is the tiebreak: an agency with twenty
 * students and nothing moving for four months is a different problem from one
 * with two submitted this week.
 *
 * FILTER STATE LIVES IN `searchParams`, so this stays a Server Component with
 * no client state, the back button works, and a filtered view is a URL an
 * admin can send to a colleague.
 *
 * NO DELETE CONTROL, anywhere on this screen. An agency owns students and
 * `profiles.agency_id` is `on delete restrict`; suspension is both reversible
 * and what the business actually means. See `setStatus` on the repository.
 */
const PAGE_SIZE = 10;

export default async function AdminAgenciesPage({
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

  const t = await getTranslations('admin.agencies');
  const tCrm = await getTranslations('crm');

  const filters = parseAgencyFilters(await searchParams, PAGE_SIZE);

  /**
   * Three independent reads, in parallel: the page itself, the country list
   * that populates its filter, and how many agencies are waiting for review.
   *
   * THE THIRD ONE IS THE REVIEW QUEUE, and it exists because the admin is now
   * the ONLY verification step in partner registration. There is no
   * confirmation e-mail any more: an agency registers, is created `pending`,
   * and reads nothing until somebody here activates it. A registration nobody
   * notices is a partner who signed up and then waited on silence — so the
   * count is surfaced whether or not the current filter would have shown it.
   *
   * `pageSize: 1` because only `total` is read. The rows are never rendered.
   */
  const [page, countries, pendingPage] = await Promise.all([
    repos.partners.list(ctx, filters),
    repos.partners.countries(ctx),
    repos.partners.list(ctx, { ...filters, search: undefined, country: 'all', status: 'pending', page: 1, pageSize: 1 }),
  ]);
  const pendingCount = pendingPage.total;

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader
        title={t('title')}
        description={t('subtitle')}
        actions={<AgencyFormDialog mode="create" />}
      />
      <MockDataNotice />

      {/*
        Shown only when there is something to do, and it links to the filtered
        view rather than describing where to find it. Hidden entirely at zero:
        a permanent "0 waiting" panel is a panel an admin stops reading.
      */}
      {pendingCount > 0 && (
        <Card variant="surface" padding="md" className="border-gold/35 bg-gold-soft/40">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-start gap-2 text-sm leading-relaxed">
              <BellRing aria-hidden className="mt-0.5 size-4 shrink-0 text-gold-deep" />
              {t('pendingReview', { count: pendingCount })}
            </p>
            <Button asChild size="sm" variant="outline">
              <Link href={`${routes.admin.agencies}?status=pending`}>
                {t('reviewPending')}
              </Link>
            </Button>
          </div>
        </Card>
      )}

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <FilterBar
            searchPlaceholder={t('searchPlaceholder')}
            clearLabel={tCrm('actions.clearFilters')}
            filters={[
              {
                name: 'status',
                label: t('columns.status'),
                options: agencyStatusOptions.map((value) => ({
                  value,
                  label: value === 'all' ? t('filters.allStatuses') : t(`status.${value}`),
                })),
              },
              {
                name: 'country',
                label: t('columns.country'),
                options: [
                  { value: 'all', label: t('filters.allCountries') },
                  // Whatever the catalogue actually contains — not every ISO
                  // country, which would be a 250-item dropdown of which 246
                  // match nothing.
                  ...countries.map((code) => ({ value: code, label: code })),
                ],
              },
              {
                name: 'sort',
                label: t('filters.sort'),
                options: agencySortOptions.map((value) => ({
                  value,
                  label: t(`filters.sortBy.${value}`),
                })),
              },
            ]}
          />
        </div>

        {page.items.length === 0 ? (
          <EmptyState icon={Building2} title={t('emptyTitle')} description={t('emptyBody')} />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.agency')}</Th>
                  <Th>{t('columns.country')}</Th>
                  <Th>{t('columns.status')}</Th>
                  <Th>{t('columns.students')}</Th>
                  <Th>{t('columns.activeApplications')}</Th>
                  <Th>{t('columns.lastActivity')}</Th>
                </tr>
              }
            >
              {page.items.map((agency) => (
                <Tr key={agency.id}>
                  <Td>
                    <span className="flex min-w-0 flex-col">
                      <Link
                        href={`${routes.admin.agencies}/${agency.id}`}
                        className="truncate font-medium hover:text-accent"
                      >
                        {agency.name}
                      </Link>
                      {/* The legal name is what appears on the contract, and
                          it is routinely not the trading name. Small rather
                          than in its own column: an admin needs it when they
                          are looking for it, not in every scan. */}
                      <span className="truncate text-2xs text-muted-foreground">
                        {agency.legal_name}
                      </span>
                    </span>
                  </Td>
                  <Td className="font-mono text-2xs">{agency.country}</Td>
                  <Td>
                    <AgencyStatusBadge status={agency.status} />
                  </Td>
                  <Td className="tabular">{agency.studentCount}</Td>
                  <Td className="tabular">{agency.activeApplicationCount}</Td>
                  <Td className="text-2xs text-muted-foreground">
                    {agency.lastActivityAt
                      ? formatRelative(agency.lastActivityAt, locale)
                      : t('neverActive')}
                  </Td>
                </Tr>
              ))}
            </DataTable>

            <div className="border-t border-border p-4">
              <Pagination
                page={page.page}
                pageCount={page.pageCount}
                total={page.total}
                label={tCrm('pagination.showing', { from, to, total: page.total })}
                previousLabel={tCrm('pagination.previous')}
                nextLabel={tCrm('pagination.next')}
              />
            </div>
          </>
        )}
      </Card>
    </>
  );
}
