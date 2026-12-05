import { cn } from '@/lib/utils';
import { CountUp } from '@/components/motion/count-up';

/**
 * Numeric proof point. Counts up once when scrolled into view.
 * `size` exists because the same component serves the hero strip (sm) and the
 * full metrics band (lg) — one component, not two.
 */
export function Stat({
  value,
  label,
  suffix,
  prefix,
  decimals = 0,
  tone = 'default',
  size = 'md',
  className,
}: {
  value: number;
  label: string;
  suffix?: string;
  prefix?: string;
  decimals?: number;
  tone?: 'default' | 'inverse';
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const numeral = {
    sm: 'text-3xl md:text-4xl',
    md: 'text-display-xs',
    lg: 'text-display-sm',
  }[size];

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span
        className={cn(
          'tabular font-medium leading-none tracking-[-0.03em]',
          numeral,
          tone === 'inverse' ? 'text-white' : 'text-primary',
        )}
      >
        <CountUp value={value} decimals={decimals} prefix={prefix} suffix={suffix} />
      </span>
      <span
        className={cn(
          'text-sm leading-snug',
          tone === 'inverse' ? 'text-white/55' : 'text-muted-foreground',
        )}
      >
        {label}
      </span>
    </div>
  );
}
