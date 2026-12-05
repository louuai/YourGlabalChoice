import { getTranslations } from 'next-intl/server';
import { CircleAlert, CircleCheck, CircleDashed, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PartnerActionTone, PartnerNextAction } from '../next-action';

/**
 * WHAT THE AGENCY SHOULD DO NEXT, RENDERED.
 *
 * A Server Component: the action is derived server-side and never changes
 * without a page read, so shipping this to the browser would ship state that
 * cannot move.
 *
 * THE ICON NEVER CARRIES THE MEANING. Every tone renders a full sentence — an
 * agency scanning a list in greyscale, or with a screen reader, reads exactly
 * what an agency looking at the colours does.
 */
const ICON: Record<PartnerActionTone, typeof CircleAlert> = {
  action: CircleAlert,
  waiting: Clock,
  done: CircleCheck,
  closed: CircleDashed,
};

const TONE: Record<PartnerActionTone, string> = {
  action: 'text-destructive',
  waiting: 'text-muted-foreground',
  done: 'text-success',
  closed: 'text-muted-foreground/60',
};

export async function PartnerNextActionLabel({
  action,
  className,
}: {
  action: PartnerNextAction;
  className?: string;
}) {
  const tp = await getTranslations('partner');
  const Icon = ICON[action.tone];

  return (
    <span className={cn('flex items-start gap-1.5 text-sm', className)}>
      <Icon aria-hidden className={cn('mt-0.5 size-3.5 shrink-0', TONE[action.tone])} />
      <span className={action.tone === 'action' ? 'font-medium' : 'text-muted-foreground'}>
        {tp(`nextAction.${action.key}`, action.values)}
      </span>
    </span>
  );
}
