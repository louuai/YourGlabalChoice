import type { AgencyFilters, AgencySort } from '@/lib/data/types';
import type { AgencyStatus } from '@/types';

/**
 * URL search params are user input.
 *
 * Anything unrecognised falls back to 'all' rather than reaching a repository,
 * so a hand-edited query string cannot produce an odd filter state or an
 * out-of-range page. The same rule the student and application filters follow.
 *
 * NOTE ON `country`: unlike status and sort, it cannot be validated against a
 * fixed list — the set of countries is whatever the catalogue contains. It is
 * length-capped and passed through as an equality filter, which is safe: an
 * unknown value simply matches nothing.
 */
export const agencyStatusOptions = ['all', 'pending', 'active', 'suspended'] as const;

export const agencySortOptions = ['name', 'newest', 'students'] as const;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export function parseAgencyFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): AgencyFilters {
  const status = first(params.status);
  const sort = first(params.sort);
  const country = first(params.country);
  const pageRaw = Number.parseInt(first(params.page) ?? '1', 10);

  return {
    search: first(params.q)?.slice(0, 100),
    status: (agencyStatusOptions as readonly string[]).includes(status ?? '')
      ? (status as AgencyStatus | 'all')
      : 'all',
    country: country && country !== 'all' ? country.slice(0, 2).toUpperCase() : 'all',
    sort: (agencySortOptions as readonly string[]).includes(sort ?? '')
      ? (sort as AgencySort)
      : 'name',
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
    pageSize,
  };
}
