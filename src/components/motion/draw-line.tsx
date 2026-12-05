'use client';

import { useRef } from 'react';
import { motion, useScroll, useSpring, useTransform } from 'framer-motion';
import { usePrefersReducedMotion } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

/**
 * A rule that draws itself as the section scrolls past — the spine of the
 * Student Journey. The progress is spring-smoothed so it trails the scroll
 * slightly instead of snapping to it.
 */
export function DrawLine({
  className,
  orientation = 'vertical',
  containerRef,
}: {
  className?: string;
  orientation?: 'vertical' | 'horizontal';
  containerRef?: React.RefObject<HTMLElement | null>;
}) {
  const fallback = useRef<HTMLSpanElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const { scrollYProgress } = useScroll({
    target: containerRef ?? fallback,
    offset: ['start 75%', 'end 60%'],
  });
  const progress = useSpring(scrollYProgress, {
    stiffness: 120,
    damping: 28,
    mass: 0.5,
  });
  const scale = useTransform(progress, [0, 1], [0, 1]);

  // Draw it fully rather than hiding it: the rail is part of the composition,
  // it just stops being a scroll effect.
  if (reducedMotion) {
    return (
      <span className={cn('block', className)}>
        <span
          aria-hidden
          className="block size-full bg-gradient-to-b from-accent via-accent/60 to-transparent"
        />
      </span>
    );
  }

  return (
    <span ref={fallback} className={cn('block', className)}>
      <motion.span
        aria-hidden
        style={orientation === 'vertical' ? { scaleY: scale } : { scaleX: scale }}
        className={cn(
          'block size-full bg-gradient-to-b from-accent via-accent/60 to-transparent',
          orientation === 'vertical' ? 'origin-top' : 'origin-left',
        )}
      />
    </span>
  );
}
