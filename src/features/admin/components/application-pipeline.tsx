import { getTranslations } from 'next-intl/server';
import { ArrowRight } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';
import { cn } from '@/lib/utils';
import type { ApplicationStage } from '@/types';

/**
 * APPLICATION PIPELINE
 *
 * The stages an application actually moves through, in order, each linking to
 * that filtered list. No invented stages — this is the same progression the
 * transition rules enforce.
 *
 * Chosen as a list of proportional bars rather than a funnel graphic or a
 * donut: the useful questions are "how many are sitting here" and "is anything
 * piling up", and a bar answers both at a glance while staying legible at
 * 320px. A decorative chart would answer neither better.
 *
 * `rejected` and `withdrawn` are excluded. They are terminal outcomes rather
 * than positions in the pipeline, and including them would make the
 * percentages describe something other than work in flight.
 *
 * Percentages are share-of-pipeline, computed from counts the caller can see —
 * not a conversion rate, and not a claim about outcomes.
 */
const PIPELINE_STAGES: ApplicationStage[] = [
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
];

/** Stages where an application is waiting on us rather than on the student. */
const NEEDS_US: ReadonlySet<ApplicationStage> = new Set(['under_review', 'admitted']);

export async function ApplicationPipeline({
  byStage,
}: {
  byStage: Record<ApplicationStage, number>;
}) {
  const t = await getTranslations('crm');

  const total = PIPELINE_STAGES.reduce((sum, stage) => sum + (byStage[stage] ?? 0), 0);
  const peak = Math.max(1, ...PIPELINE_STAGES.map((stage) => byStage[stage] ?? 0));

  return (
    <Card variant="surface" padding="none" className="flex flex-col overflow-hidden">
      <header className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
        <h2 className="text-sm font-semibold">{t('dashboard.pipeline')}</h2>
        <p className="text-xs text-muted-foreground">
          {t('pipeline.inFlight', { count: total })}
        </p>
      </header>

      <ul className="flex flex-col gap-1 p-3">
        {PIPELINE_STAGES.map((stage) => {
          const count = byStage[stage] ?? 0;
          const share = total === 0 ? 0 : Math.round((count / total) * 100);
          // Bars are scaled against the busiest stage, not the total, so small
          // stages stay visible instead of collapsing to a hairline.
          const width = count === 0 ? 0 : Math.max(4, Math.round((count / peak) * 100));
          const highlight = NEEDS_US.has(stage) && count > 0;

          return (
            <li key={stage}>
              <Link
                href={`/admin/applications?stage=${stage}`}
                className={cn(
                  'group flex flex-col gap-2 rounded-xl px-2.5 py-2.5 transition-colors duration-200',
                  'hover:bg-secondary/70',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                )}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-1.5 text-sm">
                    <span className="truncate">{t(`stage.${stage}`)}</span>
                    <ArrowRight
                      aria-hidden
                      className="size-3 shrink-0 text-muted-foreground/0 transition-[color,transform] duration-200 group-hover:translate-x-0.5 group-hover:text-accent rtl:rotate-180 rtl:group-hover:-translate-x-0.5"
                    />
                  </span>
                  <span className="flex shrink-0 items-baseline gap-2">
                    <span
                      className={cn(
                        'tabular text-sm font-medium',
                        highlight && 'text-gold-deep',
                      )}
                    >
                      {count}
                    </span>
                    <span className="tabular w-9 text-end text-2xs text-muted-foreground">
                      {share}%
                    </span>
                  </span>
                </div>

                <div className="h-1 w-full overflow-hidden rounded-full bg-border" role="presentation">
                  <span
                    className={cn(
                      'block h-full rounded-full transition-[width] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]',
                      highlight ? 'bg-gold' : 'bg-accent/70',
                    )}
                    style={{ width: `${width}%` }}
                  />
                </div>
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
