'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Ban, CheckCircle2, Undo2 } from 'lucide-react';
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
import { setAgencyStatus } from '../server/actions';
import type { AgencyStatus } from '@/types';

/**
 * GRANTING AND REVOKING A COMPANY'S ACCESS
 *
 * This is the most consequential control in the admin area, and it is worth
 * being precise about why. `is_active_partner()` — the SECURITY DEFINER helper
 * that every partner-facing RLS policy calls — joins to `agencies.status` and
 * requires `'active'`. So:
 *
 *   pending  → active     every user at that agency can work, immediately
 *   active   → suspended  every user is cut off on their next request
 *
 * There is no session to expire and no cache to clear: the database re-asks the
 * question on every statement. That is exactly why it confirms first, and why
 * the dialog names the agency rather than saying "this agency".
 *
 * TARGET STATUS, NOT A TOGGLE. Each button states where it is going. A toggle
 * derives its meaning from what the server currently holds, so two admins
 * clicking at once — or one clicking on a page that went stale — can land on
 * the opposite of what they read on screen.
 *
 * NO DESTRUCTIVE OPTION HERE, because there is no delete: an agency owns
 * students and `profiles.agency_id` is `on delete restrict`. Suspension keeps
 * every record and is reversible, which is what "stop working with them"
 * actually means operationally.
 */
const ICON: Record<AgencyStatus, LucideIcon> = {
  active: CheckCircle2,
  suspended: Ban,
  pending: Undo2,
};

/**
 * The moves worth offering from each state.
 *
 * `pending → suspended` is deliberately absent: an agency that has never been
 * activated has no access to revoke, so the button would do nothing an admin
 * could observe. `suspended → pending` is absent for the same reason — both
 * mean "cannot log in", and offering a move between two identical outcomes is
 * a control that invites a pointless click.
 */
const NEXT: Record<AgencyStatus, AgencyStatus[]> = {
  pending: ['active'],
  active: ['suspended'],
  suspended: ['active'],
};

export function AgencyStatusActions({
  agencyId,
  agencyName,
  status,
}: {
  agencyId: string;
  agencyName: string;
  status: AgencyStatus;
}) {
  const t = useTranslations('admin.agencies');
  const tCrm = useTranslations('crm');
  const { pending, error, setError, run } = useWorkflowAction();
  const [target, setTarget] = useState<AgencyStatus | null>(null);

  function submit(next: AgencyStatus) {
    const data = new FormData();
    data.set('id', agencyId);
    data.set('status', next);

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => setAgencyStatus(data), () => setTarget(null));
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {NEXT[status].map((next) => {
          const Icon = ICON[next];
          return (
            <Button
              key={next}
              size="sm"
              variant={next === 'suspended' ? 'outline' : 'primary'}
              onClick={() => {
                setError(null);
                setTarget(next);
              }}
            >
              <Icon aria-hidden />
              {t(`transition.${next}.action`)}
            </Button>
          );
        })}
      </div>

      <Dialog open={target !== null} onOpenChange={(open) => (open ? undefined : setTarget(null))}>
        <DialogContent>
          {target && (
            <>
              <DialogHeader>
                <DialogTitle>{t(`transition.${target}.title`)}</DialogTitle>
                <DialogDescription>
                  {t(`transition.${target}.description`, { agency: agencyName })}
                </DialogDescription>
              </DialogHeader>

              {error && (
                <p role="alert" className="text-xs text-destructive">
                  {t(error.replace(/^admin\.agencies\./, ''))}
                </p>
              )}

              <DialogFooter>
                <Button variant="outline" onClick={() => setTarget(null)} disabled={pending}>
                  {tCrm('actions.cancel')}
                </Button>
                <Button
                  variant={target === 'suspended' ? 'destructive' : 'primary'}
                  loading={pending}
                  onClick={() => submit(target)}
                >
                  {t(`transition.${target}.cta`)}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
