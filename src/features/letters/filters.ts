import type { LetterStatus } from '@/types';
import type { LetterFilters } from '@/lib/data/types';

export const letterStatusOptions = ['all', 'draft', 'issued', 'revoked'] as const;

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export function parseLetterFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): LetterFilters {
  const status = first(params.status);
  const pageRaw = Number.parseInt(first(params.page) ?? '1', 10);

  return {
    search: first(params.q)?.slice(0, 100),
    status: (letterStatusOptions as readonly string[]).includes(status ?? '')
      ? (status as LetterStatus | 'all')
      : 'all',
    agencyId: first(params.agency) ?? 'all',
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
    pageSize,
  };
}
