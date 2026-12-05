import { getTranslations } from 'next-intl/server';
import { Ban, Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { createClient } from '@/lib/supabase/server';
import { usingMockData } from '@/lib/data';
import type { AgencyStatus } from '@/types';

/**
 * WHY A PARTNER CAN SEE NOTHING
 *
 * `is_active_partner()` — the helper behind every partner-facing RLS policy —
 * requires `agencies.status = 'active'`. A pending or suspended agency therefore
 * reads zero rows from every table, which is exactly right for data and
 * catastrophic for a first impression: without this notice, a freshly
 * registered agency signs in and finds a dashboard of zeroes and empty tables,
 * indistinguishable from a broken product.
 *
 * IT CANNOT READ THE AGENCY ROW EITHER. `agencies_select_own` is gated on the
 * same helper, so the repository returns null and the dashboard cannot even
 * name the agency. That is why this goes through `my_agency_status()`: a
 * SECURITY DEFINER function returning two non-sensitive fields for the caller's
 * OWN agency only, rather than relaxing a policy that is meant to cut a
 * suspended agency off from the table.
 *
 * RENDERS NOTHING WHEN THE AGENCY IS ACTIVE, so the dashboard is unchanged for
 * every partner who is actually working.
 */
export async function AgencyAccessNotice() {
  // Mock mode has no database and no RPC. The fixtures' partner belongs to an
  // active agency, so there is nothing to announce.
  if (usingMockData) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('my_agency_status');

  // A failure here must not take down the dashboard. The worst outcome of
  // staying silent is the pre-existing behaviour; the worst outcome of
  // throwing is a partner who cannot load the page at all.
  if (error || !data || data.length === 0) return null;

  const { agency_name: name, agency_status: status } = data[0] as {
    agency_name: string;
    agency_status: AgencyStatus;
  };
  if (status === 'active') return null;

  const t = await getTranslations('partner.access');
  const Icon = status === 'suspended' ? Ban : Clock;

  return (
    <Card
      variant="surface"
      className={
        status === 'suspended'
          ? 'mb-6 border-destructive/30 bg-destructive/8'
          : 'mb-6 border-gold/35 bg-gold-soft/50'
      }
    >
      <div className="flex items-start gap-3.5">
        <Icon
          aria-hidden
          className={
            status === 'suspended'
              ? 'mt-0.5 size-5 shrink-0 text-destructive'
              : 'mt-0.5 size-5 shrink-0 text-gold-deep'
          }
        />
        <div className="flex min-w-0 flex-col gap-1.5">
          <h2 className="text-sm font-semibold">{t(`${status}.title`)}</h2>
          <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
            {t(`${status}.body`, { agency: name })}
          </p>
        </div>
      </div>
    </Card>
  );
}
