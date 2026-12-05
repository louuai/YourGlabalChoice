import { redirect } from '@/i18n/navigation';
import { routes } from '@/config/routes';

/**
 * `/partner` is a section root, not a page. The canonical overview lives at
 * `/partner/dashboard`, so this redirects rather than duplicating it — the
 * same arrangement as `/admin`.
 */
export default async function PartnerIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect({ href: routes.partner.dashboard, locale });
}
