'use client';

import { useEffect, useState } from 'react';

/**
 * Tracks whether the page has scrolled past a threshold and in which
 * direction — used to condense and auto-hide the public header.
 */
export function useScrollState(threshold = 24) {
  const [scrolled, setScrolled] = useState(false);
  const [direction, setDirection] = useState<'up' | 'down'>('up');

  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;

    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const current = window.scrollY;
        setScrolled(current > threshold);
        if (Math.abs(current - last) > 6) {
          setDirection(current > last ? 'down' : 'up');
          last = current;
        }
      });
    };

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [threshold]);

  return { scrolled, direction };
}
