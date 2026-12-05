'use client';

import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { PaymentStatus } from '@/lib/data/types';

/**
 * The four payment states, as one badge.
 *
 * Shaped on `StageBadge`: a tone map at module scope, the label through i18n,
 * and never colour alone — the word is the status and the colour repeats it,
 * so the table survives greyscale and colour-blindness.
 *
 * `notConfigured` is `outline` rather than a warning tone on purpose. Nobody
 * has done anything wrong; a total simply has not been agreed yet, and
 * painting it red would put a hundred untouched cases in alarm colours.
 */
const TONE: Record<PaymentStatus, 'outline' | 'neutral' | 'warning' | 'success'> = {
  notConfigured: 'outline',
  unpaid: 'neutral',
  partial: 'warning',
  paid: 'success',
};

export function PaymentStatusBadge({
  status,
  size = 'sm',
}: {
  status: PaymentStatus;
  size?: 'sm' | 'md' | 'lg';
}) {
  const t = useTranslations('crm');
  return (
    <Badge variant={TONE[status]} size={size}>
      {t(`paymentStatus.${status}`)}
    </Badge>
  );
}
