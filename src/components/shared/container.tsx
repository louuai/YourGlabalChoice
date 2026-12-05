import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const containerVariants = cva('mx-auto w-full px-(--spacing-gutter)', {
  variants: {
    width: {
      content: 'max-w-(--container-content)',
      prose: 'max-w-(--container-prose)',
      wide: 'max-w-[92rem]',
      full: 'max-w-none',
    },
  },
  defaultVariants: { width: 'content' },
});

type ContainerProps<T extends React.ElementType = 'div'> = {
  as?: T;
} & VariantProps<typeof containerVariants> &
  React.ComponentPropsWithoutRef<T>;

export function Container<T extends React.ElementType = 'div'>({
  as,
  width,
  className,
  ...props
}: ContainerProps<T>) {
  const Comp = (as ?? 'div') as React.ElementType;
  return <Comp className={cn(containerVariants({ width }), className)} {...props} />;
}
