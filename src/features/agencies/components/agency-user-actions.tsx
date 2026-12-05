'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { UserMinus } from 'lucide-react';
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
import { detachAgencyUser } from '../server/user-actions';

/**
 * REMOVING SOMEBODY'S ACCESS
 *
 * Confirms first, and the dialog says precisely what happens — because "remove"
 * reads as "delete this person" and it is not that. The account survives, the
 * password survives, the agency's students and applications are untouched; what
 * goes is the link between the two.
 *
 * The dialog also says what does NOT happen, which is the part an admin needs
 * to hear before clicking: nothing is deleted and the person can be attached
 * again without registering a second time.
 *
 * The control is hidden for a partner and refused for a partner — the action
 * calls `requireRole('admin')`, the repository re-checks, and `assign_role()`
 * re-derives the caller's role inside the database. Hiding it is politeness.
 */
export function AgencyUserActions({
  userId,
  personName,
  agencyId,
}: {
  userId: string;
  personName: string;
  /** Present so a future "move to another agency" control has its context. */
  agencyId: string;
}) {
  void agencyId;

  const t = useTranslations('admin.agencies.users');
  const tCrm = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);

  function submit() {
    const data = new FormData();
    data.set('userId', userId);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => detachAgencyUser(data), () => setOpen(false));
  }

  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        onClick={() => {
          setError(null);
          setOpen(true);
        }}
      >
        <UserMinus aria-hidden />
        {t('remove')}
      </Button>

      <Dialog open={open} onOpenChange={(next) => (next ? undefined : setOpen(false))}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('removeTitle')}</DialogTitle>
            <DialogDescription>
              {t('removeDescription', { person: personName })}
            </DialogDescription>
          </DialogHeader>

          <p className="rounded-xl border border-border bg-secondary p-3 text-xs leading-relaxed">
            {t('removeKeepsNotice')}
          </p>

          {error && (
            <p role="alert" className="text-xs text-destructive">
              {t(error.replace(/^admin\.agencies\.users\./, ''))}
            </p>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {tCrm('actions.cancel')}
            </Button>
            <Button variant="destructive" loading={pending} onClick={submit}>
              {t('removeCta')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
