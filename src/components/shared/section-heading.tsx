import { cn } from '@/lib/utils';
import { Eyebrow } from './eyebrow';

type SectionHeadingProps = {
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  align?: 'start' | 'center';
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  tone?: 'default' | 'inverse';
  as?: 'h1' | 'h2' | 'h3';
  actions?: React.ReactNode;
};

const sizes = {
  sm: 'text-display-xs',
  md: 'text-display-sm',
  lg: 'text-display-md',
} as const;

export function SectionHeading({
  eyebrow,
  title,
  description,
  align = 'start',
  className,
  size = 'md',
  tone = 'default',
  as: Heading = 'h2',
  actions,
}: SectionHeadingProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-6',
        align === 'center' && 'items-center text-center',
        className,
      )}
    >
      {eyebrow && (
        <Eyebrow align={align} tone={tone}>
          {eyebrow}
        </Eyebrow>
      )}

      <Heading className={cn(sizes[size], tone === 'inverse' && 'text-white')}>
        {title}
      </Heading>

      {description && (
        <p
          className={cn(
            'max-w-(--container-prose) text-lg leading-[1.65]',
            tone === 'inverse' ? 'text-white/60' : 'text-muted-foreground',
            align === 'center' && 'mx-auto',
          )}
        >
          {description}
        </p>
      )}

      {actions && <div className="flex flex-wrap items-center gap-3 pt-1">{actions}</div>}
    </div>
  );
}
