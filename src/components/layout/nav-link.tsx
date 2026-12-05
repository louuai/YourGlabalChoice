'use client';

import { Link, usePathname } from '@/i18n/navigation';
import { cn } from '@/lib/utils';

/** Locale-aware link that knows whether it is the active route. */
export function NavLink({
  href,
  children,
  className,
  activeClassName = 'text-foreground',
  exact = false,
  onClick,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  activeClassName?: string;
  exact?: boolean;
  onClick?: () => void;
}) {
  const pathname = usePathname();
  const isActive = exact
    ? pathname === href
    : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <Link
      href={href}
      onClick={onClick}
      aria-current={isActive ? 'page' : undefined}
      data-active={isActive || undefined}
      className={cn(className, isActive && activeClassName)}
    >
      {children}
    </Link>
  );
}
