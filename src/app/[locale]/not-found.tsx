import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';

export default function NotFound() {
  const t = useTranslations('errors');

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6">
      <div aria-hidden className="bg-aurora absolute inset-0" />
      <div className="relative flex max-w-md flex-col items-center gap-6 text-center">
        <p className="font-display text-display-lg leading-none text-gradient-navy">404</p>
        <h1 className="text-2xl font-medium tracking-tight">{t('notFoundTitle')}</h1>
        <p className="text-muted-foreground">{t('notFoundBody')}</p>
        <Button asChild size="lg">
          <Link href={routes.home}>{t('goHome')}</Link>
        </Button>
      </div>
    </main>
  );
}
