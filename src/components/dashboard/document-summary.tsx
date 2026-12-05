import { cn } from '@/lib/utils';
import type { DocumentStatusSummary } from '@/lib/data/types';

/**
 * A student's document position, in one line.
 *
 * Reads as "3 / 5" — approved over total — with one note beside it naming the
 * single most urgent thing outstanding.
 *
 * `missing` IS OPTIONAL AND IT MATTERS. A caller that counts only uploaded
 * documents cannot know what was never supplied, and such a caller must not
 * claim "complete": a dossier with two mandatory slots still empty and nothing
 * pending would otherwise read as finished. Callers that DO know — anything
 * holding a `buildDossier` checklist — pass the count, and the note says so.
 *
 * Colour is never the only signal. The pending and rejected states are spelled
 * out in words as well as tinted, so the column still reads correctly in
 * greyscale and for a colour-blind user.
 */
export function DocumentSummary({
  summary,
  labels,
  missing = 0,
  className,
}: {
  summary: DocumentStatusSummary | undefined;
  labels: {
    none: string;
    pending: string;
    rejected: string;
    complete: string;
    /** Required only by callers that pass `missing`. */
    missing?: string;
  };
  /** Mandatory checklist slots with nothing in them. Omit when unknown. */
  missing?: number;
  className?: string;
}) {
  // Nothing uploaded AND nothing owed. A dossier with empty mandatory slots
  // still has something to say, so it falls through to the note below.
  if ((!summary || summary.total === 0) && missing === 0) {
    return <span className={cn('text-muted-foreground', className)}>{labels.none}</span>;
  }

  // Reached with no summary only when `missing > 0` — a dossier that owes
  // documents nobody has uploaded. Zeroes are the truth in that case.
  const { total, approved, pending, rejected } = summary ?? {
    total: 0,
    approved: 0,
    pending: 0,
    rejected: 0,
  };

  // Rejected outranks pending: a rejected document needs a new upload, which
  // is a different and more urgent action than simply waiting.
  //
  // Measured against the card background, these are 4.65:1 and 5.67:1 — both
  // clear AA for normal text at this size. `text-success` is deliberately not
  // used: it measures 3.70:1 on white and would fail at 12px. The settled
  // state is the calm one anyway and reads fine in muted grey.
  // Rejected first, then missing, then pending, then settled. The order is the
  // order of who is holding the case: a rejection and a missing slot are both
  // the sender's move, and a pending document is already with the reviewer.
  const note =
    rejected > 0
      ? { text: `${rejected} ${labels.rejected}`, tone: 'text-destructive' }
      : missing > 0
        ? { text: `${missing} ${labels.missing ?? ''}`.trim(), tone: 'text-destructive' }
        : pending > 0
          ? { text: `${pending} ${labels.pending}`, tone: 'text-gold-deep' }
          : { text: labels.complete, tone: 'text-muted-foreground' };

  return (
    <span className={cn('flex flex-col gap-0.5', className)}>
      <span className="tabular text-sm">
        {approved}
        <span className="text-muted-foreground"> / {total}</span>
      </span>
      <span className={cn('text-xs', note.tone)}>{note.text}</span>
    </span>
  );
}
