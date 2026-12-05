'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from '@/i18n/navigation';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { PasswordInput } from '@/components/ui/password-input';
import { routes } from '@/config/routes';
import { updatePassword } from '../server/actions';

/**
 * Completes a reset. Supabase has already established a recovery session from
 * the emailed link, so no token is accepted here — one fewer value to validate
 * and one fewer thing to get wrong.
 *
 * `onSubmit` rather than `action`, so a rejected password is corrected rather
 * than retyped from scratch. See `sign-in-form.tsx` for why React empties the
 * fields otherwise.
 */
export function ResetPasswordForm() {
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
      const result = await updatePassword(formData);
      if (!result.ok) {
        setError(result.error);
        setFieldErrors(result.fieldErrors ?? {});
        return;
      }
      router.push(routes.login);
      router.refresh();
    });
  }

  const passwordError = fieldErrors.password?.[0];
  const confirmError = fieldErrors.confirmPassword?.[0];

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      {error && (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {t(error.replace(/^auth\./, ''))}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">{t('newPassword')}</Label>
        <PasswordInput
          id="password"
          name="password"
          autoComplete="new-password"
          required
          aria-invalid={passwordError ? true : undefined}
        />
        {passwordError ? (
          <p role="alert" className="text-2xs text-destructive">
            {passwordError}
          </p>
        ) : (
          <p className="text-xs text-muted-foreground">{t('passwordHint')}</p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="confirmPassword">{t('confirmPassword')}</Label>
        <PasswordInput
          id="confirmPassword"
          name="confirmPassword"
          autoComplete="new-password"
          required
          aria-invalid={confirmError ? true : undefined}
        />
        {confirmError && (
          <p role="alert" className="text-2xs text-destructive">
            {confirmError}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" full loading={pending}>
        {t('updatePassword')}
      </Button>
    </form>
  );
}
