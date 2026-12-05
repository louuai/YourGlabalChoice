'use client';

import { useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { BadgeCheck, FileSignature, Send, Stamp, Upload } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import type { ActionResult } from '@/types';
import {
  SIGNED_LETTER_MAX_BYTES,
  SIGNED_LETTER_MIME_TYPES,
} from '../schemas';
import {
  confirmAdmission,
  generateAdmissionLetter,
  markLetterSentToStudent,
  recordStudentSignature,
  signLetterByYcg,
} from '../server/actions';

/**
 * ONE CONTROL, FOR THE STEP THAT IS ACTUALLY NEXT
 * ===============================================
 *
 * The panel decides which step applies from the case stage; this renders it.
 * There is no state in which two of these appear, because there is no state in
 * which two of them would work — and a row of buttons where three are disabled
 * makes an admin read four labels to find the one that does something.
 *
 * EVERY STEP CONFIRMS
 *
 * Each of these changes what the student is told and what the case does next:
 * generating a letter mints a verification reference, YCG's signature applies
 * the seal, marking a letter sent asserts it left the building, and confirming
 * an admission opens travel. None of them should follow a single stray click,
 * so each states its consequence in a sentence and waits.
 *
 * THE UPLOAD IS NOT OPTIONAL
 *
 * Recording a student signature requires the returned document, because the
 * database constraint requires it and because a signature nobody can produce
 * the paper for is not a signature. The dialog cannot be confirmed until a
 * file is chosen, and the Server Action refuses anyway.
 */

export type WorkflowStep =
  | 'generate'
  | 'signYcg'
  | 'markSent'
  | 'recordSignature'
  | 'confirm';

const ICON: Record<WorkflowStep, LucideIcon> = {
  generate: FileSignature,
  signYcg: Stamp,
  markSent: Send,
  recordSignature: Upload,
  confirm: BadgeCheck,
};

export function LetterWorkflowActions({
  step,
  applicationId,
  letterId,
}: {
  step: WorkflowStep;
  applicationId: string | null;
  letterId: string | null;
}) {
  const t = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const Icon = ICON[step];
  const needsFile = step === 'recordSignature';

  function close() {
    setOpen(false);
    setError(null);
    setFileName(null);
  }

  /**
   * The step is resolved to a single call BEFORE anything is dispatched, so the
   * "what to run" decision and the "is it running" state stay separate. A step
   * whose prerequisite is missing — no application, no letter, no chosen file —
   * returns null and nothing is dispatched at all.
   */
  function resolve(): (() => Promise<ActionResult<unknown>>) | null {
    const formData = new FormData();

    if (step === 'generate') {
      if (!applicationId) return null;
      formData.set('applicationId', applicationId);
      return () => generateAdmissionLetter(formData);
    }

    if (!letterId) return null;
    formData.set('letterId', letterId);

    if (step === 'signYcg') return () => signLetterByYcg(formData);
    if (step === 'markSent') return () => markLetterSentToStudent(formData);
    if (step === 'confirm') return () => confirmAdmission(formData);

    const file = fileInput.current?.files?.[0];
    if (!file) {
      setError('crm.errors.signedLetterMissing');
      return null;
    }
    formData.set('signedLetter', file);
    return () => recordStudentSignature(formData);
  }

  function submit() {
    setError(null);
    const action = resolve();
    if (!action) return;

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(action, close);
  }

  return (
    <>
      <Button
        size="sm"
        variant={step === 'confirm' ? 'primary' : 'outline'}
        onClick={() => setOpen(true)}
      >
        <Icon aria-hidden />
        {t(`letterWorkflow.action.${step}`)}
      </Button>

      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(`letterWorkflow.confirm.${step}.title`)}</DialogTitle>
            <DialogDescription>
              {t(`letterWorkflow.confirm.${step}.description`)}
            </DialogDescription>
          </DialogHeader>

          {needsFile && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="signedLetter">{t('letterWorkflow.uploadLabel')}</Label>
              <input
                ref={fileInput}
                id="signedLetter"
                type="file"
                accept={SIGNED_LETTER_MIME_TYPES.join(',')}
                onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
                className={[
                  'block w-full rounded-xl border border-border bg-card text-sm',
                  'file:me-3 file:rounded-s-xl file:border-0 file:bg-secondary',
                  'file:px-4 file:py-2.5 file:text-sm file:font-medium',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ].join(' ')}
              />
              <p className="text-2xs leading-relaxed text-muted-foreground">
                {t('letterWorkflow.uploadHelp', {
                  max: Math.round(SIGNED_LETTER_MAX_BYTES / (1024 * 1024)),
                })}
              </p>
              {/* Storage is not connected in this environment, and the panel
                  says so before the admin picks a file rather than after. */}
              <p className="text-2xs leading-relaxed text-muted-foreground">
                {t('letterWorkflow.uploadStorageNotice')}
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {t(error.replace(/^crm\./, ''))}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={pending}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={pending}
              disabled={needsFile && !fileName}
              onClick={submit}
            >
              {t(`letterWorkflow.confirm.${step}.cta`)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
