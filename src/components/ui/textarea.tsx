import * as React from 'react';
import { cn } from '@/lib/utils';

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex min-h-32 w-full resize-y rounded-xl border border-input bg-card px-4 py-3 text-sm',
        'placeholder:text-muted-foreground/65 transition-[border-color,box-shadow] duration-200',
        'hover:border-input/80',
        'focus-visible:border-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-accent/12',
        'disabled:cursor-not-allowed disabled:opacity-50',
        'aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/15',
        className,
      )}
      {...props}
    />
  );
}

export { Textarea };
