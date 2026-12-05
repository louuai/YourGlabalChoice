import type { AdmissionLetter, ApplicationEvent, StoredDocument } from '@/types';
import type { ApplicationStage } from '@/types';

/**
 * ONE STUDENT'S JOURNEY, IN ORDER
 *
 * Merges the three record sets the detail page has already fetched into a
 * single chronological story. A pure function over data the caller supplies —
 * no repository call, so scoping is inherited and there is nothing here to
 * keep in step at Supabase integration.
 *
 * ON ACTORS — READ BEFORE ADDING NAMES
 *
 * These entries are DERIVED from record state, not read from an audit log. A
 * document with `status = approved` tells us it was approved; it does not tell
 * us by whom, and `reviewed_by` holds an id we would have to resolve against a
 * profile the timeline has no business fetching.
 *
 * So every entry is phrased in the passive: "Document approved", never
 * "Louai approved this document". That is not a stylistic preference — naming
 * an actor we have not verified would be fabricating an audit trail, and an
 * audit trail that is wrong is worse than one that is absent.
 *
 * The schema has `audit_logs`. When it is populated, this composition can be
 * replaced by a read from it and entries can become actor-aware. `TimelineItem`
 * already carries an optional `actor` for that day; nothing sets it today.
 *
 * ON DERIVED TIMESTAMPS
 *
 * A document's `updated_at` is when it was last touched, which for an approved
 * or rejected document is when the decision landed. For a pending one it is
 * meaningless as a decision time, so pending documents contribute only their
 * upload entry.
 */
export type TimelineKind =
  | 'stage_changed'
  | 'document_uploaded'
  | 'document_approved'
  | 'document_rejected'
  | 'letter_prepared'
  | 'letter_issued'
  | 'letter_revoked';

export type TimelineItem = {
  id: string;
  kind: TimelineKind;
  at: string;
  /** Stage name for a stage change, file name for a document, reference for a letter. */
  subject: string | null;
  stage: ApplicationStage | null;
  reason: string | null;
  /** Always null today. Reserved for when audit_logs is connected. */
  actor: null;
};

export function buildCaseTimeline({
  events,
  documents,
  letters,
}: {
  events: ApplicationEvent[];
  documents: StoredDocument[];
  letters: AdmissionLetter[];
}): TimelineItem[] {
  const items: TimelineItem[] = [];

  for (const event of events) {
    items.push({
      id: `evt-${event.id}`,
      kind: 'stage_changed',
      at: event.created_at,
      subject: null,
      stage: event.stage,
      reason: null,
      actor: null,
    });
  }

  for (const document of documents) {
    items.push({
      id: `doc-up-${document.id}`,
      kind: 'document_uploaded',
      at: document.created_at,
      subject: document.file_name,
      stage: null,
      reason: null,
      actor: null,
    });

    // Only a settled document has a decision to report, and only then does
    // `updated_at` stand for the moment that decision was made.
    if (document.status === 'approved' || document.status === 'rejected') {
      items.push({
        id: `doc-dec-${document.id}`,
        kind: document.status === 'approved' ? 'document_approved' : 'document_rejected',
        at: document.updated_at,
        subject: document.file_name,
        stage: null,
        reason: document.status === 'rejected' ? document.rejection_reason : null,
        actor: null,
      });
    }
  }

  for (const letter of letters) {
    items.push({
      id: `let-new-${letter.id}`,
      kind: 'letter_prepared',
      at: letter.created_at,
      subject: letter.reference,
      stage: null,
      reason: null,
      actor: null,
    });

    if (letter.issued_at) {
      items.push({
        id: `let-iss-${letter.id}`,
        kind: 'letter_issued',
        at: letter.issued_at,
        subject: letter.reference,
        stage: null,
        reason: null,
        actor: null,
      });
    }

    if (letter.revoked_at) {
      items.push({
        id: `let-rev-${letter.id}`,
        kind: 'letter_revoked',
        at: letter.revoked_at,
        subject: letter.reference,
        stage: null,
        reason: null,
        actor: null,
      });
    }
  }

  // Newest first. Ties break on `id`, which is stable across renders — without
  // that, two events sharing a timestamp would swap places between requests
  // and the list would appear to shuffle on refresh.
  return items.sort((a, b) => b.at.localeCompare(a.at) || a.id.localeCompare(b.id));
}
