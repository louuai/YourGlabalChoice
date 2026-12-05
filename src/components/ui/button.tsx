'use client';

import * as React from 'react';
import { Slot, Slottable } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * One button for the whole product — marketing CTAs and dashboard actions
 * differ only by variant.
 *
 * Two details do most of the work:
 *  · `shine` sweeps a soft highlight across solid buttons on hover
 *  · the press state scales down fractionally, which is what makes a button
 *    feel physical rather than merely clickable
 */
const buttonVariants = cva(
  [
    'group/button relative inline-flex items-center justify-center gap-2 overflow-hidden',
    // Labels may wrap below `sm` and never above it. Found at 320px: the
    // French "Demander le descriptif complet" needs ~290px in a 280px
    // viewport, and nowrap + a fixed height pushed it off screen. Any future
    // long label in any language is now safe by construction.
    'whitespace-normal text-center sm:whitespace-nowrap',
    'rounded-full font-medium tracking-[-0.01em]',
    'transition-[transform,box-shadow,background-color,border-color,color] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]',
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
    'disabled:pointer-events-none disabled:opacity-50',
    '[&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0',
    'active:scale-[0.985]',
  ],
  {
    variants: {
      variant: {
        primary:
          'bg-primary text-primary-foreground shadow-soft hover:bg-primary-hover hover:shadow-elevated',
        accent:
          'bg-accent text-accent-foreground shadow-soft hover:bg-accent-hover hover:shadow-azure',
        gold: 'bg-gold text-gold-foreground shadow-soft hover:brightness-[1.06] hover:shadow-gold',
        outline:
          'border border-border bg-transparent text-foreground hover:border-primary/30 hover:bg-secondary',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-muted',
        ghost: 'text-foreground hover:bg-secondary',
        link: 'h-auto rounded-none p-0 text-accent underline-offset-4 hover:underline',
        destructive:
          'bg-destructive text-destructive-foreground shadow-soft hover:brightness-110',
        glass: 'glass text-foreground shadow-soft hover:bg-background/85',
        /** For use on navy/inverse surfaces. */
        onDark:
          'bg-white text-primary shadow-soft hover:bg-white/92 hover:shadow-elevated',
        outlineOnDark:
          'border border-white/22 bg-white/5 text-white hover:border-white/45 hover:bg-white/12',
      },
      size: {
        sm: 'min-h-9 px-4 py-1.5 text-sm',
        md: 'min-h-11 px-5 py-2 text-sm',
        lg: 'min-h-12 px-7 py-2 text-[0.9375rem]',
        xl: 'min-h-14 px-8 py-2.5 text-base',
        icon: 'size-11',
        'icon-sm': 'size-9',
      },
      full: { true: 'w-full', false: '' },
    },
    defaultVariants: { variant: 'primary', size: 'md', full: false },
  },
);

/** Variants solid enough for the shine sweep to read. */
const SHINE_VARIANTS = new Set(['primary', 'accent', 'gold', 'destructive', 'onDark']);

export type ButtonProps = React.ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean;
    loading?: boolean;
  };

function Button({
  className,
  variant = 'primary',
  size,
  full,
  asChild = false,
  loading = false,
  disabled,
  children,
  ...props
}: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  const shine = SHINE_VARIANTS.has(variant ?? 'primary');

  return (
    <Comp
      data-slot="button"
      className={cn(buttonVariants({ variant, size, full }), className)}
      disabled={disabled || loading}
      {...props}
    >
      {/* Slottable lets the decoration render *inside* the slotted child, so
          `asChild` CTAs (which are nearly all of them) keep the shine. */}
      {shine && (
        <span
          aria-hidden
          className="pointer-events-none absolute -inset-x-2 inset-y-0 z-0 opacity-0 transition-opacity duration-300 group-hover/button:opacity-100"
        >
          <span className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/28 to-transparent group-hover/button:animate-[shine-sweep_0.9s_cubic-bezier(0.22,1,0.36,1)] motion-reduce:hidden" />
        </span>
      )}
      {loading && <Loader2 className="relative z-10 animate-spin" aria-hidden />}
      <Slottable>{children}</Slottable>
    </Comp>
  );
}

export { Button, buttonVariants };
