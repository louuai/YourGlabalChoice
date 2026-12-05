import { useTranslations } from 'next-intl';
import { CheckCircle2, Clock, Ban } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import type { AgencyStatus } from '@/types';

/**
 * An agency's status, as a badge.
 *
 * THIS IS AN ACCESS STATE, NOT A WORKFLOW LABEL. `is_active_partner()` — the
 * helper behind every partner-facing RLS policy — requires `status = 'active'`,
 * so these three words are the difference between a company being able to open
 * the product and not. The badge is read that way, and the icons say so:
 *
 *   pending    the record exists, nobody can log in yet
 *   active     the agency's users can work
 *   suspended  access revoked, records kept
 *
 * `useTranslations` rather than `getTranslations` so this stays synchronous and
 * drops into a table cell without making the row async — next-intl supports the
 * hook in Server Components, and every call site is one.
 *
 * Colour never carries the meaning alone: the text states the status and the
 * icon repeats it, so the badge survives greyscale and colour-blindness.
 */
const TONE: Record<AgencyStatus, React.ComponentProps<typeof Badge>['variant']> = {
  pending: 'warning',
  active: 'success',
  suspended: 'destructive',
};

const ICON: Record<AgencyStatus, LucideIcon> = {
  pending: Clock,
  active: CheckCircle2,
  suspended: Ban,
};

export function AgencyStatusBadge({
  status,
  size = 'sm',
}: {
  status: AgencyStatus;
  size?: React.ComponentProps<typeof Badge>['size'];
}) {
  const t = useTranslations('admin.agencies');
  const Icon = ICON[status];

  return (
    <Badge variant={TONE[status]} size={size}>
      <Icon aria-hidden />
      {t(`status.${status}`)}
    </Badge>
  );
}
