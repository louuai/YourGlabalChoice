import 'server-only';

import { mockSingleton } from './store';
import { MOCK_AGENCIES, MOCK_APPLICATIONS, MOCK_PROFILES, MOCK_STUDENTS } from './fixtures';
import type { AppNotification } from '../types';
import type { ApplicationStage, NotificationType } from '@/types';

/**
 * THE TRIGGERS, IN TYPESCRIPT
 * ===========================
 *
 * In production every notification is written by a PostgreSQL trigger, inside
 * the transaction that made the fact true (see
 * `supabase/migrations/20262301000000_notifications.sql`). The mock has no
 * triggers, so this module is what keeps the two implementations answering the
 * same question — the same six events, the same audiences, the same dedupe
 * keys, the same deliberate silences.
 *
 * IT IS NOT A SECOND SET OF RULES. Every function here mirrors one SQL
 * function by name, and the tests assert the outcomes rather than the
 * mechanism, so a rule that drifts on one side fails on both.
 *
 * WHAT IS DELIBERATELY NOT NOTIFIED, in both implementations:
 *   · the documents that arrive WITH an application — the submission already
 *     announced them, and three more lines would say the same thing;
 *   · a direct student — there is no student login to read one;
 *   · every internal admin step a partner cannot act on;
 *   · anything about a payment.
 */

/** Rows, in insertion order. The repository sorts on read. */
export const MOCK_NOTIFICATIONS: AppNotification[] & { __rows?: never } = mockSingleton(
  'mock_notifications',
  () => [] as AppNotification[],
);

/**
 * Which notification belongs to whom.
 *
 * The recipient is NOT part of `AppNotification` — a caller reading their own
 * notifications has no business learning that the same event also went to
 * three colleagues. It is kept beside the row, exactly as `recipient_id` is a
 * column the projection does not select.
 */
const RECIPIENTS: Map<string, string> = mockSingleton(
  'mock_notification_recipients',
  () => new Map<string, string>(),
);

/** Reproduces the unique index on (recipient_id, dedupe_key). */
const DEDUPE: Set<string> = mockSingleton('mock_notification_dedupe', () => new Set<string>());

export function recipientOf(notificationId: string): string | null {
  return RECIPIENTS.get(notificationId) ?? null;
}

let sequence = 0;

function insert(
  recipientId: string,
  type: NotificationType,
  payload: Record<string, string | null>,
  studentId: string | null,
  applicationId: string | null,
  dedupeKey: string,
): void {
  const fingerprint = `${recipientId}::${dedupeKey}`;
  // `on conflict (recipient_id, dedupe_key) do nothing`.
  if (DEDUPE.has(fingerprint)) return;
  DEDUPE.add(fingerprint);

  sequence += 1;
  const id = `notification-${Date.now()}-${sequence}`;
  RECIPIENTS.set(id, recipientId);
  MOCK_NOTIFICATIONS.push({
    id,
    type,
    payload,
    studentId,
    applicationId,
    readAt: null,
    // Strictly increasing, so "newest first" is deterministic even when two
    // events land in the same millisecond — which they do in tests.
    createdAt: new Date(Date.now() + sequence).toISOString(),
  });
}

/** `notify_admins()`. The audience is a role, never an argument. */
function notifyAdmins(
  type: NotificationType,
  payload: Record<string, string | null>,
  studentId: string | null,
  applicationId: string | null,
  dedupeKey: string,
): void {
  for (const profile of MOCK_PROFILES) {
    if (profile.role !== 'admin') continue;
    insert(profile.id, type, payload, studentId, applicationId, dedupeKey);
  }
}

/**
 * `notify_agency()`. Every partner user of that agency, WHATEVER ITS STATUS —
 * a suspended agency still has to be able to read that it was suspended.
 */
