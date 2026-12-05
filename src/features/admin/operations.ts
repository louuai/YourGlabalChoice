import 'server-only';

import type { Repositories, RepositoryContext } from '@/lib/data/types';
import type { ApplicationStage, DocumentKind } from '@/types';

/**
 * THE OPERATIONS COMPOSITION LAYER
 *
 * The dashboard asks two questions no single entity can answer: "what is
 * waiting on me" and "what just changed". Both span students, applications,
 * documents and letters.
 *
 * WHY THIS IS NOT A REPOSITORY
 *
 * Nothing here reaches for data. Every function below takes results that the
 * existing repositories already returned and reshapes them. There is no query,
 * no fixture array, no second data-access path — so when Supabase replaces the
 * mock implementation, this file does not change at all.
 *
 * That also means scoping is inherited rather than reimplemented: the caller
 * passes a `RepositoryContext` to the repositories, those narrow the rows, and
 * whatever arrives here is already what the caller is allowed to see. A
 * partner running this composition would get their own agency's queue for
 * free, with no isolation logic duplicated in this file.
 *
 * A NOTE ON THE ACTIVITY FEED
 *
 * The schema has an `audit_logs` table, and a real activity stream should
 * eventually read from it — that is the only source that can say who did what
 * and when with authority. It is not populated yet, so the feed here is
 * DERIVED from the state of the records themselves: a document with
 * `status = approved` and a recent `updated_at` is reported as "approved
 * recently".
 *
 * That derivation is honest for development data but it is an inference, not
 * a recorded fact — it cannot name the actor, and it collapses repeated
 * changes into one. Replacing this with an `audit_logs` read is the correct
 * fix at integration, and `ActivityEvent` is shaped so that swap is local.
 */

/* -------------------------------------------------------------------------- */
/*  Priority queue                                                            */
/* -------------------------------------------------------------------------- */

/** Why an item is in the queue. Drives the icon, the label and the action. */
export type PriorityKind =
  | 'document_review'
  | 'document_rejected'
  | 'application_review'
  | 'letter_draft';

/**
 * Ordering weight. Lower sorts first.
 *
 * The order encodes what actually blocks a student's progress: an unreviewed
 * document blocks everything behind it, an application waiting on a decision
 * blocks the letter, a rejected document is waiting on the student rather than
 * on us, and a draft letter is the least urgent because admission is already
 * decided.
 */
const PRIORITY_WEIGHT: Record<PriorityKind, number> = {
  document_review: 0,
  application_review: 1,
  document_rejected: 2,
  letter_draft: 3,
};

export type PriorityItem = {
  id: string;
  kind: PriorityKind;
  studentId: string;
  studentName: string;
  /** Agency name, or null for a direct student. */
  agencyName: string | null;
  /** Document kind / application reference / letter reference — the subject. */
  subject: string | null;
  documentKind: DocumentKind | null;
  stage: ApplicationStage | null;
  /** ISO timestamp the item has been waiting since. */
  since: string;
  /** Where the action button goes. */
  href: string;
};

/**
 * Assembles the "needs attention now" queue from reads the caller has already
 * been granted. `limit` caps the rendered list, not the counts.
 */
