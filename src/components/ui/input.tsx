import * as React from 'react';
import { cn } from '@/lib/utils';

function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-12 w-full rounded-xl border border-input bg-card px-4 text-sm',
        'placeholder:text-muted-foreground/65',
        'transition-[border-color,box-shadow] duration-200',
        'hover:border-input/80',
        'focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/12',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/15',
        'file:border-0 file:bg-transparent file:text-sm file:font-medium',
        className,
      )}
      {...props}
    />
  );
}

export { Input };
