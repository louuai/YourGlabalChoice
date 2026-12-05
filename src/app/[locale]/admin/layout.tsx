import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { adminNav } from '@/config/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';

export default async function AdminLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('admin');
  // Second layer: middleware already redirected, but a Server Component
  // must not assume that ran. Fails closed on its own.
  const user = await requireRole('admin');

  return (
    <DashboardShell
      sections={adminNav}
      label={t('title')}
      title={t('title')}
      basePath="/admin"
      settingsHref={routes.admin.settings}
      user={{ name: user.fullName ?? user.email, email: user.email, avatarUrl: user.avatarUrl }}
    >
      {children}
    </DashboardShell>
  );
}
