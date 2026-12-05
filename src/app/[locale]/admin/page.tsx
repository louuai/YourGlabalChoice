import { redirect } from '@/i18n/navigation';
import { routes } from '@/config/routes';

/**
 * `/admin` is a section root, not a page. The canonical overview lives at
 * `/admin/dashboard`, so this redirects rather than duplicating it.
 */
export default async function AdminIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect({ href: routes.admin.dashboard, locale });
}