export async function buildPriorityQueue(
  repos: Repositories,
  ctx: RepositoryContext,
  limit = 8,
): Promise<{ items: PriorityItem[]; total: number }> {
  const PAGE = { page: 1, pageSize: 50 };

  const [pendingDocs, rejectedDocs, reviewApps, draftLetters] = await Promise.all([
    repos.documents.list(ctx, { ...PAGE, status: 'pending' }),
    repos.documents.list(ctx, { ...PAGE, status: 'rejected' }),
    repos.applications.list(ctx, { ...PAGE, stage: 'under_review' }),
    repos.letters.list(ctx, { ...PAGE, status: 'draft' }),
  ]);

  const items: PriorityItem[] = [
    ...pendingDocs.items.map((d) => ({
      id: `doc-${d.id}`,
      kind: 'document_review' as const,
      studentId: d.student_id,
      studentName: d.student_name,
      agencyName: d.agency_name,
      subject: d.file_name,
      documentKind: d.kind,
      stage: null,
      since: d.created_at,
      href: `/admin/documents?status=pending`,
    })),
    ...rejectedDocs.items.map((d) => ({
      id: `docr-${d.id}`,
      kind: 'document_rejected' as const,
      studentId: d.student_id,
      studentName: d.student_name,
      agencyName: d.agency_name,
      subject: d.file_name,
      documentKind: d.kind,
      stage: null,
      since: d.updated_at,
      href: `/admin/documents?status=rejected`,
    })),
    ...reviewApps.items.map((a) => ({
      id: `app-${a.id}`,
      kind: 'application_review' as const,
      studentId: a.student_id,
      studentName: a.student_name,
      agencyName: a.agency_name,
      subject: a.reference,
      documentKind: null,
      stage: a.stage,
      since: a.submitted_at ?? a.updated_at,
      href: `/admin/applications/${a.id}`,
    })),
    ...draftLetters.items.map((l) => ({
      id: `let-${l.id}`,
      kind: 'letter_draft' as const,
      studentId: l.student_id,
      studentName: l.student_name,
      agencyName: l.agency_name,
      subject: l.reference,
      documentKind: null,
      stage: null,
      since: l.created_at,
      href: `/admin/letters/${l.id}`,
    })),
  ];

  // Kind first, then oldest-waiting — the thing that has been blocked longest
  // within the most urgent category surfaces at the top.
  items.sort(
    (a, b) =>
      PRIORITY_WEIGHT[a.kind] - PRIORITY_WEIGHT[b.kind] || a.since.localeCompare(b.since),
  );

  return { items: items.slice(0, limit), total: items.length };
}

/* -------------------------------------------------------------------------- */
/*  Activity feed                                                             */
/* -------------------------------------------------------------------------- */

export type ActivityKind =
  | 'document_approved'
  | 'document_rejected'
  | 'letter_issued'
  | 'stage_changed'
  | 'student_added';

export type ActivityEvent = {
  id: string;
  kind: ActivityKind;
  studentId: string;
  studentName: string;
  /** Document name, letter reference, agency name — the secondary line. */
  detail: string | null;
  stage: ApplicationStage | null;
  /** Present only for a rejection, where the reason is the point. */
  reason: string | null;
  at: string;
  href: string;
};

/**
 * Merges several already-scoped reads into one reverse-chronological stream.
 *
 * See the file header on why this is derived rather than read from an audit
 * log, and what changes at integration.
 */
export async function buildActivityFeed(
  repos: Repositories,
  ctx: RepositoryContext,
  limit = 8,
): Promise<ActivityEvent[]> {
  const PAGE = { page: 1, pageSize: 30 };

  const [reviewedDocs, letters, events, students] = await Promise.all([
    repos.documents.list(ctx, PAGE),
    repos.letters.list(ctx, { ...PAGE, status: 'issued' }),
    repos.applications.recentEvents(ctx, 20),
    repos.students.recent(ctx, 10),
  ]);

  const documentEvents: ActivityEvent[] = reviewedDocs.items
    // A pending document has not been acted on, so it is not activity.
    .filter((d) => d.status !== 'pending')
    .map((d) => ({
      id: `doc-${d.id}`,
      kind: (d.status === 'approved' ? 'document_approved' : 'document_rejected') as ActivityKind,
      studentId: d.student_id,
      studentName: d.student_name,
      detail: d.file_name,
      stage: null,
      reason: d.status === 'rejected' ? d.rejection_reason : null,
      at: d.updated_at,
      href: `/admin/students/${d.student_id}`,
    }));

  const letterEvents: ActivityEvent[] = letters.items
    .filter((l) => l.issued_at !== null)
    .map((l) => ({
      id: `let-${l.id}`,
      kind: 'letter_issued' as const,
      studentId: l.student_id,
      studentName: l.student_name,
      detail: l.reference,
      stage: null,
      reason: null,
      at: l.issued_at!,
      href: `/admin/letters/${l.id}`,
    }));

  const stageEvents: ActivityEvent[] = events.map((e) => ({
    id: `evt-${e.id}`,
    kind: 'stage_changed' as const,
    studentId: e.student_id,
    studentName: e.student_name,
    detail: e.application_reference,
    stage: e.stage,
    reason: null,
    at: e.created_at,
    href: `/admin/students/${e.student_id}`,
  }));

  const studentEvents: ActivityEvent[] = students.map((s) => ({
    id: `stu-${s.id}`,
    kind: 'student_added' as const,
    studentId: s.id,
    studentName: s.full_name,
    detail: s.agency_name,
    stage: null,
    reason: null,
    at: s.created_at,
    href: `/admin/students/${s.id}`,
  }));

  return [...documentEvents, ...letterEvents, ...stageEvents, ...studentEvents]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}
