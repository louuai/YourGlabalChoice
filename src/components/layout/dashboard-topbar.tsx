'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Menu } from 'lucide-react';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import type { NavSection } from '@/config/navigation';
import { GlobalSearch } from '@/features/search/components/global-search';
import { NotificationBell } from '@/features/notifications/components/notification-bell';
import { DashboardSidebar } from './dashboard-sidebar';
import { LocaleSwitcher } from './locale-switcher';
import { UserMenu } from './user-menu';

/**
 * THE DASHBOARD HEADER.
 *
 * Two of the things in it used to be furniture: a search box with no state and
 * no handler, and a bell with a dot hardcoded to always be lit. Both are real
 * now, and both need to know WHOSE dashboard this is — not to decide what may
 * be read, which the session and RLS decide, but to route a result to the
 * detail page that exists for that role.
 */
export function DashboardTopbar({
  title,
  sections,
  label,
  settingsHref,
  basePath,
  user,
}: {
  title: string;
  sections: NavSection[];
  label: string;
  settingsHref: string;
  /** Which set of detail routes a search hit or a notification opens. */
  basePath: '/admin' | '/partner';
  user: { name: string; email: string; avatarUrl?: string | null };
}) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur-md md:px-6">
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger asChild>
          <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label={t('common.openMenu')}>
            <Menu className="size-5" />
          </Button>
        </SheetTrigger>
        <SheetContent side="left" className="w-72 p-0">
          <SheetTitle className="sr-only">{label}</SheetTitle>
          <DashboardSidebar sections={sections} label={label} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>

      <h1 className="truncate text-sm font-semibold tracking-tight">{title}</h1>

      <div className="ms-auto flex items-center gap-2">
        <GlobalSearch basePath={basePath} />

        <NotificationBell basePath={basePath} />

        <LocaleSwitcher />

        <UserMenu
          name={user.name}
          email={user.email}
          avatarUrl={user.avatarUrl}
          settingsHref={settingsHref}
        />
      </div>
    </header>
  );
}
