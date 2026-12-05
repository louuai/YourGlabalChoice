'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { staggerContainer, viewportOnce, wordReveal } from '@/lib/motion';
import { splitWords } from '@/lib/utils';

/**
 * Per-word headline reveal with a slight 3D tilt.
 * Words are wrapped in an overflow-hidden mask so they rise out of nothing.
 * The full string stays in the accessibility tree via `aria-label`.
 */
export function TextReveal({
  text,
  className,
  wordClassName,
  delay = 0,
  stagger = 0.055,
  as: Tag = 'span',
}: {
  text: string;
  className?: string;
  wordClassName?: string;
  delay?: number;
  stagger?: number;
  as?: 'h1' | 'h2' | 'h3' | 'span' | 'p';
}) {
  const words = splitWords(text);

  return (
    <Tag className={cn('block', className)} aria-label={text}>
      <motion.span
        aria-hidden
        className="inline-block [perspective:800px]"
        variants={staggerContainer(stagger, delay)}
        initial="hidden"
        whileInView="visible"
        viewport={viewportOnce}
      >
        {words.map((word, index) => (
          <span
            key={`${word}-${index}`}
            className="inline-block overflow-hidden pb-[0.12em] align-bottom"
          >
            <motion.span
              variants={wordReveal}
              className={cn('inline-block [transform-origin:bottom]', wordClassName)}
            >
              {word}
              {index < words.length - 1 ? ' ' : ''}
            </motion.span>
          </span>
        ))}
      </motion.span>
    </Tag>
  );
}
