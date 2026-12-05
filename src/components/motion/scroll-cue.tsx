'use client';

import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';

/**
 * Hero scroll indicator: a hairline track with a bead that falls through it on
 * a loop. Reads as an invitation rather than an instruction.
 */
export function ScrollCue({ label, className }: { label: string; className?: string }) {
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <span className="relative h-12 w-px overflow-hidden bg-border">
        <motion.span
          className="absolute inset-x-0 top-0 h-4 bg-accent"
          animate={{ y: ['-100%', '300%'] }}
          transition={{ duration: 2.4, repeat: Infinity, ease: [0.65, 0, 0.35, 1] }}
        />
      </span>
      <span className="text-2xs font-semibold uppercase text-muted-foreground">{label}</span>
    </div>
  );
}
