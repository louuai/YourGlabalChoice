'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { signIn } from '../server/actions';

/**
 * Sign-in.
 *
 * A plain form posting to a Server Action rather than a client-side Supabase
 * call: the session cookie is then set server-side with httpOnly, so the token
 * is never reachable from JavaScript and an XSS bug cannot walk off with it.
 *
 * The destination after sign-in comes back from the action, derived from the
 * role in the database. It is deliberately not taken from `?redirectTo=`,
 * which would be an open redirect and a way to probe protected routes.
 *
 * WHY `onSubmit` AND NOT `action`
 * -------------------------------
 * React RESETS an uncontrolled form once a function passed to `action` has
 * run. That is right for a form that succeeded and wrong for every form that
 * did not: a rejected sign-in wiped both fields, so the person had to retype
 * an address they had typed correctly in order to fix a password they had not.
 * Handling submit ourselves leaves the DOM alone, and the fields keep what was
 * typed.
 *
 * Nothing is lost by the change. `action` only degrades gracefully for a
 * SERVER action reference; this one is a client function, so there was never a
 * no-JavaScript path here to protect.
 *
 * THE ERROR SHOWN IS THE ERROR RETURNED. This used to render
 * `errors.invalidCredentials` whatever came back, which is how an account with
 * an unreadable profile came to look like a mistyped password.
 */
export function SignInForm() {
  const t = useTranslations('auth');
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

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
        const result = await signIn(formData);
        if (!result.ok) {
          setError(result.error);
          setFieldErrors(result.fieldErrors ?? {});
          return;
        }
        router.push(result.data.next);
        router.refresh();
      } catch {
        setError('auth.errors.unknown');
      }
    });
  }

  const emailError = fieldErrors.email?.[0];
  const passwordError = fieldErrors.password?.[0];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t(error.replace(/^auth\./, ''))}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t('email')}</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          aria-invalid={emailError ? true : undefined}
          aria-describedby={emailError ? 'signin-email-error' : undefined}
        />
        {emailError && (
          <p id="signin-email-error" role="alert" className="text-2xs text-destructive">
            {emailError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <Label htmlFor="password">{t('password')}</Label>
          <Link
            href={routes.forgotPassword}
            className="text-xs text-muted-foreground underline-offset-4 hover:underline"
          >
            {t('forgotPassword')}
          </Link>
        </div>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="current-password"
          required
          aria-invalid={passwordError ? true : undefined}
          aria-describedby={passwordError ? 'signin-password-error' : undefined}
        />
        {passwordError && (
          <p id="signin-password-error" role="alert" className="text-2xs text-destructive">
            {passwordError}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" full loading={pending}>
        {t('signIn')}
      </Button>
    </form>
  );
}
