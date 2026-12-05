import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { SignInForm } from '@/features/auth/components/sign-in-form';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth' });
  return buildMetadata({ locale, path: '/login', title: t('signInTitle'), noIndex: true });
}

export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl tracking-tight">{t('signInTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('signInSubtitle')}</p>
      </header>

      <SignInForm />

      <p className="text-sm text-muted-foreground">
        {t('noAccount')}{' '}
        <Link href={routes.register} className="font-medium text-foreground underline-offset-4 hover:underline">
          {t('signUp')}
        </Link>
      </p>
    </div>
  );
}
