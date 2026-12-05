import { getTranslations, setRequestLocale } from 'next-intl/server';
import { DashboardShell } from '@/components/layout/dashboard-shell';
import { partnerNav } from '@/config/navigation';
import { routes } from '@/config/routes';
import { requireRole } from '@/lib/auth/guards';

export default async function PartnerLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const t = await getTranslations('partner');
  // Second layer: middleware already redirected, but a Server Component
  // must not assume that ran. Fails closed on its own.
  const user = await requireRole('partner');

  return (
    <DashboardShell
      sections={partnerNav}
      label={t('title')}
      title={t('title')}
      basePath="/partner"
      settingsHref={routes.partner.settings}
      user={{ name: user.fullName ?? user.email, email: user.email, avatarUrl: user.avatarUrl }}
    >
      {children}
    </DashboardShell>
  );
}
