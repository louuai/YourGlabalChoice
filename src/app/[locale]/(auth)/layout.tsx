import { setRequestLocale, getTranslations } from 'next-intl/server';
import { ArrowLeft } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import { Logo } from '@/components/shared/logo';
import { LocaleSwitcher } from '@/components/layout/locale-switcher';
import { routes } from '@/config/routes';
import { siteConfig } from '@/config/site';

/** Split auth layout: form on one side, brand panel on the other. */
export default async function AuthLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations('auth');

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <div className="flex items-center justify-between">
          <Link href={routes.home} className="inline-flex items-center gap-2">
            <Logo />
          </Link>
          <LocaleSwitcher />
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-sm">{children}</div>
        </div>

        <Link
          href={routes.home}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-4 rtl:rotate-180" />
          {t('backToSite')}
        </Link>
      </div>

      <aside className="relative hidden overflow-hidden bg-surface-inverse lg:block">
        <div aria-hidden className="bg-grid-hairline absolute inset-0 opacity-40" />
        <div
          aria-hidden
          className="absolute -bottom-32 -end-24 size-[34rem] rounded-full bg-accent/15 blur-3xl"
        />
        <div className="relative flex h-full flex-col justify-end gap-6 p-14 text-white">
          <p className="max-w-md font-display text-display-sm leading-tight">{t('aside')}</p>
          <p className="text-sm text-white/65">
            {siteConfig.university.name} · {siteConfig.university.country}
          </p>
        </div>
      </aside>
    </div>
  );
}
