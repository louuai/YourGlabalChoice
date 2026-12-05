'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/states';

/**
 * Section-level boundary. Catches a failing repository call so one broken
 * screen does not take out the whole dashboard shell.
 */
export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('crm');

  useEffect(() => {
    // Replace with the telemetry sink when one exists.
    console.error(error);
  }, [error]);

  return (
    <ErrorState
      title={t('errors.title')}
      description={t('errors.body')}
      action={<Button onClick={reset}>{t('errors.retry')}</Button>}
    />
  );
}
