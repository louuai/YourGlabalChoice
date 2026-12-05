import { cn } from '@/lib/utils';

/**
 * Skip link.
 *
 * The `common.skipToContent` string existed since Sprint 1 but was never
 * rendered — so a keyboard user had to tab through the entire header, six nav
 * items, the locale switcher and two CTAs on every page before reaching the
 * content.
 *
 * Visually hidden until focused, then it lands as a normal button at the top
 * of the viewport. It is deliberately the first focusable element in the DOM.
 */
export function SkipLink({ label, targetId = 'main' }: { label: string; targetId?: string }) {
  return (
    <a
      href={`#${targetId}`}
      className={cn(
        'sr-only z-[100] focus:not-sr-only',
        'focus:fixed focus:start-4 focus:top-4 focus:inline-flex focus:items-center',
        'focus:rounded-full focus:bg-primary focus:px-5 focus:py-3',
        'focus:text-sm focus:font-medium focus:text-primary-foreground focus:shadow-elevated',
        'focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
      )}
    >
      {label}
    </a>
  );
}
