'use client';

import { motion, type Variants } from 'framer-motion';
import { cn } from '@/lib/utils';
import { easing, viewportOnce } from '@/lib/motion';

type Direction = 'up' | 'down' | 'left' | 'right' | 'none';

const offsets: Record<Direction, { x: number; y: number }> = {
  up: { x: 0, y: 32 },
  down: { x: 0, y: -32 },
  left: { x: 40, y: 0 },
  right: { x: -40, y: 0 },
  none: { x: 0, y: 0 },
};

/**
 * The workhorse scroll-reveal. Wrap anything; it animates once when 25% of
 * the element enters the viewport, then stops observing.
 */
export function Reveal({
  children,
  className,
  direction = 'up',
  delay = 0,
  duration = 0.8,
  blur = false,
  as = 'div',
}: {
  children: React.ReactNode;
  className?: string;
  direction?: Direction;
  delay?: number;
  duration?: number;
  blur?: boolean;
  as?: 'div' | 'section' | 'li' | 'span';
}) {
  const offset = offsets[direction];
  const MotionTag = motion[as];

  const variants: Variants = {
    hidden: {
      opacity: 0,
      x: offset.x,
      y: offset.y,
      ...(blur ? { filter: 'blur(12px)' } : {}),
    },
    visible: {
      opacity: 1,
      x: 0,
      y: 0,
      ...(blur ? { filter: 'blur(0px)' } : {}),
      transition: { duration, delay, ease: easing.outExpo },
    },
  };

  return (
    <MotionTag
      className={cn(className)}
      variants={variants}
      initial="hidden"
      whileInView="visible"
      viewport={viewportOnce}
    >
      {children}
    </MotionTag>
  );
}
