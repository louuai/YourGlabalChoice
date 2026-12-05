import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Settings } from 'lucide-react';
import { DashboardPageHeader } from '@/components/layout/page-shell';
import { EmptyState } from '@/components/dashboard/empty-state';

export default async function Page({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('admin');
  const tCommon = await getTranslations('common');

  return (
    <>
      <DashboardPageHeader title={t('nav.settings')} />
      <EmptyState icon={Settings} title={t('nav.settings')} description={tCommon('phase1Notice')} />
    </>
  );
}
