'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { CheckCircle2, HelpCircle, XCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { decideAdmission, startAdmissionReview } from '../server/actions';
import {
  DECISION_REASON_MIN_LENGTH,
  DECISION_REASON_MAX_LENGTH,
  type AdmissionDecisionType,
} from '../schemas';

/**
 * THE THREE DECISIONS
 * ===================
 *
 * Admit, reject, request information. Nothing else, and nothing hidden behind
 * a menu — an admin working a queue should see the whole set of outcomes at
 * once, because "what are my options" is part of the decision.
 *
 * EVERY DECISION PASSES THROUGH A DIALOG, INCLUDING ADMIT
 *
 * All three change the case irreversibly in practice: an admission starts
 * letter preparation, a rejection is terminal, and a request for information
 * puts the case back on the student. One stray click on a queue screen should
 * not do any of those, so all three confirm — and the confirmation states the
 * consequence in a sentence rather than asking "are you sure?", which is a
 * question nobody reads.
 *
 * CONSEQUENCE IS NEVER CARRIED BY COLOUR ALONE
 *
 * Each control pairs an icon with a label, each dialog names the outcome in
 * its title, and each describes what happens next in prose. Strip the colour
 * and the panel still says exactly what each button does — which is the
 * requirement for a greyscale print, a colour-blind reader, and a screen
 * reader alike.
 *
 * THE DISABLED ADMIT BUTTON IS A COURTESY, NOT A CONTROL
 *
 * `canAdmit` grays the button out when the dossier is incomplete and says why.
 * The rule itself is enforced by the repository, against the stored records,
 * at the moment of the write. See `decideAdmission` in the data layer.
 */
/**
 * Takes a validated dossier into the admission queue.
 *
 * One button, no dialog: it is reversible in effect — the override is a note
 * that an admin is mid-decision, and it evaporates the moment the records move
 * past it. Confirming a step that changes nothing irrevocable is friction.
 */
export function StartAdmissionReview({ applicationId }: { applicationId: string }) {
  const t = useTranslations('crm');
  /**
   * THE REPORTED BUG LIVED HERE.
   *
   * This used to run the action inside `startTransition` and call
   * `router.refresh()` in the same callback — which ties the button's spinner
   * to the whole page being re-fetched rather than to the mutation. Against a
   * hosted database that refetch is slow enough to look like a hang: the case
   * really had moved to admission review, the partner dashboard already said
   * so, and this button was still spinning. See `useWorkflowAction`.
   */
  const { pending, error, run } = useWorkflowAction();

  return (
    <div className="flex flex-col gap-2">
      <Button
        size="sm"
        loading={pending}
        onClick={() => {
          const formData = new FormData();
          formData.set('applicationId', applicationId);
          void run(() => startAdmissionReview(formData));
        }}
      >
        <CheckCircle2 aria-hidden />
        {t('admission.startReview')}
      </Button>
      {error && (
        <p role="alert" className="text-xs text-destructive">
          {t(error.replace(/^crm\./, ''))}
        </p>
      )}
    </div>
  );
}

export function AdmissionDecisionActions({
  applicationId,
  canAdmit,
  studentName,
}: {
  applicationId: string;
  /** False when a mandatory document is still missing or unapproved. */
  canAdmit: boolean;
  studentName: string;
}) {
  const t = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [open, setOpen] = useState<AdmissionDecisionType | null>(null);
  const [reason, setReason] = useState('');

  const needsReason = open === 'reject' || open === 'request_information';
  const reasonTooShort = reason.trim().length < DECISION_REASON_MIN_LENGTH;

  function close() {
    setOpen(null);
    setReason('');
    setError(null);
  }

  function submit(decision: AdmissionDecisionType) {
    const formData = new FormData();
    formData.set('applicationId', applicationId);
    formData.set('decision', decision);
    if (decision !== 'admit') formData.set('reason', reason);

    // The dialog closes only on success — `run` returns whether it succeeded,
    // so a refused decision keeps the reason the operator typed on screen.
    void run(() => decideAdmission(formData), close);
  }

  return (
    <>
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button
          size="sm"
          variant="primary"
          disabled={!canAdmit}
          onClick={() => setOpen('admit')}
          className="sm:flex-1"
        >
          <CheckCircle2 aria-hidden />
          {t('admission.admit')}
        </Button>

        <Button
          size="sm"
          variant="outline"
          onClick={() => setOpen('request_information')}
          className="sm:flex-1"
        >
          <HelpCircle aria-hidden />
          {t('admission.requestInformation')}
        </Button>

        <Button
          size="sm"
          variant="ghost"
          onClick={() => setOpen('reject')}
          className="text-destructive hover:bg-destructive/10 sm:flex-1"
        >
          <XCircle aria-hidden />
          {t('admission.reject')}
        </Button>
      </div>

      {/* States the blocking reason in words. A disabled control that does not
          explain itself is indistinguishable from a broken one. */}
      {!canAdmit && (
        <p className="mt-2 text-2xs leading-relaxed text-muted-foreground">
          {t('admission.admitBlocked')}
        </p>
      )}

      <Dialog open={open !== null} onOpenChange={(next) => (next ? undefined : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {open === 'admit' && t('admission.admitTitle')}
              {open === 'reject' && t('admission.rejectTitle')}
              {open === 'request_information' && t('admission.requestTitle')}
            </DialogTitle>
            <DialogDescription>
              {open === 'admit' && t('admission.admitDescription')}
              {open === 'reject' && t('admission.rejectDescription')}
              {open === 'request_information' && t('admission.requestDescription')}
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-xl border border-border bg-secondary px-4 py-3">
            <p className="text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
              {t('columns.student')}
            </p>
            <p className="mt-1 text-sm font-medium">{studentName}</p>
          </div>

          {needsReason && (
            <div className="flex flex-col gap-2">
              <Label htmlFor="admissionReason">
                {open === 'reject'
                  ? t('admission.rejectReasonLabel')
                  : t('admission.requestNoteLabel')}
              </Label>
              <Textarea
                id="admissionReason"
                rows={4}
                maxLength={DECISION_REASON_MAX_LENGTH}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder={
                  open === 'reject'
                    ? t('admission.rejectReasonPlaceholder')
                    : t('admission.requestNotePlaceholder')
                }
              />
              <p className="text-2xs text-muted-foreground">
                {t('admission.reasonHelp', { min: DECISION_REASON_MIN_LENGTH })}
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {/* The action returns a fully-qualified `crm.errors.*` key and
                  this component is already inside the `crm` namespace, so the
                  prefix is stripped rather than re-namespaced. */}
              {t(error.replace(/^crm\./, ''))}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={pending}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant={open === 'reject' ? 'destructive' : 'primary'}
              loading={pending}
              disabled={needsReason && reasonTooShort}
              onClick={() => open && submit(open)}
            >
              {open === 'admit' && t('admission.confirmAdmit')}
              {open === 'reject' && t('admission.confirmReject')}
              {open === 'request_information' && t('admission.confirmRequest')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
