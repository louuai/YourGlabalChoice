import { getTranslations } from 'next-intl/server';
import { Check, Ban } from 'lucide-react';
import { CASE_MILESTONES, CASE_PATH, milestoneFor, type CaseStage } from '../lifecycle';
import { cn } from '@/lib/utils';

/**
 * THE CASE LIFECYCLE RAIL
 *
 * Six milestones, not fourteen stages. The lifecycle has fourteen positions
 * and rendering all of them would be precise and unreadable; an admin thinks
 * in "documents / admission / letter", so the rail groups to that and the
 * exact stage is named underneath.
 *
 * Each milestone is an anchor into the section of THIS page that owns it —
 * clicking "Documents" scrolls to the dossier rather than navigating away.
 * That is the F5 principle: the work happens on the case.
 *
 * A terminal case (rejected or withdrawn) greys the rail and shows an explicit
 * end marker. The milestones it reached stay visible, because how far a case
 * got is what makes the outcome legible.
 */
const SECTION_ANCHOR: Record<string, string> = {
  application: '#application',
  documents: '#documents',
  admission: '#admission',
  letter: '#letter',
  signed: '#letter',
  travel: '#travel',
};

export async function CaseProgress({ stage }: { stage: CaseStage }) {
  const t = await getTranslations('crm');

  const terminal = stage === 'rejected' || stage === 'withdrawn';
  const current = milestoneFor(stage);
  const currentIndex = CASE_MILESTONES.indexOf(current);
  // A stage off the happy path has no position on it; -1 makes every milestone
  // render as upcoming rather than claiming progress that did not happen.
  const onPath = CASE_PATH.includes(stage);

  return (
    <div className="flex flex-col gap-3">
      {/* The authoritative statement, for assistive tech. */}
      <p className="sr-only">{t('caseProgress.current', { stage: t(`caseStage.${stage}`) })}</p>

      {terminal && (
        <p className="flex items-center gap-2 text-sm font-medium text-destructive">
          <Ban aria-hidden className="size-4 shrink-0" />
          {t('caseProgress.ended', { stage: t(`caseStage.${stage}`) })}
        </p>
      )}

      <ol
        className={cn(
          'flex gap-1 overflow-x-auto pb-1 sm:gap-2',
          terminal && 'opacity-55',
        )}
      >
        {CASE_MILESTONES.map((milestone, index) => {
          const done = onPath && index < currentIndex;
          const active = onPath && index === currentIndex;

          return (
            <li key={milestone} className="min-w-0 flex-1">
              <a
                href={SECTION_ANCHOR[milestone] ?? '#'}
                aria-current={active ? 'step' : undefined}
                className={cn(
                  'group flex min-w-[6.5rem] flex-col gap-1.5 rounded-xl px-2.5 py-2 transition-colors',
                  'hover:bg-secondary/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                )}
              >
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-4 shrink-0 items-center justify-center rounded-full border text-[0.5rem]',
                      done && 'border-accent bg-accent text-accent-foreground',
                      active && 'border-accent bg-card ring-2 ring-accent/25',
                      !done && !active && 'border-border bg-card',
                    )}
                  >
                    {done && <Check className="size-2.5" />}
                    {active && <span className="size-1.5 rounded-full bg-accent" />}
                  </span>
                  <span
                    className={cn(
                      'truncate text-xs',
                      active ? 'font-semibold text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {t(`caseMilestone.${milestone}`)}
                  </span>
                </span>

                <span
                  aria-hidden
                  className={cn(
                    'h-0.5 w-full rounded-full',
                    done ? 'bg-accent/50' : active ? 'bg-accent' : 'bg-border',
                  )}
                />
              </a>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
