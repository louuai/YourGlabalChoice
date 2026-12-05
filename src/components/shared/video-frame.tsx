'use client';

import { useEffect, useRef } from 'react';
import { usePrefersReducedMotion } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';

/**
 * VIDEO FRAME
 *
 * A silent, looping film inside the brand `frame`. No controls, by design — it
 * is atmosphere, not media the visitor is meant to operate. Treating it as a
 * player would invite interaction that leads nowhere.
 *
 * Decisions worth knowing:
 *
 * · Muted + inline + loop. Every browser blocks autoplay with sound, and iOS
 *   blocks it entirely without `playsInline` — without both, the poster is all
 *   a visitor would ever see. The encoded file carries no audio track at all,
 *   so there is nothing to unmute even in principle.
 * · The poster is a real frame from the footage, so first paint already shows
 *   the institute instead of a black box. It is also what carries LCP.
 * · Playback pauses when scrolled out of view — a loop nobody is watching is
 *   just battery and bandwidth.
 * · `prefers-reduced-motion` gets the poster and nothing else. With no controls
 *   there is nothing to offer instead, and a still frame is the honest result.
 */
export function VideoFrame({
  src,
  poster,
  className,
  aspect = 'aspect-video',
  rounded,
  tint = true,
  label,
  priority = false,
}: {
  /** Single silent H.264 MP4. Universally supported. */
  src: string;
  poster: string;
  className?: string;
  /** Must match the footage — a mismatch letterboxes or crops it. */
  aspect?: string;
  rounded?: string;
  tint?: boolean;
  /** Accessible description of the footage. */
  label: string;
  priority?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const reducedMotion = usePrefersReducedMotion();

  useEffect(() => {
    const node = ref.current;
    if (!node || reducedMotion) return;

    // Autoplay can still be refused (data saver, battery saver). The poster
    // simply stays up — there is no error state worth showing for atmosphere.
    const play = () => {
      void node.play().catch(() => {});
    };

    play();

    // Pause while off-screen.
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry) return;
        if (entry.isIntersecting) play();
        else node.pause();
      },
      { threshold: 0.15 },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [reducedMotion]);

  return (
    <div className={cn('frame', tint && 'frame-tint', rounded, aspect, className)}>
      <video
        ref={ref}
        poster={poster}
        muted
        loop
        playsInline
        disablePictureInPicture
        preload={priority ? 'auto' : 'metadata'}
        aria-label={label}
        // Decorative: keep it out of the tab order and off the a11y tree's
        // interactive surface, since there is nothing to interact with.
        tabIndex={-1}
        className="pointer-events-none size-full object-cover"
      >
        <source src={src} type="video/mp4" />
      </video>
    </div>
  );
}
