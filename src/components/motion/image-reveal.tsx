'use client';

import Image, { type ImageProps } from 'next/image';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { easing, viewportOnce } from '@/lib/motion';

/**
 * Curtain wipe + slow scale-down. The image starts slightly over-scaled and
 * settles as the mask lifts — the standard "editorial" reveal.
 */
export function ImageReveal({
  className,
  imageClassName,
  rounded = 'rounded-3xl',
  delay = 0,
  ...imageProps
}: ImageProps & {
  className?: string;
  imageClassName?: string;
  rounded?: string;
  delay?: number;
}) {
  return (
    <div className={cn('relative overflow-hidden', rounded, className)}>
      <motion.div
        className="size-full"
        initial={{ scale: 1.18 }}
        whileInView={{ scale: 1 }}
        viewport={viewportOnce}
        transition={{ duration: 1.4, delay, ease: easing.outExpo }}
      >
        <Image
          {...imageProps}
          alt={imageProps.alt}
          className={cn('size-full object-cover', imageClassName)}
        />
      </motion.div>

      <motion.span
        aria-hidden
        className="absolute inset-0 origin-bottom bg-surface-inverse"
        initial={{ scaleY: 1 }}
        whileInView={{ scaleY: 0 }}
        viewport={viewportOnce}
        transition={{ duration: 1.05, delay, ease: easing.outExpo }}
      />
    </div>
  );
}
