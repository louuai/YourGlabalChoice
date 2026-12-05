import type { NavSection } from '@/config/navigation';
import { DemoBanner } from '@/components/dashboard/demo-banner';
import { DashboardSidebar } from './dashboard-sidebar';
import { DashboardTopbar } from './dashboard-topbar';

/**
 * Two-column application shell shared by Admin and Partner.
 * Sidebar is fixed on desktop and becomes a Sheet below `lg`.
 */
export function DashboardShell({
  sections,
  label,
  title,
  settingsHref,
  basePath,
  user,
  children,
}: {
  sections: NavSection[];
  label: string;
  title: string;
  settingsHref: string;
  /** Which detail routes the header's search and bell link into. */
  basePath: '/admin' | '/partner';
  user: { name: string; email: string; avatarUrl?: string | null };
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-dvh bg-surface-sunken">
      <aside className="fixed inset-y-0 start-0 z-40 hidden w-64 lg:block">
        <DashboardSidebar sections={sections} label={label} />
      </aside>

      <div className="flex min-h-dvh flex-col lg:ps-64">
        <DashboardTopbar
          title={title}
          sections={sections}
          label={label}
          settingsHref={settingsHref}
          basePath={basePath}
          user={user}
        />
        <main className="flex-1 px-4 py-6 md:px-6 md:py-8">
          <DemoBanner />
          {children}
        </main>
      </div>
    </div>
  );
}
