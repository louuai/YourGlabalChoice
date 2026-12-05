'use client';

import { useRef } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { usePrefersReducedMotion } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

/**
 * Restrained 3D tilt. Max ~6° — past that it stops reading as premium and
 * starts reading as a template. Pointer-only; touch devices get nothing.
 */
export function Tilt({
  children,
  className,
  max = 6,
  scale = 1.012,
}: {
  children: React.ReactNode;
  className?: string;
  max?: number;
  scale?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const reducedMotion = usePrefersReducedMotion();
  const px = useMotionValue(0.5);
  const py = useMotionValue(0.5);

  const config = { stiffness: 180, damping: 22, mass: 0.6 };
  const rotateX = useSpring(useTransform(py, [0, 1], [max, -max]), config);
  const rotateY = useSpring(useTransform(px, [0, 1], [-max, max]), config);

  if (reducedMotion) return <div className={cn(className)}>{children}</div>;

  return (
    <motion.div
      ref={ref}
      className={cn('[transform-style:preserve-3d]', className)}
      style={{ rotateX, rotateY, perspective: 1200 }}
      whileHover={{ scale }}
      transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      onPointerMove={(event) => {
        if (event.pointerType !== 'mouse' || !ref.current) return;
        const rect = ref.current.getBoundingClientRect();
        px.set((event.clientX - rect.left) / rect.width);
        py.set((event.clientY - rect.top) / rect.height);
      }}
      onPointerLeave={() => {
        px.set(0.5);
        py.set(0.5);
      }}
    >
      {children}
    </motion.div>
  );
}
