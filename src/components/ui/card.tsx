import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const cardVariants = cva(
  'relative rounded-2xl transition-[transform,box-shadow,border-color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]',
  {
    variants: {
      variant: {
        /** Dashboard default — quiet, hairline border, no lift. */
        surface: 'border border-border bg-card shadow-subtle',
        /** Marketing default — lifts and warms toward azure on hover. */
        premium:
          'border border-border bg-card shadow-soft hover:-translate-y-1 hover:border-accent/25 hover:shadow-premium',
        /** Frosted, for cards that sit over imagery. */
        glass: 'glass-panel rounded-2xl',
        /** Navy surface for inverse sections. */
        inverse:
          'edge-light border border-white/10 bg-white/[0.04] text-surface-inverse-foreground backdrop-blur-sm',
        /** Outlined only — for secondary information density. */
        outline: 'border border-border bg-transparent',
        ghost: 'border border-transparent bg-transparent',
      },
      padding: {
        none: 'p-0',
        sm: 'p-5',
        md: 'p-6 md:p-7',
        lg: 'p-7 md:p-9',
        xl: 'p-8 md:p-12',
      },
    },
    defaultVariants: { variant: 'surface', padding: 'md' },
  },
);

type CardProps = React.ComponentProps<'div'> & VariantProps<typeof cardVariants>;

function Card({ className, variant, padding, ...props }: CardProps) {
  return (
    <div
      data-slot="card"
      className={cn(cardVariants({ variant, padding }), className)}
      {...props}
    />
  );
}

function CardHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-2', className)} {...props} />;
}

function CardTitle({ className, ...props }: React.ComponentProps<'h3'>) {
  return (
    <h3
      className={cn('text-lg font-medium leading-snug tracking-[-0.02em]', className)}
      {...props}
    />
  );
}

function CardDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      className={cn('text-sm leading-relaxed text-muted-foreground', className)}
      {...props}
    />
  );
}

function CardContent({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('relative z-10', className)} {...props} />;
}

function CardFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex items-center gap-3', className)} {...props} />;
}

export {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  CardFooter,
  cardVariants,
};
