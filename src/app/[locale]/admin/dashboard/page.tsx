import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Building2, FileCheck2, FileText, FolderClock, Stamp, Users } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { MockDataNotice } from '@/components/dashboard/mock-data-notice';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';
import { getRepositories, repositoryContext } from '@/lib/data';
import { buildPriorityQueue, buildActivityFeed } from '@/features/admin/operations';
import { KpiCard } from '@/features/admin/components/kpi-card';
import { PriorityQueue } from '@/features/admin/components/priority-queue';
import { ActivityFeed } from '@/features/admin/components/activity-feed';
import { ApplicationPipeline } from '@/features/admin/components/application-pipeline';
import type { Locale } from '@/i18n/routing';

export const dynamic = 'force-dynamic';

/**
 * ADMIN COMMAND CENTER
 *
 * The screen answers four questions in the order an admin asks them:
 *
 *   1. Where does the operation stand?      → KPI row
 *   2. What needs me right now?             → priority queue
 *   3. Where is everything stuck?           → pipeline
 *   4. What changed since I last looked?    → activity
 *
 * Every number is a count of rows this caller can actually reach through the
 * repositories — nothing is projected, estimated or trended, so there is no
 * figure here that could be wrong in an interesting way. Every one of them is
 * also a link to the list that produced it, which is what makes this a console
 * rather than a report.
 *
 * The page stays thin on purpose: it fetches, then composes. The queue and
 * feed are assembled in `features/admin/operations.ts` from the same scoped
 * repository reads the list screens use, so there is no dashboard-specific
 * data path to keep in step at Supabase integration.
 */
export default async function AdminDashboardPage({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const user = await requireRole('admin');
  const ctx = repositoryContext(user);
  const repos = getRepositories();
  const t = await getTranslations('crm');

  const [students, applications, documentCounts, letters, partners, byStage, priority, activity] =
    await Promise.all([
      repos.students.count(ctx),
      repos.applications.count(ctx),
      repos.documents.countByStatus(ctx),
      repos.letters.count(ctx),
      repos.partners.count(ctx),
      repos.applications.countByStage(ctx),
      buildPriorityQueue(repos, ctx, 6),
      buildActivityFeed(repos, ctx, 8),
    ]);

  const awaitingReview = (byStage.under_review ?? 0) + (byStage.documents_pending ?? 0);

  // `emphasis` marks a tile as outstanding work rather than a total, which is
  // what earns the gold treatment. Totals stay neutral.
  const metrics = [
    { key: 'students', value: students, icon: Users, href: routes.admin.students },
    { key: 'applications', value: applications, icon: FileText, href: routes.admin.applications },
    {
      key: 'pendingDocuments',
      value: documentCounts.pending,
      icon: FolderClock,
      href: `${routes.admin.documents}?status=pending`,
      emphasis: true,
    },
    {
      key: 'pendingReviews',
      value: awaitingReview,
      icon: FileCheck2,
      href: `${routes.admin.applications}?stage=under_review`,
      emphasis: true,
    },
    { key: 'letters', value: letters, icon: Stamp, href: routes.admin.letters },
    { key: 'partners', value: partners, icon: Building2, href: routes.admin.agencies },
  ] as const;

  return (
    <>
      <DashboardPageHeader title={t('dashboard.title')} description={t('dashboard.subtitle')} />
      <MockDataNotice />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {metrics.map((metric) => (
          <KpiCard
            key={metric.key}
            label={t(`metrics.${metric.key}`)}
            value={metric.value}
            href={metric.href}
            icon={metric.icon}
            emphasis={'emphasis' in metric ? metric.emphasis : false}
          />
        ))}
      </div>

      {/*
        Priority queue leads and takes the wider column: it is the only section
        that asks for an action. Pipeline and activity are context beside it.
      */}
      <div className="mt-6 grid gap-6 xl:grid-cols-12">
        <div className="flex flex-col gap-6 xl:col-span-8">
          <PriorityQueue items={priority.items} total={priority.total} locale={locale} />
          <ApplicationPipeline byStage={byStage} />
        </div>

        <div className="xl:col-span-4">
          <ActivityFeed events={activity} locale={locale} />
        </div>
      </div>
    </>
  );
}
