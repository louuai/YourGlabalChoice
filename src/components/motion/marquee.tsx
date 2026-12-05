import { cn } from '@/lib/utils';

/**
 * Seamless horizontal loop. The children are rendered twice and the track
 * translates exactly half its width, so the seam never lands mid-item.
 * Pauses on hover, and the edges are masked rather than hard-cut.
 */
export function Marquee({
  children,
  className,
  gap = '3.5rem',
}: {
  children: React.ReactNode;
  className?: string;
  gap?: string;
}) {
  return (
    <div className={cn('mask-fade-x group overflow-hidden', className)}>
      <div
        className="animate-marquee flex w-max items-center group-hover:[animation-play-state:paused] motion-reduce:animate-none"
        style={{ gap, ['--marquee-gap' as string]: gap }}
      >
        <div className="flex shrink-0 items-center" style={{ gap }}>
          {children}
        </div>
        <div className="flex shrink-0 items-center" aria-hidden style={{ gap }}>
          {children}
        </div>
      </div>
    </div>
  );
}
