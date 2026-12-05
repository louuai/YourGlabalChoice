'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { SuccessState } from '@/components/ui/states';
import { requestPasswordReset } from '../server/actions';

/**
 * Always reports success, including for an address with no account. Telling
 * the difference would turn this form into an account-enumeration oracle —
 * on an admissions platform, that would leak who has applied.
 */
export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const [pending, startTransition] = useTransition();
  const [sent, setSent] = useState(false);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      await requestPasswordReset(formData);
      setSent(true);
    });
  }

  if (sent) {
    return <SuccessState title={t('resetSentTitle')} description={t('resetSentBody')} />;
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Label htmlFor="email">{t('email')}</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <Button type="submit" size="lg" full loading={pending}>
        {t('sendResetLink')}
      </Button>
    </form>
  );
}
