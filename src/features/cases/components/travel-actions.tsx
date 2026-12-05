'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Luggage, PlaneLanding, PlaneTakeoff } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { advanceTravel } from '../server/travel-actions';

/**
 * The one travel move that is legal from the current stage.
 *
 * Each records something that has ALREADY happened in the world — preparation
 * opened, the student flew, the student landed — so each confirms first. A
 * mis-clicked departure puts a case into a stage nothing walks back, and the
 * case page is a queue screen where mis-clicks happen.
 */
export type TravelStepName = 'start_preparation' | 'depart' | 'arrive';

const ICON: Record<TravelStepName, LucideIcon> = {
  start_preparation: Luggage,
  depart: PlaneTakeoff,
  arrive: PlaneLanding,
};

export function TravelActions({
  applicationId,
  step,
}: {
  applicationId: string;
  step: TravelStepName;
}) {
  const t = useTranslations('crm');
  const { pending, error, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);

  const Icon = ICON[step];

  function submit() {
    const formData = new FormData();
    formData.set('applicationId', applicationId);
    formData.set('step', step);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => advanceTravel(formData), () => setOpen(false));
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Icon aria-hidden />
        {t(`travel.action.${step}`)}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(`travel.confirm.${step}.title`)}</DialogTitle>
            <DialogDescription>{t(`travel.confirm.${step}.description`)}</DialogDescription>
          </DialogHeader>

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {t(error.replace(/^crm\./, ''))}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {t('actions.cancel')}
            </Button>
            <Button variant="primary" loading={pending} onClick={submit}>
              {t(`travel.confirm.${step}.cta`)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
