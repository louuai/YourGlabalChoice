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
import { CONTRACT_MAX_BYTES, CONTRACT_MIME_TYPES } from '../schemas';
import {
  confirmContract,
  generateContract,
  markContractSentToStudent,
  recordContractStudentSignature,
  signContractByYcg,
} from '../server/actions';

/**
 * ONE CONTROL, FOR THE STEP THAT IS ACTUALLY NEXT
 * ===============================================
 *
 * The panel decides which step applies from the case stage; this renders it.
 * There is no state in which two of these appear, because there is no state in
 * which two of them would work — and a row of buttons where four are disabled
 * makes an admin read five labels to find the one that does something.
 *
 * Deliberately the same component as `LetterWorkflowActions`, step for step
 * and dialog for dialog: an admin who has driven one document through YCG's
 * signature and the student's has already learned this one.
 *
 * EVERY STEP CONFIRMS
 *
 * Each changes what the student is told and what the case does next:
 * generating fixes the contract's date and its Agreement №, YCG's signature
 * releases it, marking it sent asserts it left the building, and confirming it
 * opens travel. None should follow a single stray click, so each states its
 * consequence in a sentence and waits.
 *
 * THE UPLOAD IS NOT OPTIONAL
 *
 * Recording a student signature requires the returned document, because
 * `applications_contract_order_ck` requires it and because a signature nobody
 * can produce the paper for is not a signature. The dialog cannot be confirmed
 * until a file is chosen, and the Server Action refuses anyway.
 */

export type ContractStepName =
  | 'generate'
  | 'sign_ycg'
  | 'mark_sent'
  | 'record_student_signature'
  | 'confirm';

const ICON: Record<ContractStepName, LucideIcon> = {
  generate: FileSignature,
  sign_ycg: Stamp,
  mark_sent: Send,
  record_student_signature: Upload,
  confirm: BadgeCheck,
};

export function ContractWorkflowActions({
  applicationId,
  step,
}: {
  applicationId: string;
  step: ContractStepName;
}) {
  const t = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const Icon = ICON[step];
  const needsFile = step === 'record_student_signature';

  function close() {
    setOpen(false);
    setError(null);
    setFileName(null);
  }

  /**
   * The step is resolved to a single call BEFORE anything is dispatched, so the
   * "what to run" decision and the "is it running" state stay separate. The
   * upload step with no chosen file returns null and dispatches nothing.
   */
  function resolve(): (() => Promise<ActionResult<unknown>>) | null {
    const formData = new FormData();
    formData.set('applicationId', applicationId);

    if (step === 'generate') return () => generateContract(formData);
    if (step === 'sign_ycg') return () => signContractByYcg(formData);
    if (step === 'mark_sent') return () => markContractSentToStudent(formData);
    if (step === 'confirm') return () => confirmContract(formData);

    const file = fileInput.current?.files?.[0];
    if (!file) {
      setError('crm.errors.signedContractMissing');
      return null;
    }
    formData.set('signedContract', file);
    return () => recordContractStudentSignature(formData);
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
        {t(`contract.action.${step}`)}
      </Button>

      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t(`contract.confirm.${step}.title`)}</DialogTitle>
            <DialogDescription>{t(`contract.confirm.${step}.description`)}</DialogDescription>
          </DialogHeader>

          {needsFile && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="signedContract">{t('contract.uploadLabel')}</Label>
              <input
                ref={fileInput}
                id="signedContract"
                type="file"
                accept={CONTRACT_MIME_TYPES.join(',')}
                onChange={(event) => setFileName(event.target.files?.[0]?.name ?? null)}
                className={[
                  'block w-full rounded-xl border border-border bg-card text-sm',
                  // Logical properties only: `file:me-3` and `file:rounded-s-xl`
                  // flip with the document direction, so the control is correct
                  // in Arabic without a second rule.
                  'file:me-3 file:rounded-s-xl file:border-0 file:bg-secondary',
                  'file:px-4 file:py-2.5 file:text-sm file:font-medium',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                ].join(' ')}
              />
              <p className="text-2xs leading-relaxed text-muted-foreground">
                {t('contract.uploadHelp', {
                  max: Math.round(CONTRACT_MAX_BYTES / (1024 * 1024)),
                })}
              </p>
              {/* Storage may not be connected, and the dialog says so before
                  the admin picks a file rather than after. */}
              <p className="text-2xs leading-relaxed text-muted-foreground">
                {t('contract.uploadStorageNotice')}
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
              {t(`contract.confirm.${step}.cta`)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
