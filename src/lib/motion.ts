import type { Transition, Variants } from 'framer-motion';

/**
 * Shared motion language. Components import these instead of inventing
 * their own timings, so the whole product decelerates the same way.
 */
export const easing = {
  outExpo: [0.16, 1, 0.3, 1],
  outQuint: [0.22, 1, 0.36, 1],
  inOutSoft: [0.65, 0, 0.35, 1],
} as const;

export const duration = {
  fast: 0.25,
  base: 0.5,
  slow: 0.8,
  slower: 1.1,
} as const;

export const transitions = {
  soft: { duration: duration.base, ease: easing.outExpo },
  entrance: { duration: duration.slow, ease: easing.outExpo },
  spring: { type: 'spring', stiffness: 260, damping: 30, mass: 0.9 },
} satisfies Record<string, Transition>;

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 28 },
  visible: { opacity: 1, y: 0, transition: transitions.entrance },
};

export const fadeIn: Variants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: transitions.entrance },
};

export const scaleIn: Variants = {
  hidden: { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: transitions.entrance },
};

export const blurUp: Variants = {
  hidden: { opacity: 0, y: 24, filter: 'blur(10px)' },
  visible: { opacity: 1, y: 0, filter: 'blur(0px)', transition: transitions.entrance },
};

export function staggerContainer(stagger = 0.08, delay = 0): Variants {
  return {
    hidden: {},
    visible: { transition: { staggerChildren: stagger, delayChildren: delay } },
  };
}

/** Per-word headline reveal. Pair with `staggerContainer` on the wrapper. */
export const wordReveal: Variants = {
  hidden: { opacity: 0, y: '0.6em', rotateX: -35 },
  visible: {
    opacity: 1,
    y: '0em',
    rotateX: 0,
    transition: { duration: 0.85, ease: easing.outExpo },
  },
};

/** Curtain wipe used by ImageReveal. */
export const curtain: Variants = {
  hidden: { scaleY: 1 },
  visible: { scaleY: 0, transition: { duration: 1, ease: easing.outExpo } },
};

export const viewportOnce = { once: true, amount: 0.25 } as const;
