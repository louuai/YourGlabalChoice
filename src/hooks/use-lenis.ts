'use client';

import { useContext } from 'react';
import { LenisContext } from '@/providers/lenis-provider';

/** Access the shared Lenis instance (e.g. `lenis.scrollTo('#faq')`). */
export function useLenis() {
  return useContext(LenisContext);
}
