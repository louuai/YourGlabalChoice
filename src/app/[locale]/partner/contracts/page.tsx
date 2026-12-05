import { redirect } from '@/i18n/navigation';
import { routes } from '@/config/routes';

/**
 * RETIRED ROUTE
 *
 * Contracts and commissions have no agreed model yet, so the nav item was
 * removed rather than left pointing at a placeholder. This redirect stays
 * behind so that a bookmark or an old link lands somewhere useful instead of
 * on a 404.
 *
 * Delete this file once it is clear nobody is holding the old link.
 */
export default async function PartnerContractsPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  redirect({ href: routes.partner.dashboard, locale });
}
