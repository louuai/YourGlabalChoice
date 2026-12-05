import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import type { Locale } from '@/i18n/routing';
import { buildMetadata } from '@/lib/seo';
import { Link } from '@/i18n/navigation';
import { routes } from '@/config/routes';
import { SignUpForm } from '@/features/auth/components/sign-up-form';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: Locale }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'auth' });
  return buildMetadata({ locale, path: '/register', title: t('signUpTitle'), noIndex: true });
}

export default async function RegisterPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');

  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-3xl tracking-tight">{t('signUpTitle')}</h1>
        <p className="text-sm text-muted-foreground">{t('signUpSubtitle')}</p>
      </header>

      <SignUpForm />

      <p className="text-sm text-muted-foreground">
        {t('haveAccount')}{' '}
        <Link href={routes.login} className="font-medium text-foreground underline-offset-4 hover:underline">
          {t('signIn')}
        </Link>
      </p>
    </div>
  );
}
