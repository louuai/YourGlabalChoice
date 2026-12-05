'use client';

import { useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { LogOut, Settings, User } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Link } from '@/i18n/navigation';
import { initials } from '@/lib/utils';
import { signOut } from '@/features/auth/server/actions';

export function UserMenu({
  name,
  email,
  avatarUrl,
  settingsHref,
}: {
  name: string;
  email: string;
  avatarUrl?: string | null;
  settingsHref: string;
}) {
  const t = useTranslations();
  const [pending, startTransition] = useTransition();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2">
        <Avatar>
          {avatarUrl && <AvatarImage src={avatarUrl} alt={name} />}
          <AvatarFallback>{initials(name)}</AvatarFallback>
        </Avatar>
      </DropdownMenuTrigger>

      <DropdownMenuContent align="end" className="min-w-56">
        <DropdownMenuLabel className="normal-case">
          <span className="block text-sm font-medium text-foreground">{name}</span>
          <span className="block truncate text-xs font-normal text-muted-foreground">
            {email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={settingsHref}>
            <User />
            {t('nav.dashboard')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={settingsHref}>
            <Settings />
            {t('admin.nav.settings')}
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {/*
          The item had a label, an icon and NO handler — clicking it closed the
          menu and did nothing. `signOut` existed in the auth actions all along
          and was never wired to anything.

          `onSelect` rather than an onClick on a child: the menu item is what
          receives the keyboard activation, and preventDefault keeps Radix from
          closing the menu before the transition starts.
        */}
        <DropdownMenuItem
          disabled={pending}
          className="text-destructive focus:text-destructive"
          onSelect={(event) => {
            event.preventDefault();
            startTransition(async () => {
              await signOut();
            });
          }}
        >
          <LogOut />
          {pending ? t('admin.signingOut') : t('admin.signOut')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
