import { cn } from '@/lib/utils';

/**
 * Small tracked-out label above a headline, preceded by a gold rule that
 * fades out. The rule is the only gold most sections get.
 */
export function Eyebrow({
  children,
  className,
  align = 'start',
  tone = 'default',
}: {
  children: React.ReactNode;
  className?: string;
  align?: 'start' | 'center';
  tone?: 'default' | 'inverse';
}) {
  return (
    <p
      className={cn(
        'flex items-center gap-3 text-2xs font-semibold uppercase',
        tone === 'inverse' ? 'text-white/55' : 'text-muted-foreground',
        align === 'center' && 'justify-center',
        className,
      )}
    >
      <span aria-hidden className="rule-gold h-px w-10 shrink-0 rounded-full" />
      {children}
    </p>
  );
}
