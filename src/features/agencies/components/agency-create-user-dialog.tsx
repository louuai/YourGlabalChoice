'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound, UserPlus } from 'lucide-react';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { createAgencyUser } from '../server/user-actions';

/**
 * CREATING A PARTNER ACCOUNT
 * ==========================
 *
 * The admin types the person's name, their address and a password, and the
 * account exists. It replaces a two-step "find an existing account, then
 * attach it" dialog that could only ever work if the partner had already
 * registered themselves — see `server/user-actions.ts` for why that went.
 *
 * THE PASSWORD IS VISIBLE ON REQUEST, because the admin is about to read it
 * out or write it down. A field that hides a value from the person who just
 * chose it is protecting nobody.
 *
 * IT SAYS WHAT IT IS HANDING OVER. The notice below is not boilerplate: an
 * admin who does not realise they now know a colleague's password will not
 * think to have it changed.
 *
 * WHAT THIS DIALOG DOES NOT DECIDE: whether the account may do anything. It
 * creates a `partner` attached to THIS agency, and a partner reads nothing at
 * all until the agency itself is `active`. That switch is elsewhere, on
 * purpose.
 *
 * RTL: logical utilities only — `gap-`, `ms-`, `text-start`. No `ml-`, `pr-`,
 * `left-` or `text-right` appears in this file.
 */
export function AgencyCreateUserDialog({
  agencyId,
  agencyName,
}: {
  agencyId: string;
  agencyName: string;
}) {
  const t = useTranslations('admin.agencies.users');
  const tCrm = useTranslations('crm');
  const { pending, error, setError, fieldErrors, setFieldErrors, run } = useWorkflowAction();
  const [open, setOpen] = useState(false);

  function close() {
    setOpen(false);
    setError(null);
    setFieldErrors({});
  }

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    // Read the values BEFORE the transition: React may have moved on from this
    // event by the time the await resolves.
    const formData = new FormData(event.currentTarget);
    formData.set('agencyId', agencyId);
    setError(null);
    setFieldErrors({});

    // See `useWorkflowAction`: the spinner belongs to the mutation, not to the
    // page repaint that follows it.
    void run(() => createAgencyUser(formData), close);
  }

  const fieldError = (name: string) => fieldErrors[name]?.[0];

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <UserPlus aria-hidden />
        {t('createCta')}
      </Button>

      <Dialog open={open} onOpenChange={(next) => (next ? setOpen(true) : close())}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('createTitle')}</DialogTitle>
            <DialogDescription>{t('createBody', { agency: agencyName })}</DialogDescription>
          </DialogHeader>

          {/*
            `onSubmit`, never `action`: React resets an uncontrolled form after
            an `action`, so a rejected password would empty the name and the
            address the admin had typed correctly.
          */}
          <form onSubmit={submit} className="flex flex-col gap-4">
            <Field name="fullName" label={t('fields.fullName')} error={fieldError('fullName')}>
              <Input
                id="agency-user-fullName"
                name="fullName"
                autoComplete="off"
                required
                aria-invalid={fieldError('fullName') ? true : undefined}
              />
            </Field>

            <Field
              name="email"
              label={t('fields.email')}
              error={fieldError('email')}
              hint={t('fields.emailCreateHint')}
            >
              <Input
                id="agency-user-email"
                name="email"
                type="email"
                autoComplete="off"
                required
                aria-invalid={fieldError('email') ? true : undefined}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                name="password"
                label={t('fields.password')}
                error={fieldError('password')}
                hint={t('fields.passwordHint')}
              >
                <PasswordInput
                  id="agency-user-password"
                  name="password"
                  autoComplete="new-password"
                  required
                  aria-invalid={fieldError('password') ? true : undefined}
                />
              </Field>
              <Field
                name="confirmPassword"
                label={t('fields.confirmPassword')}
                error={fieldError('confirmPassword')}
              >
                <PasswordInput
                  id="agency-user-confirmPassword"
                  name="confirmPassword"
                  autoComplete="new-password"
                  required
                  aria-invalid={fieldError('confirmPassword') ? true : undefined}
                />
              </Field>
            </div>

            {/* Not decoration. See the note at the top of this file. */}
            <p className="flex items-start gap-2 rounded-xl border border-gold/35 bg-gold-soft/50 p-3 text-xs leading-relaxed">
              <KeyRound aria-hidden className="mt-0.5 size-3.5 shrink-0 text-gold-deep" />
              {t('createNotice')}
            </p>

            {error && (
              <p role="alert" className="text-xs text-destructive">
                {t(error.replace(/^admin\.agencies\.users\./, ''))}
              </p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={close} disabled={pending}>
                {tCrm('actions.cancel')}
              </Button>
              <Button type="submit" variant="primary" loading={pending}>
                {t('createCta')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Label, control, and either the error or the hint.
 *
 * DEFINED AT MODULE LEVEL — a component declared inside another component's
 * body gets a new type identity on every render, so React remounts the subtree
 * and throws away focus exactly when the errors arrive.
 */
function Field({
  name,
  label,
  error,
  hint,
  children,
}: {
  name: string;
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`agency-user-${name}`}>{label}</Label>
      {children}
      {error ? (
        <p role="alert" className="text-2xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-2xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
