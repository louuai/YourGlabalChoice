import type { ApplicationStage, DocumentKind, DocumentStatus, StudentSource } from '@/types';
import type { ApplicationFilters, DocumentFilters } from '@/lib/data/types';

/**
 * Search params are user input. Unrecognised values fall back to 'all' rather
 * than reaching a repository, so a hand-edited query string cannot produce an
 * odd filter state or an out-of-range page.
 */
export const stageOptions = [
  'all', 'lead', 'documents_pending', 'under_review', 'admitted',
  'letter_issued', 'visa_processing', 'arrived', 'rejected', 'withdrawn',
] as const;

export const sourceOptions = ['all', 'direct', 'agency'] as const;
export const documentStatusOptions = ['all', 'pending', 'approved', 'rejected'] as const;
export const documentKindOptions = [
  'all', 'passport', 'diploma', 'transcript', 'photo', 'medical_certificate', 'contract', 'other',
] as const;

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

const oneOf = <T extends string>(options: readonly string[], value: string | undefined, fallback: T) =>
  (options.includes(value ?? '') ? (value as T) : fallback);

const pageOf = (value: string | undefined) => {
  const n = Number.parseInt(value ?? '1', 10);
  return Number.isFinite(n) && n > 0 ? n : 1;
};

export function parseApplicationFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): ApplicationFilters {
  return {
    search: first(params.q)?.slice(0, 100),
    stage: oneOf<ApplicationStage | 'all'>(stageOptions, first(params.stage), 'all'),
    source: oneOf<StudentSource | 'all'>(sourceOptions, first(params.source), 'all'),
    agencyId: first(params.agency) ?? 'all',
    page: pageOf(first(params.page)),
    pageSize,
  };
}

/**
 * Partner variants.
 *
 * `agencyId` and `source` are pinned rather than read from the URL: a partner
 * has exactly one agency and sees only agency-sourced records, so those
 * parameters could only ever express a question they are not allowed to ask.
 *
 * This is not what enforces isolation. The repository scope does that, and
 * `?agency=<other-agency>` returns an empty set either way. Pinning keeps the
 * URL from carrying filter state that has no meaning for this role.
 */
export function parsePartnerApplicationFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): ApplicationFilters {
  return { ...parseApplicationFilters(params, pageSize), agencyId: 'all', source: 'all' };
}

export function parsePartnerDocumentFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): DocumentFilters {
  return { ...parseDocumentFilters(params, pageSize), agencyId: 'all' };
}

export function parseDocumentFilters(
  params: Record<string, string | string[] | undefined>,
  pageSize: number,
): DocumentFilters {
  return {
    search: first(params.q)?.slice(0, 100),
    status: oneOf<DocumentStatus | 'all'>(documentStatusOptions, first(params.status), 'all'),
    kind: oneOf<DocumentKind | 'all'>(documentKindOptions, first(params.kind), 'all'),
    agencyId: first(params.agency) ?? 'all',
    page: pageOf(first(params.page)),
    pageSize,
  };
}
