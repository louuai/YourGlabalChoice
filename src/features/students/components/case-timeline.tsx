import { getTranslations } from 'next-intl/server';
import {
  CheckCircle2,
  FileUp,
  FileX2,
  GitCommitHorizontal,
  Stamp,
  Ban,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Locale } from '@/i18n/routing';
import type { TimelineItem, TimelineKind } from '@/features/students/case-timeline';

const ICON: Record<TimelineKind, LucideIcon> = {
  stage_changed: GitCommitHorizontal,
  document_uploaded: FileUp,
  document_approved: CheckCircle2,
  document_rejected: FileX2,
  letter_prepared: Stamp,
  letter_issued: Stamp,
  letter_revoked: Ban,
};

/**
 * Tone per entry. `text-success` is avoided throughout — it measures 3.70:1
 * on the card background, below AA for text this size. Settled-and-fine reads
 * as muted; only problems and milestones take colour.
 */
const TONE: Record<TimelineKind, string> = {
  stage_changed: 'text-accent',
  document_uploaded: 'text-muted-foreground',
  document_approved: 'text-muted-foreground',
  document_rejected: 'text-destructive',
  letter_prepared: 'text-muted-foreground',
  letter_issued: 'text-gold-deep',
  letter_revoked: 'text-destructive',
};

/**
 * THE CASE TIMELINE
 *
 * The student's journey as a single vertical thread. Reading top to bottom
 * should explain how the case reached its current state.
 *
 * Every entry is phrased without an actor — see `case-timeline.ts` for why
 * that is a correctness requirement rather than a copy choice.
 */
export async function CaseTimeline({
  items,
  locale,
  emptyBody,
}: {
  items: TimelineItem[];
  locale: Locale;
  emptyBody: string;
}) {
  const t = await getTranslations('crm');

  if (items.length === 0) {
    return <p className="text-sm text-muted-foreground">{emptyBody}</p>;
  }

  return (
    <ol className="relative flex flex-col">
      {items.map((item, index) => {
        const Icon = ICON[item.kind];
        const last = index === items.length - 1;

        return (
          <li key={item.id} className="relative flex gap-3.5 pb-5 last:pb-0">
            {/* Rail drawn between markers, stopping at the last one so the
                thread does not trail into empty space. */}
            {!last && (
              <span
                aria-hidden
                className="absolute bottom-0 start-[0.6875rem] top-7 w-px bg-border"
              />
            )}

            <span
              aria-hidden
              className={cn(
                'relative z-10 mt-0.5 inline-flex size-[1.375rem] shrink-0 items-center justify-center rounded-full border border-border bg-card',
                TONE[item.kind],
              )}
            >
              <Icon className="size-3" />
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {item.kind === 'stage_changed' && item.stage
                  ? t('timeline.stage_changed', { stage: t(`stage.${item.stage}`) })
                  : t(`timeline.${item.kind}`)}
              </p>

              {item.subject && (
                <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.subject}</p>
              )}

              {item.reason && (
                <p className="mt-1 max-w-prose text-xs leading-relaxed text-muted-foreground">
                  {item.reason}
                </p>
              )}

              <time
                dateTime={item.at}
                className="mt-1 block text-2xs uppercase tracking-[0.06em] text-muted-foreground/80"
              >
                {formatDate(item.at, locale)}
              </time>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
