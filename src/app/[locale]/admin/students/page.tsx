import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Users } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { StageBadge } from '@/components/dashboard/stage-badge';
import { DataTable, Td, Th, Tr } from '@/components/dashboard/data-table';
import { DocumentSummary } from '@/components/dashboard/document-summary';
import { FilterBar } from '@/components/dashboard/filter-bar';
import { Pagination } from '@/components/dashboard/pagination';
import { EmptyState } from '@/components/ui/states';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { formatRelative } from '@/lib/format';
import { parseStudentFilters, stageOptions, sourceOptions } from '@/features/students/filters';
import { encodeReturnTo } from '@/features/students/return-to';
import { StudentRowActions } from '@/features/students/components/student-row-actions';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

const PAGE_SIZE = 10;

const initialsOf = (name: string) =>
  name
    .split(' ')
    .slice(0, 2)
    .map((part) => part[0] ?? '')
    .join('')
    .toUpperCase();

/**
 * ADMIN — STUDENTS
 *
 * The admissions roster. Filter state lives in `searchParams`, so this stays a
 * Server Component: filtering and pagination happen next to the data instead
 * of shipping every row to the browser and hiding most of them with JS.
 *
 * ROW ANATOMY
 *
 * The student's name is the primary link — a whole row that is clickable is
 * hostile to keyboard users and makes text selection impossible, so the link
 * is the name and the rest of the row is inert. Everything else lives in one
 * action menu, which keeps the action column narrow and the table scannable.
 *
 * Each row link carries the current filters as `?back=…`, so returning from a
 * student lands back on the same filtered page rather than an unfiltered
 * first page. That value is sanitised on the way out — see `return-to.ts`.
 *
 * Document counts come from one batched repository call for the visible page,
 * not one call per row.
 *
 * Email is shown under the name because contacting a student is routine.
 * `passport_number` never leaves the repository — `StudentListRow` omits the
 * field entirely — and date of birth is not surfaced here.
 */
export default async function AdminStudentsPage({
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

  const rawParams = await searchParams;
  const filters = parseStudentFilters(rawParams, PAGE_SIZE);
  const backTo = encodeReturnTo(rawParams);
  const suffix = backTo ? `?back=${encodeURIComponent(backTo)}` : '';

  const [page, agencies] = await Promise.all([
    repos.students.list(ctx, filters),
    repos.partners.listAgencies(ctx),
  ]);

  // One batched call for the whole page. Deliberately NOT one letter lookup
  // per row: an N+1 that is invisible against an in-memory array becomes N+1
  // round trips the moment Supabase is behind the same interface.
  const documentSummaries = await repos.documents.summaryByStudent(
    ctx,
    page.items.map((s) => s.id),
  );

  const documentLabels = {
    none: t('documents.none'),
    pending: t('documents.pendingSuffix'),
    rejected: t('documents.rejectedSuffix'),
    complete: t('documents.complete'),
  };

  const from = (page.page - 1) * page.pageSize + 1;
  const to = Math.min(page.page * page.pageSize, page.total);

  return (
    <>
      <DashboardPageHeader title={t('students.title')} description={t('students.subtitle')} />
      <MockDataNotice />

      <Card variant="surface" padding="none">
        <div className="border-b border-border p-4">
          <FilterBar
            searchPlaceholder={t('students.searchPlaceholder')}
            clearLabel={t('actions.clearFilters')}
            filters={[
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
            description={t('empty.studentsFilterBody')}
          />
        ) : (
          <>
            <DataTable
              head={
                <tr>
                  <Th>{t('columns.student')}</Th>
                  <Th>{t('columns.source')}</Th>
                  <Th>{t('columns.application')}</Th>
                  <Th>{t('columns.documents')}</Th>
                  <Th>{t('columns.updated')}</Th>
                  <Th className="text-end">{t('columns.action')}</Th>
                </tr>
              }
            >
              {page.items.map((student) => {
                return (
                  <Tr key={student.id}>
                    <Td>
                      <span className="flex items-center gap-3">
                        <Avatar className="hidden size-8 shrink-0 sm:flex">
                          <AvatarFallback className="bg-primary/8 text-2xs font-semibold text-primary">
                            {initialsOf(student.full_name)}
                          </AvatarFallback>
                        </Avatar>
                        <span className="flex min-w-0 flex-col">
                          <Link
                            href={`/admin/students/${student.id}${suffix}`}
                            className="truncate font-medium underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            {student.full_name}
                          </Link>
                          <span className="truncate text-xs text-muted-foreground">
                            {student.email}
                          </span>
                        </span>
                      </span>
                    </Td>

                    <Td>
                      <span className="flex flex-col gap-1">
                        <Badge
                          variant={student.source === 'direct' ? 'accent' : 'neutral'}
                          size="sm"
                          className="w-fit"
                        >
                          {t(`source.${student.source}`)}
                        </Badge>
                        {student.agency_name && (
                          <span className="truncate text-xs text-muted-foreground">
                            {student.agency_name}
                          </span>
                        )}
                      </span>
                    </Td>

                    <Td>
                      <span className="flex flex-col gap-1">
                        <StageBadge stage={student.status} size="sm" />
                        {student.application_reference && (
                          <span className="tabular font-mono text-2xs text-muted-foreground">
                            {student.application_reference}
                          </span>
                        )}
                      </span>
                    </Td>

                    <Td>
                      <DocumentSummary
                        summary={documentSummaries[student.id]}
                        labels={documentLabels}
                      />
                    </Td>

                    <Td className="whitespace-nowrap text-muted-foreground">
                      {formatRelative(student.updated_at, locale)}
                    </Td>

                    <Td className="text-end">
                      <StudentRowActions
                        studentId={student.id}
                        studentName={student.full_name}
                        studentHref={`/admin/students/${student.id}${suffix}`}
                        applicationHref={
                          student.application_id
                            ? `${routes.admin.applications}/${student.application_id}`
                            : null
                        }
                        documentsHref={`${routes.admin.documents}?q=${encodeURIComponent(student.full_name)}`}
                        letterHref={null}
                      />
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
