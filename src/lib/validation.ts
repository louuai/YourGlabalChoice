import { z } from 'zod';

/**
 * Primitive field schemas reused across every feature.
 * Messages are plain keys — resolve them through next-intl at the form layer
 * when Phase 2 wires submissions.
 */
export const email = z.string().trim().min(1, 'Email is required').email('Enter a valid email');

export const phone = z
  .string()
  .trim()
  .min(6, 'Enter a valid phone number')
  .regex(/^\+?[0-9 ()-]{6,20}$/, 'Enter a valid phone number');

export const fullName = z
  .string()
  .trim()
  .min(2, 'Enter your full name')
  .max(120, 'That name is too long');

export const password = z
  .string()
  .min(8, 'Use at least 8 characters')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number');

export const countryCode = z.string().length(2, 'Select a country');

export const uuid = z.string().uuid();

export const isoDate = z.string().refine((value) => !Number.isNaN(Date.parse(value)), {
  message: 'Enter a valid date',
});

/** Shared list-query contract for every paginated table. */
export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(5).max(100).default(25),
  search: z.string().trim().optional(),
  sort: z.string().optional(),
  direction: z.enum(['asc', 'desc']).default('desc'),
});

export type PaginationInput = z.infer<typeof paginationSchema>;
