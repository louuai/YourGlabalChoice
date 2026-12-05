import { getTranslations } from 'next-intl/server';
import { CheckCircle2, Circle, PlaneLanding } from 'lucide-react';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CaseStage } from '../lifecycle';
import type { Locale } from '@/i18n/routing';
import { TravelActions, type TravelStepName } from './travel-actions';

/**
 * TRAVEL
 * ======
 *
 * The last three moves of the case, on the columns that already exist:
 * `travel_started_at` opens preparation, `departed_at` is the flight, and
 * arrival is the academic stage reaching `arrived`.
 *
 * WHY IT IS A SECTION AND NOT A PAGE
 *
 * Three timestamps and three buttons. A route of its own would mean leaving
 * the case to record that a student boarded a plane, which is the navigation
 * the workspace exists to remove.
 *
 * BEFORE THE ADMISSION IS CONFIRMED there is nothing here to do, and the
 * section says that rather than offering a control that would be refused —
 * travel is what a confirmed admission unlocks, and pretending otherwise
 * invites an admin to click and be told no.
 */

export type CaseTravelView = {
  applicationId: string | null;
  travelStartedAt: string | null;
  departedAt: string | null;
  arrivedAt: string | null;
};

const TRAVEL_STEPS = ['preparation', 'departed', 'arrived'] as const;

export async function CaseTravelPanel({
  view,
  caseStage,
  locale,
}: {
  view: CaseTravelView;
  caseStage: CaseStage;
  locale: Locale;
}) {
  const t = await getTranslations('crm');

  const completed: Record<(typeof TRAVEL_STEPS)[number], string | null> = {
    preparation: view.travelStartedAt,
    departed: view.departedAt,
    arrived: view.arrivedAt,
  };

  /**
   * The single move that is legal from here.
   *
   * Mirrors `CASE_TRANSITIONS`, which the repository re-checks against the
   * stage it derives from stored records. If the two ever disagree the
   * repository wins and the control is refused — this only decides what to
   * offer, never what is allowed.
   */
  const nextStep: TravelStepName | null =
    caseStage === 'admission_confirmed'
      ? 'start_preparation'
      : caseStage === 'travel_preparation'
        ? 'depart'
        : caseStage === 'travel'
          ? 'arrive'
          : null;

  const notYet = !view.travelStartedAt && !nextStep && caseStage !== 'completed';

  return (
    <div className="flex flex-col gap-4">
      {notYet ? (
        <p className="max-w-prose text-xs leading-relaxed text-muted-foreground">
          {t('travel.notYet')}
        </p>
      ) : (
        <ol className="flex flex-col gap-2.5">
          {TRAVEL_STEPS.map((step) => {
            const at = completed[step];
            const done = Boolean(at);
            return (
              <li key={step} className="flex items-start gap-2.5">
                {done ? (
                  <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
                ) : (
                  <Circle aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" />
                )}
                <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3">
                  <span className={cn('text-sm', !done && 'text-muted-foreground')}>
                    {t(`travel.step.${step}`)}
                  </span>
                  <span className="text-2xs text-muted-foreground">
                    {at ? formatDate(at, locale) : t('travel.pending')}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {caseStage === 'completed' && (
        <p className="flex items-start gap-1.5 text-xs leading-relaxed">
          <PlaneLanding aria-hidden className="mt-0.5 size-3.5 shrink-0 text-success" />
          {t('travel.complete')}
        </p>
      )}

      {nextStep && view.applicationId && (
        <div className="border-t border-border pt-4">
          <TravelActions applicationId={view.applicationId} step={nextStep} />
        </div>
      )}
    </div>
  );
}
