import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, Wallet } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { Pagination } from '@/components/dashboard/pagination';
import { EmptyState } from '@/components/ui/states';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate, formatMoney } from '@/lib/format';
import { parsePaymentFilters, paymentStatusOptions } from '@/features/payments/filters';
import { PaymentStatusBadge } from '@/features/payments/components/payment-status-badge';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 12;

/**
 * THE PAYMENTS DASHBOARD
 * ======================
 *
 * One screen, five questions:
 *
 *   who has not paid          -> filter `unpaid`
 *   who has partly paid       -> filter `partial`, and it is the default sort
 *   who is settled            -> filter `paid`
 *   how much remains, per case-> the Remaining column
 *   when did money last arrive-> the Last payment column
 *
 * WHY EVERY CASE IS A ROW, INCLUDING ONES WITH NO ACCOUNT
 *
 * "Which students have not paid" includes the ones nobody has agreed a total
 * for — those are the loudest form of the question, and a list driven from the
 * payments table could not show them at all. So the list is driven from
 * applications and the ledger is joined onto it, and a case with no account
 * appears as `notConfigured`.
 *
 * SORTED BY WHAT IS OWED, not alphabetically: partial first, then unpaid, then
 * unconfigured, then settled, and within each by the largest balance. An admin
 * opening this screen is looking for money, not for a name.
 *
 * DELIBERATELY NOT HERE: a chart, a per-status KPI strip, an ageing report. The
 * table already carries the status and the filter already counts it; a strip
 * repeating that is decoration. Three figures sit above it and nothing else.
 */
export default async function AdminPaymentsPage({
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

  const filters = parsePaymentFilters(await searchParams, PAGE_SIZE);
  const [page, stats, agencies] = await Promise.all([
    repos.payments.list(ctx, filters),
    repos.payments.stats(ctx),
    repos.partners.listAgencies(ctx),
  ]);

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  /**
   * The three figures, and only when the accounts share a currency.
   *
   * Adding euros to dollars produces a number that is not money. When they
   * differ the strip is withheld entirely rather than shown with a misleading
   * symbol — the per-row figures below are still correct, each in its own
   * currency.
   */
  const totals = stats.currency
    ? [
        { label: t('payment.totalDue'), value: formatMoney(stats.totalDue, stats.currency, locale) },
        { label: t('payment.totalPaid'), value: formatMoney(stats.totalPaid, stats.currency, locale) },
        { label: t('payment.remaining'), value: formatMoney(stats.remaining, stats.currency, locale) },
      ]
    : null;

  return (
    <>
      <DashboardPageHeader title={t('payments.title')} description={t('payments.subtitle')} />
      <MockDataNotice />

      {totals && (
        <div className="mb-4 grid gap-3 sm:grid-cols-3">
          {totals.map((figure) => (
            <Card key={figure.label} variant="surface" padding="md">
              <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
                {figure.label}
              </p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{figure.value}</p>
            </Card>
          ))}
        </div>
      )}
      {!totals && stats.accounts > 0 && (
        // Said, rather than silently omitted: an admin who expected a total
        // should learn why there isn't one.
        <p className="mb-4 text-xs leading-relaxed text-muted-foreground">
          {t('payments.mixedCurrencies')}
        </p>
      )}

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <FilterBar
            searchPlaceholder={t('payments.searchPlaceholder')}
            clearLabel={t('actions.clearFilters')}
            filters={[
              {
                name: 'status',
                label: t('columns.status'),
                options: paymentStatusOptions.map((value) => ({
                  value,
                  label:
                    value === 'all' ? t('filters.allStatuses') : t(`paymentStatus.${value}`),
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
            icon={Wallet}
            title={t('empty.paymentsTitle')}
            description={t('empty.paymentsBody')}
          />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.student')}</Th>
                  <Th>{t('columns.reference')}</Th>
                  <Th>{t('columns.agency')}</Th>
                  <Th className="text-end">{t('payment.totalDue')}</Th>
                  <Th className="text-end">{t('payment.totalPaid')}</Th>
                  <Th className="text-end">{t('payment.remaining')}</Th>
                  <Th>{t('columns.status')}</Th>
                  <Th>{t('payment.lastPayment')}</Th>
                  <Th className="text-end">{t('columns.action')}</Th>
                </tr>
              }
            >
              {page.items.map((row) => {
                const money = (value: number | null) =>
                  value === null ? '—' : formatMoney(value, row.currency, locale);
                return (
                  <Tr key={row.applicationId}>
                    <Td className="font-medium">
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{row.studentName}</span>
                        {row.programName && (
                          <span className="truncate text-xs text-muted-foreground">
                            {row.programName}
                          </span>
                        )}
                      </span>
                    </Td>
                    <Td className="tabular whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {row.applicationReference}
                    </Td>
                    <Td className="text-muted-foreground">
                      {row.agencyName ?? t('source.direct')}
                    </Td>
                    <Td className="whitespace-nowrap text-end tabular-nums">
                      {money(row.totalDue)}
                    </Td>
                    <Td className="whitespace-nowrap text-end tabular-nums">
                      {/* The count sits with the figure: "1,500 (3 payments)"
                          answers "how much" and "how often" in one cell. */}
                      {formatMoney(row.totalPaid, row.currency, locale)}
                      {row.paymentCount > 0 && (
                        <span className="ms-1 text-2xs text-muted-foreground">
                          ({row.paymentCount})
                        </span>
                      )}
                    </Td>
                    <Td className="whitespace-nowrap text-end font-medium tabular-nums">
                      {money(row.remaining)}
                    </Td>
                    <Td>
                      <PaymentStatusBadge status={row.status} />
                    </Td>
                    <Td className="whitespace-nowrap text-muted-foreground">
                      {row.lastPaymentOn ? formatDate(row.lastPaymentOn, locale) : '—'}
                    </Td>
                    <Td className="text-end">
                      {/* Straight to the case's payment section, which is where
                          every payment control lives. There is no separate
                          payment editor, because a payment without the student
                          in front of you is a payment recorded against the
                          wrong file. */}
                      <Link
                        href={`${routes.admin.students}/${row.studentId}#payment`}
                        className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-accent underline-offset-4 hover:underline"
                      >
                        {t('actions.open')}
                        <ArrowRight aria-hidden className="size-3.5 rtl:rotate-180" />
                      </Link>
                    </Td>
                  </Tr>
                );
              })}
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
