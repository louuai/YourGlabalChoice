'use client';

import { useEffect } from 'react';

/**
 * Opens the browser's print dialog once the letter has rendered.
 *
 * Waits a frame past load so the letterhead images are painted — printing
 * before they decode produces a sheet with gaps where the logos belong.
 * `beforeunload` is not used: the operator may cancel and print again.
 */
export function PrintTrigger() {
  useEffect(() => {
    let cancelled = false;
    const start = () => {
      if (!cancelled) window.print();
    };
    if (document.readyState === 'complete') {
      const id = window.setTimeout(start, 350);
      return () => window.clearTimeout(id);
    }
    window.addEventListener('load', start, { once: true });
    return () => {
      cancelled = true;
      window.removeEventListener('load', start);
    };
  }, []);

  return null;
}
