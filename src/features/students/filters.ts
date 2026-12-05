import type { ApplicationStage, StudentSource } from '@/types';
import type { StudentFilters } from '@/lib/data/types';

/**
 * URL search params are user input. Anything unrecognised falls back to 'all'
 * rather than reaching a repository, so a hand-edited query string cannot
 * produce an odd filter state or an out-of-range page.
 */
export const stageOptions = [
  'all',
  'lead',
  'documents_pending',
  'under_review',
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
  'rejected',
  'withdrawn',
] as const;

export const sourceOptions = ['all', 'direct', 'agency'] as const;

/**
 * The shortest term the LIVE header search will run a query for.
 *
 * One character matches most of the database and tells nobody anything; two is
 * where a name prefix starts to mean something. It lives here, beside the
 * other search rules, because both repository implementations enforce it and a
 * constant duplicated in two of them is a constant that eventually differs.
 *
 * The LIST screens deliberately have no minimum: typing one letter into a
 * filter you opened on purpose is a different act from typing into a box that
 * queries as you go.
 */
export const SEARCH_MIN_LENGTH = 2;

/** How many results the header dropdown asks for. Never a page of students. */
export const SEARCH_RESULT_LIMIT = 8;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

/**
 * Partner variant.
 *
 * Two parameters are dropped rather than parsed: `agency` and `source`. A
 * partner sees exactly one agency and only agency-sourced students, so those
 * controls would be a filter with one option and a filter with no effect.
 *
 * More to the point, `agencyId` is pinned to 'all' here instead of being read
 * from the URL. That is not what enforces isolation — the repository scope
 * does that, and `?agency=<other-agency>` would return an empty set regardless.
 * It is pinned so that the URL cannot express a question the partner is not
 * allowed to ask, which keeps the filter state honest.
 */
export function parsePartnerStudentFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): StudentFilters {
  const base = parseStudentFilters(params, pageSize);
  return { ...base, agencyId: 'all', source: 'all' };
}

export function parseStudentFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): StudentFilters {
  const stage = first(params.stage);
  const source = first(params.source);
  const pageRaw = Number.parseInt(first(params.page) ?? '1', 10);

  return {
    search: first(params.q)?.slice(0, 100),
    stage: (stageOptions as readonly string[]).includes(stage ?? '')
      ? (stage as ApplicationStage | 'all')
      : 'all',
    source: (sourceOptions as readonly string[]).includes(source ?? '')
      ? (source as StudentSource | 'all')
      : 'all',
    agencyId: first(params.agency) ?? 'all',
    page: Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1,
    pageSize,
  };
}
