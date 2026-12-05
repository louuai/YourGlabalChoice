'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { SuccessState } from '@/components/ui/states';
import { signUpStudent } from '../server/actions';

/**
 * Student registration.
 *
 * There is no role selector, and there never will be. The database's signup
 * trigger hardcodes role='student', so this form has nothing to choose and
 * nothing an attacker could tamper with. Partner and admin accounts are
 * provisioned by an administrator — see docs/SECURITY.md.
 *
 * `onSubmit` rather than `action`, and the field errors rendered per field,
 * for the reasons set out in `sign-in-form.tsx`: React resets an uncontrolled
 * form after an `action`, and a rejected registration that empties four fields
 * makes the person retype the three that were right.
 */
export function SignUpForm() {
  const t = useTranslations('auth');
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [sent, setSent] = useState(false);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setError(null);
    setFieldErrors({});

    startTransition(async () => {
      /**
       * A Server Action can REJECT — a network drop, a misconfigured server —
       * and a rejected promise here would leave the form silent, spinner
       * stopped, nothing said. The same guard the workflow dialogs carry.
       */
      try {
        const result = await signUpStudent(formData);
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }
        setSent(true);
      } catch {
        setError('auth.errors.unknown');
      }
    });
  }

  if (sent) {
    return <SuccessState title={t('checkInboxTitle')} description={t('checkInboxBody')} />;
  }

  const fieldError = (name: string) => fieldErrors[name]?.[0];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t(error.replace(/^auth\./, ''))}
        </p>
      )}

      <Field name="fullName" label={t('fullName')} error={fieldError('fullName')}>
        <Input
          id="fullName"
          name="fullName"
          autoComplete="name"
          required
          aria-invalid={fieldError('fullName') ? true : undefined}
        />
      </Field>

      <Field name="email" label={t('email')} error={fieldError('email')}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={fieldError('email') ? true : undefined}
        />
      </Field>

      <Field name="password" label={t('password')} error={fieldError('password')} hint={t('passwordHint')}>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          required
          aria-invalid={fieldError('password') ? true : undefined}
        />
      </Field>

      <Field
        name="confirmPassword"
        label={t('confirmPassword')}
        error={fieldError('confirmPassword')}
      >
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          required
          aria-invalid={fieldError('confirmPassword') ? true : undefined}
        />
      </Field>

      <Button type="submit" size="lg" full loading={pending}>
        {t('signUp')}
      </Button>
    </form>
  );
}

/**
 * Label, control, and either the error or the hint — never both, because a
 * field that shows a rule and a violation of it at the same time reads as two
 * separate problems.
 *
 * DEFINED AT MODULE LEVEL. A component declared inside another component's
 * body gets a new type identity on every render, so React unmounts and
 * remounts the subtree — throwing away focus and anything half-typed, which is
 * exactly what happens when the errors arrive.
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
    <div className="flex flex-col gap-2">
      <Label htmlFor={name}>{label}</Label>
      {children}
      {error ? (
        <p role="alert" className="text-2xs text-destructive">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
