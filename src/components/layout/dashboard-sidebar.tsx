'use client';

import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { NavSection } from '@/config/navigation';
import { navIcons } from '@/config/icons';
import { routes } from '@/config/routes';
import { Logo } from '@/components/shared/logo';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { NavLink } from './nav-link';

/**
 * Shared sidebar for both dashboards. The only difference between Admin and
 * Partner is the `sections` array and the label — never a forked component.
 */
export function DashboardSidebar({
  sections,
  label,
  className,
  onNavigate,
}: {
  sections: NavSection[];
  label: string;
  className?: string;
  onNavigate?: () => void;
}) {
  const t = useTranslations();

  return (
    <div className={cn('flex h-full flex-col bg-sidebar text-sidebar-foreground', className)}>
      <div className="flex items-center gap-3 px-6 py-6">
        <Link href={routes.home} className="text-white">
          <Logo tone="inverse" showWordmark={false} />
        </Link>
        <div className="flex flex-col leading-tight">
          <span className="text-sm font-semibold text-white">{label}</span>
          <Badge variant="inverse" className="mt-1 w-fit px-1.5 py-0 text-[0.6rem]">
            Phase 1
          </Badge>
        </div>
      </div>

      <nav className="flex flex-1 flex-col gap-7 overflow-y-auto px-3 pb-6">
        {sections.map((section, index) => (
          <div key={section.titleKey ?? `section-${index}`} className="flex flex-col gap-1">
            {section.titleKey && (
              <h2 className="px-3 pb-2 text-2xs font-semibold uppercase text-white/60">
                {t(section.titleKey)}
              </h2>
            )}
            {section.items.map((item) => {
              const Icon = item.icon ? navIcons[item.icon] : null;
              return (
                <NavLink
                  key={item.href}
                  href={item.href}
                  exact={item.href === routes.admin.root || item.href === routes.partner.root}
                  onClick={onNavigate}
                  className="group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-white/60 transition-colors hover:bg-white/5 hover:text-white"
                  activeClassName="bg-sidebar-accent text-white"
                >
                  {Icon && (
                    <Icon className="size-4 shrink-0 text-white/60 transition-colors group-hover:text-accent group-data-[active]:text-accent" />
                  )}
                  <span className="truncate">{t(item.labelKey)}</span>
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-sidebar-border px-6 py-4">
        <p className="text-2xs leading-relaxed text-white/60">{t('common.phase1Notice')}</p>
      </div>
    </div>
  );
}
