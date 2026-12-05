'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('errors');

  useEffect(() => {
    // Replace with your telemetry sink (Sentry, Axiom, …).
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh items-center justify-center px-6">
      <div className="flex max-w-md flex-col items-center gap-5 text-center">
        <h1 className="font-display text-3xl tracking-tight">{t('genericTitle')}</h1>
        <p className="text-muted-foreground">{t('genericBody')}</p>
        <Button size="lg" onClick={reset}>
          {t('retry')}
        </Button>
      </div>
    </main>
  );
}
