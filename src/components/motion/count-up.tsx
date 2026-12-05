'use client';

import { useEffect, useRef, useState } from 'react';
import { animate, useInView } from 'framer-motion';
import { usePrefersReducedMotion } from '@/hooks/use-media-query';

/**
 * Counts from 0 to `value` once the element is in view.
 * Writes straight to the DOM node via `animate`'s onUpdate to avoid
 * re-rendering React 60 times a second.
 */
export function CountUp({
  value,
  duration = 2,
  decimals = 0,
  prefix = '',
  suffix = '',
  separator = ',',
}: {
  value: number;
  duration?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  separator?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.5 });
  const reducedMotion = usePrefersReducedMotion();
  const [, force] = useState(0);

  useEffect(() => {
    const node = ref.current;
    if (!node || !inView) return;

    const format = (n: number) => {
      const fixed = n.toFixed(decimals);
      const [int = '0', frac] = fixed.split('.');
      const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, separator);
      return `${prefix}${frac ? `${grouped}.${frac}` : grouped}${suffix}`;
    };

    if (reducedMotion) {
      node.textContent = format(value);
      return;
    }

    const controls = animate(0, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => {
        node.textContent = format(latest);
      },
    });

    force((n) => n + 1);
    return () => controls.stop();
  }, [inView, value, duration, decimals, prefix, suffix, separator, reducedMotion]);

  return (
    <span ref={ref} className="tabular">
      {`${prefix}0${suffix}`}
    </span>
  );
}
