'use client';

import { useRef } from 'react';
import { cn } from '@/lib/utils';

/**
 * Cursor-follow highlight.
 *
 * Pointer position is written to CSS custom properties rather than React
 * state, so tracking never triggers a render — the `spotlight` utility in
 * globals.css does the painting.
 */
export function Spotlight({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);

  return (
    <div
      ref={ref}
      className={cn('spotlight', className)}
      onPointerMove={(event) => {
        const node = ref.current;
        if (!node || event.pointerType !== 'mouse') return;
        const rect = node.getBoundingClientRect();
        node.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
        node.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
      }}
    >
      {children}
    </div>
  );
}
