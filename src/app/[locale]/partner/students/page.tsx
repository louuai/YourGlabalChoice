import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ArrowRight, UserPlus, Users } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { DocumentSummary } from '@/components/dashboard/document-summary';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { Pagination } from '@/components/dashboard/pagination';
import { EmptyState } from '@/components/ui/states';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatDate } from '@/lib/format';
import { parsePartnerStudentFilters, stageOptions } from '@/features/students/filters';
import { withCasework } from '@/features/partners/server/casework';
import { PartnerNextActionLabel } from '@/features/partners/components/partner-next-action';
import { isSettled } from '@/features/partners/next-action';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 10;

/**
 * PARTNER — STUDENTS
 *
 * The same repository call the admin list makes. The narrowing to this
 * partner's agency happens inside, driven by `ctx`, so there is no second
 * query here that could drift from the admin one.
 *
 * Columns are chosen for an agency's working day: who, which application,
 * where it has reached, what paperwork is outstanding, when it last moved.
 *
 * Identity data is not shown. `passport_number` never leaves the repository
 * — `StudentListRow` omits the field entirely rather than relying on the
 * template not to render it — and date of birth and phone are left out here
 * too. An agency does not need them to track progress.
 */
export default async function PartnerStudentsPage({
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

  const filters = parsePartnerStudentFilters(await searchParams, PAGE_SIZE);
  const page = await repos.students.list(ctx, filters);

  /**
   * ONE BATCHED CALL for the visible rows rather than one per student, and it
   * returns CHECKLISTS rather than tallies — a tally cannot say what is
   * missing, and "what is missing" is the column an agency actually works
   * from. See `documents.dossierByStudent` in the repository contract.
   */
  const cases = await withCasework(ctx, page.items);

  const documentLabels = {
    none: tp('documents.none'),
    pending: tp('documents.pendingSuffix'),
    rejected: tp('documents.rejectedSuffix'),
    complete: tp('documents.complete'),
    missing: tp('documents.missingSuffix'),
  };

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader
        title={tp('students.title')}
        description={tp('students.subtitle')}
        actions={
          <Button asChild variant="primary" size="sm">
            <Link href={routes.partner.newStudent}>
              <UserPlus aria-hidden />
              {tp('intake.cta')}
            </Link>
          </Button>
        }
      />
      <MockDataNotice />

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          {/* Only stage. Source and agency are constant for a partner. */}
          <FilterBar
            searchPlaceholder={tp('students.searchPlaceholder')}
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
            icon={Users}
            title={t('empty.studentsTitle')}
            description={tp('empty.studentsBody')}
            action={
              <Button asChild variant="primary" size="sm">
                <Link href={routes.partner.newStudent}>
                  <UserPlus aria-hidden />
                  {tp('intake.cta')}
                </Link>
              </Button>
            }
          />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.student')}</Th>
                  <Th>{t('columns.application')}</Th>
                  <Th>{t('columns.stage')}</Th>
                  <Th>{t('columns.documents')}</Th>
                  <Th>{tp('columns.nextAction')}</Th>
                  <Th>{t('columns.updated')}</Th>
                  <Th className="text-end">{t('columns.action')}</Th>
                </tr>
              }
            >
              {cases.map(({ student, dossier, action }) => (
                <Tr key={student.id}>
                  <Td className="font-medium">{student.full_name}</Td>
                  <Td className="tabular font-mono text-xs text-muted-foreground">
                    {student.application_reference ?? '—'}
                  </Td>
                  <Td>
                    <StageBadge stage={student.status} />
                  </Td>
                  <Td>
                    {/*
                      MEASURED AGAINST THE CHECKLIST, NOT AGAINST WHAT WAS
                      UPLOADED. Reading "3 / 3 complete" beside "2 required
                      documents are missing" is the exact confusion this column
                      exists to prevent: a tally of uploads counts what arrived
                      and says nothing about the slots nobody filled.

                      So the denominator is the number of MANDATORY slots and
                      the numerator is how many of them are approved. "Complete"
                      then means what an admin means by it.
                    */}
                    <DocumentSummary
                      summary={{
                        total: dossier.required,
                        approved: dossier.slots.filter(
                          (slot) => slot.mandatory && slot.status === 'approved',
                        ).length,
                        pending: dossier.pending,
                        rejected: dossier.rejected,
                      }}
                      missing={
                        // Nothing is owed on a case that has arrived, been
                        // refused or been withdrawn — see `isSettled`.
                        isSettled(student.status)
                          ? 0
                          : dossier.slots.filter(
                              (slot) => slot.mandatory && slot.status === 'missing',
                            ).length
                      }
                      labels={documentLabels}
                    />
                  </Td>
                  <Td className="max-w-[26ch]">
                    <PartnerNextActionLabel action={action} />
                  </Td>
                  <Td className="whitespace-nowrap text-muted-foreground">
                    {formatDate(student.updated_at, locale)}
                  </Td>
                  <Td className="text-end">
                    <Link
                      href={`/partner/students/${student.id}`}
                      className="inline-flex items-center gap-1 text-sm font-medium text-accent underline-offset-4 hover:underline"
                    >
                      {action.needsPartner ? tp('students.continueCta') : t('actions.open')}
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
