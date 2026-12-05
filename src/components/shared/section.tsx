import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

/**
 * Every band on the site is a <Section>. Vertical rhythm and surface treatment
 * are decided here once, so pages never hand-roll padding — that is what keeps
 * the spacing consistent as the page grows.
 */
const sectionVariants = cva('relative w-full', {
  variants: {
    tone: {
      default: 'bg-background text-foreground',
      sunken: 'bg-surface-sunken text-foreground',
      inverse: 'bg-surface-inverse text-surface-inverse-foreground',
      gold: 'bg-gold-50 text-foreground',
    },
    spacing: {
      none: '',
      sm: 'py-16 md:py-24',
      md: 'section-y',
      lg: 'py-28 md:py-40 lg:py-48',
    },
    overflow: {
      clip: 'overflow-hidden',
      visible: '',
    },
  },
  defaultVariants: { tone: 'default', spacing: 'md', overflow: 'clip' },
});

type SectionProps = React.ComponentProps<'section'> & VariantProps<typeof sectionVariants>;

export function Section({ className, tone, spacing, overflow, ...props }: SectionProps) {
  return (
    <section
      className={cn(sectionVariants({ tone, spacing, overflow }), className)}
      {...props}
    />
  );
}

/**
 * Hairline that separates two same-toned sections without a hard border.
 * Fades out at both ends so it never touches the viewport edge.
 */
export function SectionRule({ className }: { className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        'h-px w-full bg-gradient-to-r from-transparent via-border to-transparent',
        className,
      )}
    />
  );
}
