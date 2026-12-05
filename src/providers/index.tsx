'use client';

import { MotionConfig } from 'framer-motion';
import { TooltipProvider } from '@/components/ui/tooltip';
import { ThemeProvider } from './theme-provider';

/**
 * App-wide client providers.
 *
 * `MotionConfig reducedMotion="user"` is the important line. The CSS
 * `prefers-reduced-motion` block cannot reach Framer Motion, because Framer
 * drives transforms through inline styles on every frame rather than through
 * CSS animations — so before this, every reveal, stagger and parallax kept
 * moving for users who had explicitly asked them not to. With it, Framer drops
 * transform and layout animations automatically and keeps opacity, which is
 * exactly the right trade: content still fades in, nothing travels.
 *
 * Deliberately does NOT include Lenis — smooth scrolling belongs to the
 * marketing surface only, so the dashboards keep native scrolling (better for
 * long tables and inputs).
 */
export function AppProviders({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <MotionConfig reducedMotion="user">
        <TooltipProvider delayDuration={200}>{children}</TooltipProvider>
      </MotionConfig>
    </ThemeProvider>
  );
}
