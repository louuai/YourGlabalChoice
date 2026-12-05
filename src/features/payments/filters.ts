import type { PaymentFilters, PaymentStatus } from '@/lib/data/types';

/**
 * `notConfigured` is in the list because it is the most actionable state on
 * the screen — a case nobody has agreed a total for cannot take a payment at
 * all, and an admin needs to be able to pull exactly those up.
 */
export const paymentStatusOptions = [
  'all',
  'notConfigured',
  'unpaid',
  'partial',
  'paid',
] as const;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parsePaymentFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): PaymentFilters {
  const status = first(params.status);
  const pageRaw = Number.parseInt(first(params.page) ?? '1', 10);

  return {
    search: first(params.q)?.slice(0, 100),
    status: (paymentStatusOptions as readonly string[]).includes(status ?? '')
      ? (status as PaymentStatus | 'all')
      : 'all',
    agencyId: first(params.agency) ?? 'all',
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
    pageSize,
  };
}
