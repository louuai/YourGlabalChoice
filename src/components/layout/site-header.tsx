'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { motion } from 'framer-motion';
import { BadgeCheck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Container } from '@/components/shared/container';
import { Logo } from '@/components/shared/logo';
import { Link, usePathname } from '@/i18n/navigation';
import { publicNav } from '@/config/navigation';
import { routes } from '@/config/routes';
import { useScrollState } from '@/hooks/use-scroll-state';
import { cn } from '@/lib/utils';
import { easing } from '@/lib/motion';
import { LocaleSwitcher } from './locale-switcher';
import { MobileNav } from './mobile-nav';

/**
 * Sticky public header.
 *
 * Three states rather than two: transparent over the hero, frosted once
 * scrolled, and retracted while scrolling down. The active/hovered nav item
 * shares one pill that slides between links via `layoutId` — a single moving
 * element reads far more considered than four independent hover backgrounds.
 *
 * THE HEADER SITS ON TWO DIFFERENT GROUNDS
 *
 * Unscrolled it is transparent over the wine hero; scrolled it is frosted
 * cream over the page. Those are opposite grounds, so every label in it has to
 * change colour with `scrolled` — a single fixed colour is legible on exactly
 * one of the two, and the state nobody tests is the one at the top of the page,
 * which is the one every visitor sees first.
 */
export function SiteHeader() {
  const t = useTranslations();
  const pathname = usePathname();
  const { scrolled, direction } = useScrollState(40);
  const [hovered, setHovered] = useState<string | null>(null);

  const hidden = scrolled && direction === 'down';
  const activeHref =
    publicNav.find((item) => pathname === item.href || pathname.startsWith(`${item.href}/`))
      ?.href ?? null;
  const highlighted = hovered ?? activeHref;

  return (
    <motion.header
      initial={{ y: -110, opacity: 0 }}
      animate={{ y: hidden ? -110 : 0, opacity: 1 }}
      transition={{ duration: 0.55, ease: easing.outExpo }}
      className="fixed inset-x-0 top-0 z-50"
    >
      <div
        className={cn(
          'transition-[background-color,border-color,box-shadow,backdrop-filter] duration-500',
          scrolled
            ? 'glass border-b border-border/70 shadow-soft'
            : 'border-b border-transparent bg-transparent',
        )}
      >
        <Container>
          <div
            className={cn(
              'flex items-center justify-between transition-[height] duration-500',
              scrolled ? 'h-16' : 'h-20 md:h-24',
            )}
          >
            <Link
              href={routes.home}
              aria-label={t('common.brand')}
              className="rounded-xl transition-opacity hover:opacity-80"
            >
              <Logo />
            </Link>

            <nav
              className="hidden items-center lg:flex"
              onMouseLeave={() => setHovered(null)}
            >
              {publicNav.map((item) => {
                const isActive = activeHref === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onMouseEnter={() => setHovered(item.href)}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'relative rounded-full px-4 py-2 text-sm font-medium transition-colors duration-200',
                      scrolled
                        ? isActive
                          ? 'text-foreground'
                          : 'text-muted-foreground hover:text-foreground'
                        : isActive
                          ? 'text-white'
                          : 'text-white/70 hover:text-white',
                    )}
                  >
                    {highlighted === item.href && (
                      <motion.span
                        layoutId="nav-pill"
                        className={cn(
                          'absolute inset-0 -z-10 rounded-full',
                          scrolled ? 'bg-secondary' : 'bg-white/12',
                        )}
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                      />
                    )}
                    {t(item.labelKey)}
                  </Link>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5">
              <div className="hidden md:block">
                <LocaleSwitcher />
              </div>
              {/**
               * "WHY CHINA", AS A BUTTON RATHER THAN A NAV LINK.
               *
               * It is the question that decides whether the rest of the site is
               * worth reading, and a sixth text link in a row of five is not
               * where a reader looks for it. It gets a bordered control with a
               * seal on it, next to the two that were already there.
               */}
              <Button
                asChild
                variant={scrolled ? 'outline' : 'outlineOnDark'}
                size="sm"
                className="hidden md:inline-flex"
              >
                <Link href={routes.recognition}>
                  <BadgeCheck aria-hidden />
                  {t('nav.recognition')}
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="sm"
                className={cn(
                  'hidden lg:inline-flex',
                  !scrolled && 'text-white hover:bg-white/10 hover:text-white',
                )}
              >
                <Link href={routes.login}>{t('nav.login')}</Link>
              </Button>
              <Button asChild variant="gold" size="sm" className="hidden sm:inline-flex">
                <Link href={routes.apply}>{t('common.applyNow')}</Link>
              </Button>
              <MobileNav />
            </div>
          </div>
        </Container>
      </div>
    </motion.header>
  );
}
