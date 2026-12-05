import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/**
 * Locale-aware replacements for next/link + next/navigation.
 * Always import from here, never from `next/link` directly.
 */
export const { Link, redirect, usePathname, useRouter, getPathname } =
  createNavigation(routing);
