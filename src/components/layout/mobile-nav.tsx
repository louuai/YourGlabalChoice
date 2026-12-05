'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { BadgeCheck, Menu } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Link } from '@/i18n/navigation';
import { publicNav } from '@/config/navigation';
import { routes } from '@/config/routes';
import { Logo } from '@/components/shared/logo';
import { LocaleSwitcher } from './locale-switcher';
import { NavLink } from './nav-link';

export function MobileNav() {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={t('common.openMenu')} className="lg:hidden">
          <Menu className="size-5" />
        </Button>
      </SheetTrigger>

      <SheetContent side="right" className="p-0">
        <SheetTitle className="sr-only">{t('common.openMenu')}</SheetTitle>

        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between p-6">
            <Logo />
          </div>

          <Separator />

          <nav className="flex flex-1 flex-col gap-1 p-4">
            {publicNav.map((item) => (
              <NavLink
                key={item.href}
                href={item.href}
                onClick={() => setOpen(false)}
                className="rounded-xl px-4 py-3.5 text-lg font-medium text-muted-foreground transition-colors hover:bg-secondary"
                activeClassName="bg-secondary text-foreground"
              >
                {t(item.labelKey)}
              </NavLink>
            ))}
          </nav>

          <div className="flex flex-col gap-3 border-t border-border p-6">
            {/* The header's recognition button is hidden below md, so the menu
                carries it — the question it answers is the first one a phone
                visitor has too. */}
            <Button asChild variant="outline" size="lg" full>
              <Link href={routes.recognition} onClick={() => setOpen(false)}>
                <BadgeCheck aria-hidden />
                {t('nav.recognition')}
              </Link>
            </Button>
            <Button asChild size="lg" full>
              <Link href={routes.apply} onClick={() => setOpen(false)}>
                {t('common.applyNow')}
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg" full>
              <Link href={routes.login} onClick={() => setOpen(false)}>
                {t('nav.partnerLogin')}
              </Link>
            </Button>
            <div className="flex justify-center pt-1">
              <LocaleSwitcher />
            </div>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
