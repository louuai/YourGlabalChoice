'use client';

import { motion } from 'framer-motion';
import { usePrefersReducedMotion } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

type Orb = {
  className: string;
  duration: number;
  delay?: number;
  drift?: [number, number];
};

/**
 * Slowly drifting colour field behind the hero and the closing CTA.
 *
 * Each orb is a blurred radial gradient animated on transform only, so the
 * whole thing stays on the compositor and costs nothing on the main thread.
 * Motion is subtle by design — the eye should register depth, not movement.
 */
export function MeshBackground({
  className,
  tone = 'light',
}: {
  className?: string;
  tone?: 'light' | 'dark';
}) {
  const reducedMotion = usePrefersReducedMotion();
  const orbs: Orb[] =
    tone === 'light'
      ? [
          {
            className:
              'start-[-12%] top-[-18%] size-[46rem] bg-[radial-gradient(circle,var(--color-azure-200)_0%,transparent_68%)] opacity-70',
            duration: 26,
            drift: [40, -30],
          },
          {
            className:
              'end-[-14%] top-[6%] size-[38rem] bg-[radial-gradient(circle,var(--color-gold-200)_0%,transparent_66%)] opacity-60',
            duration: 32,
            delay: 2,
            drift: [-34, 26],
          },
          {
            className:
              'start-[28%] bottom-[-30%] size-[52rem] bg-[radial-gradient(circle,var(--color-navy-100)_0%,transparent_70%)] opacity-80',
            duration: 38,
            delay: 1,
            drift: [24, -18],
          },
        ]
      : [
          {
            className:
              'start-[-10%] top-[-20%] size-[44rem] bg-[radial-gradient(circle,var(--color-azure-600)_0%,transparent_68%)] opacity-30',
            duration: 28,
            drift: [36, -28],
          },
          {
            className:
              'end-[-12%] bottom-[-24%] size-[40rem] bg-[radial-gradient(circle,var(--color-gold-600)_0%,transparent_68%)] opacity-20',
            duration: 34,
            delay: 2,
            drift: [-30, 22],
          },
        ];

  return (
    <div aria-hidden className={cn('pointer-events-none absolute inset-0 overflow-hidden', className)}>
      {orbs.map((orb, index) =>
        reducedMotion ? (
          // The colour field is the point; only the drift is decorative.
          <div key={index} className={cn('absolute rounded-full blur-3xl', orb.className)} />
        ) : (
        <motion.div
          key={index}
          className={cn('absolute rounded-full blur-3xl', orb.className)}
          animate={{
            x: [0, orb.drift?.[0] ?? 30, 0],
            y: [0, orb.drift?.[1] ?? -20, 0],
            scale: [1, 1.07, 1],
          }}
          transition={{
            duration: orb.duration,
            delay: orb.delay ?? 0,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        />
        ),
      )}
    </div>
  );
}
