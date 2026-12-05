'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Stamp, Ban } from 'lucide-react';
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
import { issueLetter, revokeLetter } from '../server/actions';
import type { LetterStatus } from '@/types';

/**
 * Issue / revoke.
 *
 * Revoking asks for confirmation because it invalidates a document that may
 * already be in an embassy's hands — the QR stops resolving the moment it is
 * clicked, and there is no undo.
 *
 * A revoked letter shows no controls at all: the state is terminal, matching
 * `letters_status_timestamps_ck` in the database.
 */
export function LetterActions({ letterId, status }: { letterId: string; status: LetterStatus }) {
  const t = useTranslations('crm');
  const { pending, error, run } = useWorkflowAction();
  const [confirmOpen, setConfirmOpen] = useState(false);

  function submit(action: typeof issueLetter) {
    const formData = new FormData();
    formData.set('letterId', letterId);
    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => action(formData), () => setConfirmOpen(false));
  }

  if (status === 'revoked') {
    return <p className="text-sm text-muted-foreground">{t('letters.revokedNotice')}</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">
          {t('errors.generic')}
        </p>
      )}

      {status === 'draft' ? (
        <Button size="sm" loading={pending} onClick={() => submit(issueLetter)}>
          <Stamp />
          {t('letters.issue')}
        </Button>
      ) : (
        <Button size="sm" variant="outline" onClick={() => setConfirmOpen(true)}>
          <Ban />
          {t('letters.revoke')}
        </Button>
      )}

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('letters.revokeTitle')}</DialogTitle>
            <DialogDescription>{t('letters.revokeDescription')}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              {t('actions.cancel')}
            </Button>
            <Button variant="destructive" loading={pending} onClick={() => submit(revokeLetter)}>
              {t('letters.confirmRevoke')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
