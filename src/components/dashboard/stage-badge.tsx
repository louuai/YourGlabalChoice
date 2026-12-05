import { useTranslations } from 'next-intl';
import { Badge } from '@/components/ui/badge';
import type { ApplicationStage } from '@/features/students/types';

/**
 * The stage of an application, as a badge.
 *
 * The label comes from the `crm.stage.*` messages rather than a local map.
 * It used to be a hardcoded English lookup, which meant a French or Arabic
 * admin read "Documents pending" in every table on every screen — the labels
 * already existed in all three locales, they simply were not being used.
 *
 * `useTranslations` (not `getTranslations`) so this stays synchronous and can
 * be dropped into a table cell without making the row async. next-intl
 * supports the hook in Server Components, and every current call site is one.
 *
 * Colour never carries the meaning alone: the text says the stage too, so the
 * badge survives greyscale printing and colour-blind readers.
 */
const tone: Record<ApplicationStage, React.ComponentProps<typeof Badge>['variant']> = {
  lead: 'neutral',
  documents_pending: 'warning',
  under_review: 'info',
  admitted: 'success',
  letter_issued: 'accent',
  visa_processing: 'info',
  arrived: 'success',
  rejected: 'destructive',
  withdrawn: 'outline',
};

export function StageBadge({
  stage,
  size = 'md',
}: {
  stage: ApplicationStage;
  size?: React.ComponentProps<typeof Badge>['size'];
}) {
  const t = useTranslations('crm');
  return (
    <Badge variant={tone[stage]} size={size}>
      {t(`stage.${stage}`)}
    </Badge>
  );
}
