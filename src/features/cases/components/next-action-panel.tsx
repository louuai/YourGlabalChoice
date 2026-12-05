import { getTranslations } from 'next-intl/server';
import { ArrowRight, Ban, CheckCircle2, Clock, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { NextAction, NextActionTone } from '../lifecycle';

/**
 * WHAT TO DO NEXT
 *
 * The operational centre of the case page, and deliberately the loudest thing
 * on it after the student's name. An admin working a queue should be able to
 * open a case, read one line, and act.
 *
 * The action is computed by `nextActionFor` in the lifecycle module, not
 * decided here — this component renders a decision it is given. That keeps the
 * rule in one testable place instead of spread across JSX conditionals.
 *
 * FOUR TONES, AND ONLY ONE OF THEM IS A BUTTON
 *
 *   action  — something for the admin to do now. Gets the primary control.
 *   waiting — the ball is with the student or the agency. No button, because
 *             offering one would imply the admin can move it and they cannot.
 *   done    — the case is finished.
 *   blocked — rejected or withdrawn.
 *
 * Colour never carries the meaning: the label states it and the icon repeats
 * it, so the panel survives greyscale and colour-blindness.
 *
 * THE SECOND LINE: MONEY
 *
 * `payment` is an OPTIONAL, SEPARATE prompt rendered under the lifecycle one.
 * It exists because payments are deliberately NOT a lifecycle stage — there is
 * no `payment` member of `NextAction['section']`, `nextActionFor` never
 * returns one, and `lifecycle.ts` knows nothing about a balance. Folding money
 * into the lifecycle action would have been the smaller diff and would have
 * recreated exactly the admission -> payment -> travel coupling that Slice 1
 * removed.
 *
 * So the two are computed independently and rendered together: the case tells
 * the admin what to do with the FILE, and this line tells them what to do
 * about the MONEY. Either can be absent. Neither gates the other.
 */
const ICON: Record<NextActionTone, LucideIcon> = {
  action: ArrowRight,
  waiting: Clock,
  done: CheckCircle2,
  blocked: Ban,
};

const SHELL: Record<NextActionTone, string> = {
  action: 'border-accent/35 bg-accent-soft',
  waiting: 'border-gold/35 bg-gold-soft/50',
  done: 'border-border bg-secondary',
  blocked: 'border-destructive/30 bg-destructive/8',
};

const ACCENT: Record<NextActionTone, string> = {
  action: 'text-accent',
  waiting: 'text-gold-deep',
  done: 'text-muted-foreground',
  blocked: 'text-destructive',
};

/**
 * The money line. Computed from the payment ledger, never from a case stage.
 *
 *   setUp   — no total agreed yet.
 *   record  — a balance remains.
 *   settled — paid in full. Informational, and deliberately NOT a control:
 *             there is nothing left to record and a button that the repository
 *             would refuse is worse than no button.
 */
export type PaymentPrompt = {
  kind: 'setUp' | 'record' | 'settled';
  /** Formatted server-side. The remaining balance, for `record`. */
  amount?: string;
};

export async function NextActionPanel({
  action,
  payment,
  className,
}: {
  action: NextAction;
  payment?: PaymentPrompt | null;
  className?: string;
}) {
  const t = await getTranslations('crm');
  const Icon = ICON[action.tone];

  // The anchor target lives on this page; only genuinely external steps carry
  // an href from the lifecycle module.
  const href =
    action.href ?? (action.section ? `#${action.section}` : null);

  return (
    <section
      aria-labelledby="next-action-heading"
      className={cn(
        'flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-5',
        SHELL[action.tone],
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        <Icon aria-hidden className={cn('mt-0.5 size-5 shrink-0', ACCENT[action.tone])} />
        <div className="min-w-0">
          <h2
            id="next-action-heading"
            className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground"
          >
            {t('caseAction.heading')}
          </h2>
          <p className="mt-0.5 text-sm font-medium leading-snug">
            {t(`caseAction.${action.key}`, action.values ?? {})}
          </p>
        </div>
      </div>

      {action.tone === 'action' && href && (
        <Button asChild size="sm" className="shrink-0 self-start sm:self-auto">
          <a href={href}>
            {t(`caseAction.cta.${action.key}`)}
            <ArrowRight aria-hidden className="rtl:rotate-180" />
          </a>
        </Button>
      )}

      {/*
        The money, on its own line, below the lifecycle action and separated
        from it — visually as well as in the model, because they are two
        independent questions and an admin should not read them as one
        sequence. `#payment` is the section anchor that already exists on the
        case page.
      */}
      {payment && (
        <div className="flex w-full basis-full flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3 sm:mt-1">
          <p className="flex min-w-0 items-start gap-2 text-xs leading-relaxed">
            {payment.kind === 'settled' ? (
              <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
            ) : (
              <Wallet aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
            )}
            {t(`payment.prompt.${payment.kind}`, payment.amount ? { amount: payment.amount } : {})}
          </p>
          {payment.kind !== 'settled' && (
            <Button asChild size="sm" variant="outline" className="shrink-0">
              <a href="#payment">
                {t(`payment.prompt.cta.${payment.kind}`)}
                <ArrowRight aria-hidden className="rtl:rotate-180" />
              </a>
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
