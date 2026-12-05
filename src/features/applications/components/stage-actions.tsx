'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight } from 'lucide-react';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { allowedTransitions, isTerminal, transitionTone } from '../transitions';
import { advanceApplicationStage } from '../server/actions';
import type { ApplicationStage } from '@/types';

/**
 * STAGE TRANSITION CONTROLS
 *
 * Only legal next stages are rendered — but that is convenience, not
 * enforcement. The server action re-checks the role and the repository
 * re-validates against the transition map, so a crafted request gets the same
 * answer as a hidden button. Three layers, and this one is the weakest.
 *
 * WHY EVERY MOVE IS CONFIRMED
 *
 * A stage change writes a timeline entry and moves the student's whole case.
 * `rejected` and `withdrawn` are terminal — the transition map gives them no
 * outgoing edges, so there is no "undo" to offer afterwards; recovering means
 * creating a fresh application. Even a forward move is worth a beat, because
 * the buttons sit close together and the cost of a misclick is a student
 * receiving the wrong signal.
 *
 * The dialog names both ends of the move — "from X to Y" — rather than asking
 * "are you sure?", which is a question nobody reads. Terminal destinations get
 * an extra sentence saying the move cannot be undone, and the confirm button
 * takes destructive styling.
 */
export function StageActions({
  applicationId,
  stage,
}: {
  applicationId: string;
  stage: ApplicationStage;
}) {
  const t = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [target, setTarget] = useState<ApplicationStage | null>(null);

  const next = allowedTransitions(stage);

  if (isTerminal(stage)) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('applications.terminalStage', { stage: t(`stage.${stage}`) })}
      </p>
    );
  }

  function confirm() {
    if (!target) return;
    setError(null);

    const formData = new FormData();
    formData.set('applicationId', applicationId);
    formData.set('stage', target);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => advanceApplicationStage(formData), () => setTarget(null));
  }

  // A destination with no outgoing edges ends the application.
  const targetIsTerminal = target ? isTerminal(target) : false;

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {t('errors.generic')}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {next.map((to) => {
          const tone = transitionTone(to);
          return (
            <Button
              key={to}
              size="sm"
              variant={
                tone === 'primary' ? 'primary' : tone === 'destructive' ? 'destructive' : 'outline'
              }
              onClick={() => {
                setError(null);
                setTarget(to);
              }}
            >
              {t(`transitions.${to}`)}
            </Button>
          );
        })}
      </div>

      <Dialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('transitionDialog.title')}</DialogTitle>
            <DialogDescription>
              {targetIsTerminal
                ? t('transitionDialog.terminalWarning')
                : t('transitionDialog.description')}
            </DialogDescription>
          </DialogHeader>

          {/* The move itself, shown rather than described. */}
          {target && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-secondary px-4 py-3 text-sm">
              <span className="text-muted-foreground">{t(`stage.${stage}`)}</span>
              <ArrowRight aria-hidden className="size-4 shrink-0 text-accent rtl:rotate-180" />
              <span className="font-medium">{t(`stage.${target}`)}</span>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setTarget(null)} disabled={pending}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant={targetIsTerminal ? 'destructive' : 'primary'}
              loading={pending}
              onClick={confirm}
            >
              {t('transitionDialog.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
