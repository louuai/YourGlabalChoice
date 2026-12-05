'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, X, ArrowRight, CheckCircle2 } from 'lucide-react';
import { useWorkflowAction } from '@/lib/hooks/use-workflow-action';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { reviewDocument } from '../server/actions';
import { cn } from '@/lib/utils';
import type { DocumentStatus } from '@/types';

const CHECKLIST = ['legible', 'complete', 'consistent', 'format'] as const;

const MIN_REASON = 10;

/**
 * THE REVIEW PANEL
 *
 * Approve and reject, with the two things that make a review defensible:
 * a moment to confirm, and a reason when refusing.
 *
 * THE CHECKLIST IS A PROMPT, NOT A GATE
 *
 * Ticking all four boxes does not enable approval and leaving them blank does
 * not prevent it. They exist to slow a tired reviewer down and remind them
 * what to look at — nothing more. Wiring them to the submit button would
 * invent a business rule nobody agreed to, and would train reviewers to tick
 * four boxes reflexively to unlock a button. The state is local and is never
 * sent to the server.
 *
 * REJECTION REQUIRES A REASON — IN FOUR PLACES
 *
 * Here (for a usable message), in the Zod schema, in the repository, and in
 * `documents_rejection_reason_ck` in PostgreSQL. The client check is the
 * courtesy; the database check is the rule. A rejection a student cannot act
 * on is a support ticket with no answer.
 */
export function ReviewPanel({
  documentId,
  status,
  rejectionReason,
  nextPendingHref,
  onReviewed,
}: {
  documentId: string;
  status: DocumentStatus;
  rejectionReason: string | null;
  /** Where "review next" goes, or null when this was the last pending one. */
  nextPendingHref: string | null;
  /**
   * Called after a successful decision when the panel is embedded in the case
   * workspace. When present the panel hands control back instead of offering a
   * link, so the reviewer stays on the same page and the parent selects the
   * next pending document itself.
   */
  onReviewed?: () => void;
}) {
  const t = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();

  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [confirming, setConfirming] = useState<'approved' | 'rejected' | null>(null);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState(false);

  const reasonTooShort = reason.trim().length < MIN_REASON;

  function submit() {
    if (!confirming) return;
    if (confirming === 'rejected' && reasonTooShort) return;

    setError(null);
    const formData = new FormData();
    formData.set('documentId', documentId);
    formData.set('status', confirming);
    if (confirming === 'rejected') formData.set('rejectionReason', reason.trim());

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => reviewDocument(formData), () => {
      setConfirming(null);
      if (onReviewed) {
        // The workspace owns what happens next; it will re-select and this
        // panel will be re-rendered for the new document.
        onReviewed();
        return;
      }
      setDone(true);
    });
  }

  /* ---- already settled ------------------------------------------------ */
  if (status !== 'pending' && !done) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">
          {t(`reviewPanel.already.${status}`)}
        </p>
        {status === 'rejected' && rejectionReason && (
          <p className="rounded-xl border border-border bg-secondary px-3 py-2 text-xs leading-relaxed">
            {rejectionReason}
          </p>
        )}
        {nextPendingHref && (
          <Button asChild size="sm" variant="outline">
            <a href={nextPendingHref}>
              {t('reviewPanel.reviewNext')}
              <ArrowRight aria-hidden className="rtl:rotate-180" />
            </a>
          </Button>
        )}
      </div>
    );
  }

  /* ---- just decided --------------------------------------------------- */
  if (done) {
    return (
      <div
        role="status"
        className="flex flex-col items-start gap-3 rounded-xl border border-border bg-secondary px-4 py-4"
      >
        <span className="flex items-center gap-2 text-sm font-medium">
          <CheckCircle2 aria-hidden className="size-4 text-accent" />
          {t('reviewPanel.recorded')}
        </span>
        {nextPendingHref ? (
          <Button asChild size="sm">
            <a href={nextPendingHref}>
              {t('reviewPanel.reviewNext')}
              <ArrowRight aria-hidden className="rtl:rotate-180" />
            </a>
          </Button>
        ) : (
          <p className="text-xs text-muted-foreground">{t('reviewPanel.queueClear')}</p>
        )}
      </div>
    );
  }

  /* ---- pending -------------------------------------------------------- */
  return (
    <div className="flex flex-col gap-5">
      <fieldset className="flex flex-col gap-2.5">
        <legend className="mb-1 text-2xs font-semibold uppercase tracking-[0.08em] text-muted-foreground">
          {t('reviewPanel.checklistTitle')}
        </legend>
        {CHECKLIST.map((item) => (
          <label key={item} className="flex cursor-pointer items-start gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={checks[item] ?? false}
              onChange={(e) => setChecks((c) => ({ ...c, [item]: e.target.checked }))}
              className="mt-0.5 size-4 shrink-0 rounded border-border text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
            <span>{t(`reviewPanel.checklist.${item}`)}</span>
          </label>
        ))}
        <p className="mt-1 text-2xs leading-relaxed text-muted-foreground">
          {t('reviewPanel.checklistNote')}
        </p>
      </fieldset>

      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {t('errors.generic')}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button size="sm" onClick={() => setConfirming('approved')}>
          <Check />
          {t('reviewPanel.approve')}
        </Button>
        {/* Destructive action, visually separated from the primary one. */}
        <Button
          size="sm"
          variant="outline"
          className="text-destructive hover:border-destructive/40"
          onClick={() => {
            setReason('');
            setConfirming('rejected');
          }}
        >
          <X />
          {t('reviewPanel.reject')}
        </Button>
      </div>

      <Dialog
        open={confirming !== null}
        onOpenChange={(open) => {
          if (!open) setConfirming(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {confirming === 'rejected'
                ? t('reviewPanel.rejectTitle')
                : t('reviewPanel.approveTitle')}
            </DialogTitle>
            <DialogDescription>
              {confirming === 'rejected'
                ? t('reviewPanel.rejectDescription')
                : t('reviewPanel.approveDescription')}
            </DialogDescription>
          </DialogHeader>

          {confirming === 'rejected' && (
            <div className="flex flex-col gap-2">
              <label htmlFor="rejection-reason" className="text-xs font-medium">
                {t('reviewPanel.reasonLabel')}
              </label>
              <Textarea
                id="rejection-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                rows={4}
                maxLength={500}
                placeholder={t('reviewPanel.reasonPlaceholder')}
                aria-describedby="rejection-reason-help"
                autoFocus
              />
              <p
                id="rejection-reason-help"
                className={cn(
                  'text-2xs',
                  reasonTooShort ? 'text-muted-foreground' : 'text-muted-foreground',
                )}
              >
                {t('reviewPanel.reasonHelp', { min: MIN_REASON })}
                {' · '}
                <span className="tabular">{reason.trim().length}/500</span>
              </p>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirming(null)} disabled={pending}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant={confirming === 'rejected' ? 'destructive' : 'primary'}
              loading={pending}
              // Disabled is a courtesy for the obvious case. The Server Action
              // re-validates regardless, so a crafted request is refused too.
              disabled={confirming === 'rejected' && reasonTooShort}
              onClick={submit}
            >
              {confirming === 'rejected'
                ? t('reviewPanel.confirmReject')
                : t('reviewPanel.confirmApprove')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