function notifyAgency(
  agencyId: string | null,
  type: NotificationType,
  payload: Record<string, string | null>,
  studentId: string | null,
  applicationId: string | null,
  dedupeKey: string,
): void {
  if (!agencyId) return;
  for (const profile of MOCK_PROFILES) {
    if (profile.role !== 'partner' || profile.agency_id !== agencyId) continue;
    insert(profile.id, type, payload, studentId, applicationId, dedupeKey);
  }
}

/* -------------------------------------------------------------------------- */
/*  The five triggers                                                         */
/* -------------------------------------------------------------------------- */

/** `applications_notify_submitted` — both intake paths end here. */
export function onApplicationSubmitted(applicationId: string): void {
  const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
  if (!application) return;
  const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
  if (!student) return;

  notifyAdmins(
    'application_submitted',
    {
      studentName: student.full_name,
      reference: application.reference,
      source: student.source,
      agencyName: MOCK_AGENCIES.find((a) => a.id === student.agency_id)?.name ?? null,
    },
    student.id,
    application.id,
    `application_submitted:${application.id}`,
  );
}

/**
 * `documents_notify_uploaded` — a document added to an ALREADY OPEN case.
 *
 * The SQL version tells the two apart by comparing `created_at`, which is the
 * transaction timestamp and is therefore identical for a document written in
 * the same transaction as its application. The mock has no transactions, so
 * the caller says which it is: `createSubmission` never calls this, and
 * `documents.upload` always does.
 */
export function onDocumentUploaded(input: {
  documentId: string;
  studentId: string;
  applicationId: string | null;
  kind: string;
}): void {
  const student = MOCK_STUDENTS.find((s) => s.id === input.studentId);
  if (!student || !input.applicationId) return;
  const application = MOCK_APPLICATIONS.find((a) => a.id === input.applicationId);

  notifyAdmins(
    'document_uploaded',
    {
      studentName: student.full_name,
      reference: application?.reference ?? null,
      documentKind: input.kind,
    },
    student.id,
    input.applicationId,
    `document_uploaded:${input.documentId}`,
  );
}

/** `documents_notify_reviewed` — the decision, and why, to the agency. */
export function onDocumentReviewed(input: {
  documentId: string;
  studentId: string;
  applicationId: string | null;
  kind: string;
  status: 'approved' | 'rejected';
  rejectionReason: string | null;
}): void {
  const student = MOCK_STUDENTS.find((s) => s.id === input.studentId);
  // A direct student has no agency, and this product has no student login.
  if (!student?.agency_id) return;

  notifyAgency(
    student.agency_id,
    input.status === 'approved' ? 'document_approved' : 'document_rejected',
    {
      studentName: student.full_name,
      documentKind: input.kind,
      reason: input.rejectionReason,
    },
    student.id,
    input.applicationId,
    `document_reviewed:${input.documentId}:${input.status}`,
  );
}

/** The six stages worth announcing. Mirrors the `in` list in the SQL trigger. */
const MILESTONES: readonly ApplicationStage[] = [
  'admitted',
  'letter_issued',
  'visa_processing',
  'arrived',
  'rejected',
  'withdrawn',
];

/** `applications_notify_stage` — a milestone, never every step. */
export function onApplicationStage(applicationId: string, stage: ApplicationStage): void {
  if (!MILESTONES.includes(stage)) return;

  const application = MOCK_APPLICATIONS.find((a) => a.id === applicationId);
  if (!application) return;
  const student = MOCK_STUDENTS.find((s) => s.id === application.student_id);
  if (!student?.agency_id) return;

  notifyAgency(
    student.agency_id,
    'application_stage_changed',
    {
      studentName: student.full_name,
      reference: application.reference,
      stage,
    },
    student.id,
    application.id,
    `stage:${application.id}:${stage}`,
  );
}

/** `agencies_notify_status` — readable by a suspended agency, by design. */
export function onAgencyStatus(agencyId: string, status: string, agencyName: string): void {
  notifyAgency(
    agencyId,
    'agency_status_changed',
    { agencyName, status },
    null,
    null,
    `agency_status:${agencyId}:${status}`,
  );
}
