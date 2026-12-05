import { getTranslations } from 'next-intl/server';
import { ArrowRight } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import type { Agency, StudentSource } from '@/types';

/**
 * What this panel is allowed to know about the agency.
 *
 * Narrower than `Agency`, which carries `commission_rate`, `contact_email`
 * and `contract_signed_at`. Commercial terms are explicitly out of scope for
 * these screens, and a component that never receives them cannot render them
 * or serialise them into the React Server Components payload.
 */
export type AgencyContextView = {
  id: string;
  name: string;
  status: string;
};

export function toAgencyContextView(agency: Agency): AgencyContextView {
  return { id: agency.id, name: agency.name, status: agency.status };
}

const STATUS_TONE: Record<string, 'success' | 'warning' | 'destructive' | 'neutral'> = {
  active: 'success',
  pending: 'warning',
  suspended: 'destructive',
};

/**
 * WHERE THIS STUDENT CAME FROM
 *
 * Two shapes, never an empty card. A direct student gets a one-line statement
 * of that fact; an agency student gets the agency, its standing, and a way
 * through to it.
 *
 * The agency's status is worth showing here rather than only on the agency
 * screen: a suspended or still-pending partner changes how their referrals
 * should be handled, and the person working the case is the one who needs to
 * know. It also mirrors the access rule — `is_active_partner()` requires
 * `status = 'active'`, so a non-active agency currently cannot see its own
 * students, which is exactly the kind of thing that generates a confused
 * support message.
 */
export async function AgencyContext({
  agency,
  source,
}: {
  agency: AgencyContextView | null;
  source: StudentSource;
}) {
  const t = await getTranslations('crm');

  if (!agency) {
    return (
      <div className="flex flex-col gap-1.5">
        <p className="text-sm font-medium">{t('agencyContext.directTitle')}</p>
        <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
          {t('agencyContext.directBody')}
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium">{agency.name}</span>
          <Badge variant={STATUS_TONE[agency.status] ?? 'neutral'} size="sm">
            {t(`agencyStatus.${agency.status}`)}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {t('columns.source')}: {t(`source.${source}`)}
        </p>
      </div>

      {/*
        Two links, both to routes that exist today.

        The per-agency detail screen (`/admin/agencies/[id]`) is F5 work. Until
        it exists this points at the agency list rather than at a route that
        would 404 — a dead link on a real screen is worse than a slightly less
        direct one. Swap the href when F5 lands.
      */}
      <div className="flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <Link href={`${routes.admin.students}?agency=${agency.id}`}>
            {t('agencyContext.viewStudents')}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </Link>
        </Button>
        <Button asChild size="sm" variant="ghost">
          <Link href={routes.admin.agencies}>{t('agencyContext.view')}</Link>
        </Button>
      </div>
    </div>
  );
}
