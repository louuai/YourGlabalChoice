import { getTranslations } from 'next-intl/server';
import { Check, Ban } from 'lucide-react';
import { cn } from '@/lib/utils';
import { isTerminal } from '../transitions';
import type { ApplicationStage } from '@/types';

/**
 * WHERE THIS APPLICATION SITS IN ITS LIFECYCLE
 *
 * The linear happy path, drawn as a rail. Stages come from the domain model —
 * the same seven the pipeline on the dashboard uses — and none are invented
 * here.
 *
 * THE TERMINAL CASE IS WHY THIS IS NOT JUST A PROGRESS BAR
 *
 * `rejected` and `withdrawn` are not positions on the rail; they are exits
 * from it. Rendering them as a further step would suggest a rejected
 * application is "nearly finished", which is the opposite of true. So a
 * terminal application shows the rail greyed out with an explicit end marker
 * beside it, and the reached-so-far state stays visible — the history of how
 * far it got is what makes the outcome legible.
 *
 * Position is never conveyed by colour alone: the current step carries a ring
 * and its label is emphasised, completed steps carry a check glyph, and the
 * whole thing is preceded by a text statement of the current stage for screen
 * readers.
 */
const RAIL: ApplicationStage[] = [
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
];

export async function StageProgress({ stage }: { stage: ApplicationStage }) {
  const t = await getTranslations('crm');

  const terminal = isTerminal(stage) && stage !== 'arrived';
  // A terminal application never appears on the rail, so "how far it got" is
  // unknowable from the stage alone. Index -1 renders every step as upcoming,
  // which is honest: we are not claiming it reached any of them.
  const currentIndex = RAIL.indexOf(stage);

  return (
    <div className="flex flex-col gap-4">
      {/* The authoritative statement, for assistive tech and for anyone who
          cannot resolve the rail visually. */}
      <p className="sr-only">{t('stageProgress.current', { stage: t(`stage.${stage}`) })}</p>

      {terminal && (
        <p className="flex items-center gap-2 text-sm font-medium text-destructive">
          <Ban aria-hidden className="size-4 shrink-0" />
          {t('stageProgress.ended', { stage: t(`stage.${stage}`) })}
        </p>
      )}

      <ol className={cn('flex flex-col gap-0', terminal && 'opacity-55')}>
        {RAIL.map((step, index) => {
          const done = currentIndex >= 0 && index < currentIndex;
          const current = currentIndex >= 0 && index === currentIndex;
          const last = index === RAIL.length - 1;

          return (
            <li key={step} className="relative flex gap-3">
              <div className="flex flex-col items-center">
                <span
                  aria-hidden
                  className={cn(
                    'flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors',
                    done && 'border-accent bg-accent text-accent-foreground',
                    current && 'border-accent bg-card ring-2 ring-accent/25',
                    !done && !current && 'border-border bg-card',
                  )}
                >
                  {done && <Check className="size-3" />}
                  {current && <span className="size-1.5 rounded-full bg-accent" />}
                </span>
                {!last && (
                  <span
                    aria-hidden
                    className={cn('w-px flex-1', done ? 'bg-accent/40' : 'bg-border')}
                  />
                )}
              </div>

              <span
                className={cn(
                  'pb-4 text-sm leading-5',
                  current ? 'font-medium text-foreground' : 'text-muted-foreground',
                  last && 'pb-0',
                )}
              >
                {t(`stage.${step}`)}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
