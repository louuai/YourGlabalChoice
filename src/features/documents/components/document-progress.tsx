import { getTranslations } from 'next-intl/server';
import { cn } from '@/lib/utils';
import type { DocumentStatusSummary } from '@/lib/data/types';

/**
 * DOCUMENT REVIEW PROGRESS
 *
 * Approved documents over documents submitted. That is the entire definition,
 * and the label says so.
 *
 * WHAT THIS IS NOT
 *
 * It is not an admission likelihood, a completeness score against a required
 * checklist, or a prediction of anything. There is no canonical list of
 * required documents in the data model yet, so "3 / 5" means "three of the
 * five files this student has sent have been approved" — nothing more. Naming
 * it anything grander would be inventing a business metric.
 *
 * The bar therefore reaches 100% when every submitted document is approved,
 * which can happen while paperwork is still outstanding. The pending and
 * rejected counts beside it are what stop that reading as "finished".
 */
export async function DocumentProgress({
  summary,
  className,
}: {
  summary: DocumentStatusSummary;
  className?: string;
}) {
  const t = await getTranslations('crm');

  const { total, approved, pending, rejected } = summary;
  const percent = total === 0 ? 0 : Math.round((approved / total) * 100);

  return (
    <div className={cn('flex flex-col gap-2.5', className)}>
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {t('documents.reviewedLabel')}
        </span>
        <span className="tabular text-sm font-medium">
          {approved}
          <span className="text-muted-foreground"> / {total}</span>
        </span>
      </div>

      <div
        role="progressbar"
        aria-valuenow={approved}
        aria-valuemin={0}
        aria-valuemax={total}
        aria-label={t('documents.reviewedLabel')}
        className="h-1.5 w-full overflow-hidden rounded-full bg-border"
      >
        <span
          className="block h-full rounded-full bg-accent/70 transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ width: `${percent}%` }}
        />
      </div>

      {/* Counts are spelled out, never colour alone. */}
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {pending > 0 && (
          <span className="text-gold-deep">
            {t('documents.countPending', { count: pending })}
          </span>
        )}
        {rejected > 0 && (
          <span className="text-destructive">
            {t('documents.countRejected', { count: rejected })}
          </span>
        )}
        {pending === 0 && rejected === 0 && total > 0 && (
          <span>{t('documents.allReviewed')}</span>
        )}
      </p>
    </div>
  );
}
