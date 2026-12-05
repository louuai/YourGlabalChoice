'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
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
import { reviewDocument } from '../server/actions';
import type { DocumentStatus } from '@/types';

/**
 * Approve / reject controls.
 *
 * Approve is one click. Rejecting opens a dialog and requires a reason,
 * because the reason is what the student receives — "rejected" with no
 * explanation generates a support thread and a re-upload of the same file.
 * The same rule is enforced in the action, the repository, and a database
 * CHECK constraint.
 *
 * Already-reviewed documents show their outcome instead of the controls: an
 * approved passport should not be one stray click from being un-approved.
 */
export function ReviewActions({
  documentId,
  status,
  rejectionReason,
}: {
  documentId: string;
  status: DocumentStatus;
  rejectionReason: string | null;
}) {
  const t = useTranslations('crm');
  const { pending, error, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');

  function submit(decision: 'approved' | 'rejected') {
    const formData = new FormData();
    formData.set('documentId', documentId);
    formData.set('status', decision);
    if (decision === 'rejected') formData.set('rejectionReason', reason);

    void run(() => reviewDocument(formData), () => {
      setOpen(false);
      setReason('');
    });
  }

  if (status !== 'pending') {
    return (
      <div className="flex flex-col items-end gap-1 text-end">
        <span className="text-xs font-medium">
          {status === 'approved' ? t('documents.approvedLabel') : t('documents.rejectedLabel')}
        </span>
        {rejectionReason && (
          <span className="max-w-[22ch] text-2xs leading-snug text-muted-foreground">
            {rejectionReason}
          </span>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="flex items-center justify-end gap-2">
        <Button size="sm" variant="outline" loading={pending} onClick={() => submit('approved')}>
          <Check />
          {t('actions.approve')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
          <X />
          {t('actions.reject')}
        </Button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('documents.rejectTitle')}</DialogTitle>
            <DialogDescription>{t('documents.rejectDescription')}</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-2">
            <Label htmlFor="rejectionReason">{t('documents.rejectReasonLabel')}</Label>
            <Textarea
              id="rejectionReason"
              rows={4}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('documents.rejectReasonPlaceholder')}
            />
            {error && (
              <p role="alert" className="text-xs text-destructive">
                {t('documents.rejectReasonRequired')}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('actions.cancel')}
            </Button>
            <Button
              variant="destructive"
              loading={pending}
              disabled={reason.trim().length < 10}
              onClick={() => submit('rejected')}
            >
              {t('actions.confirmReject')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
