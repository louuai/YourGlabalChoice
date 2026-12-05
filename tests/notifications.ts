/**
 * NOTIFICATIONS — EXECUTABLE PROOF
 * ================================
 *
 * A notification is a message addressed to a person, and the two ways to get
 * it wrong are both silent: sending it to the wrong person, and not sending it
 * at all. Neither throws. Every one of them has an assertion here.
 *
 * WHAT THIS SUITE PROVES ABOUT THE MOCK, AND WHAT IT DOES NOT
 *
 * In production every row is written by a PostgreSQL trigger inside the
 * transaction that made the fact true. The mock reproduces those triggers in
 * TypeScript (`lib/data/mock/notifications.ts`) so that local runs and every
 * other suite behave the same way. This asserts the OUTCOMES — who got what,
 * and who did not — so a rule that drifts on either side fails here.
 * `supabase/tests/70_notifications.sql` runs the same properties through the
 * real triggers and the real policies.
 *
 * Run:  npx tsx tests/notifications.ts
 */
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_AGENCIES,
  MOCK_APPLICATIONS,
  MOCK_DOCUMENTS,
  MOCK_PROFILES,
  MOCK_PROGRAMS,
  MOCK_STUDENTS,
} from '@/lib/data/mock/fixtures';
import type { ApplicationSubmission, RepositoryContext } from '@/lib/data/types';

let passed = 0;
let failed = 0;

function check(name: string, condition: boolean, detail = '') {
  if (condition) {
    passed += 1;
    console.log(`  PASS  ${name}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

function section(title: string) {
  console.log(`\n${title}`);
}

const ADMIN = MOCK_PROFILES.find((p) => p.role === 'admin')!;
const AGENCY_A = MOCK_AGENCIES[0]!;
const AGENCY_B = MOCK_AGENCIES[1]!;
const PARTNER_A = MOCK_PROFILES.find((p) => p.role === 'partner' && p.agency_id === AGENCY_A.id)!;
const PARTNER_A2 = MOCK_PROFILES.filter(
  (p) => p.role === 'partner' && p.agency_id === AGENCY_A.id,
)[1]!;
const PARTNER_B = MOCK_PROFILES.find((p) => p.role === 'partner' && p.agency_id === AGENCY_B.id)!;

const admin: RepositoryContext = { role: 'admin', agencyId: null, userId: ADMIN.id };
const partnerA: RepositoryContext = { role: 'partner', agencyId: AGENCY_A.id, userId: PARTNER_A.id };
const partnerA2: RepositoryContext = {
  role: 'partner',
  agencyId: AGENCY_A.id,
  userId: PARTNER_A2.id,
};
const partnerB: RepositoryContext = { role: 'partner', agencyId: AGENCY_B.id, userId: PARTNER_B.id };

const PROGRAM = MOCK_PROGRAMS.find((p) => p.is_active)!;
const PDF = 'application/pdf';
const bytes = (size = 1024) => new Uint8Array(size);

let sequence = 0;
function submission(): ApplicationSubmission {
  sequence += 1;
  return {
    fullName: `Notify Student ${sequence}`,
    email: `notify.${sequence}.${Date.now()}@example.test`,
    phone: '+21650000000',
    nationality: 'TN',
    city: 'Tunis',
    dateOfBirth: '2004-05-01',
    passportNumber: `NT${String(200000 + sequence)}`,
    educationBackground: 'first_year',
    programId: PROGRAM.id,
    documents: [
      { kind: 'passport', fileName: 'p.pdf', mimeType: PDF, sizeBytes: 1024, bytes: bytes() },
      { kind: 'photo', fileName: 'ph.pdf', mimeType: PDF, sizeBytes: 1024, bytes: bytes() },
      { kind: 'diploma', fileName: 'd.pdf', mimeType: PDF, sizeBytes: 1024, bytes: bytes() },
    ],
  };
}

/** Everything currently addressed to one caller. The feed, unbounded enough. */
async function feed(ctx: RepositoryContext) {
  return mockRepositories.notifications.list(ctx, 500);
}

async function run() {
  const repos = mockRepositories;

  /* ====================================================================== */
  section('1 · A submission reaches the admins, and nobody else');
  /* ====================================================================== */

  const adminBefore = (await feed(admin)).length;
  const partnerBefore = (await feed(partnerA)).length;

  const direct = await repos.applications.submitApplication(submission());
  check('the public intake succeeds', direct.ok, !direct.ok ? direct.error : '');

  const adminAfter = await feed(admin);
  check('the admin is notified', adminAfter.length === adminBefore + 1,
    `${adminBefore} -> ${adminAfter.length}`);

  const submitted = adminAfter[0]!;
  check('and the notification says what it is',
    submitted.type === 'application_submitted', submitted.type);
  check('it names the student', typeof submitted.payload.studentName === 'string');
  check('it carries the reference the admin will quote',
    direct.ok && submitted.payload.reference === direct.reference,
    String(submitted.payload.reference));
  check('it links to the student', submitted.studentId !== null);
  check('and it arrives unread', submitted.readAt === null);
  check("a direct applicant's submission notifies no partner",
    (await feed(partnerA)).length === partnerBefore);

  const agencySubmission = await repos.applications.submitForAgency(partnerA, submission());
  check('the agency intake succeeds', agencySubmission.ok,
    !agencySubmission.ok ? agencySubmission.error : '');
  const afterAgency = await feed(admin);
  check('it notifies the admin too', afterAgency.length === adminAfter.length + 1);
  check('and names the agency that filed it',
    afterAgency[0]!.payload.agencyName === AGENCY_A.name, String(afterAgency[0]!.payload.agencyName));
  check('the agency is NOT notified of its own submission',
    (await feed(partnerA)).length === partnerBefore);

  if (!agencySubmission.ok) {
    console.log('\nCannot continue: the agency submission failed.');
    process.exit(1);
  }

  /* ---------------------------------------------------------------------- */
  section('2 · The documents that arrive WITH an application say nothing extra');
  /* ---------------------------------------------------------------------- */

  const uploadedTypes = (await feed(admin)).filter((n) => n.type === 'document_uploaded');
  check('three intake documents produced no upload notifications',
    uploadedTypes.every((n) => n.studentId !== agencySubmission.studentId),
    `${uploadedTypes.length} upload notifications exist in total`);

  const beforeUpload = (await feed(admin)).length;
  const upload = await repos.documents.upload(partnerA, {
    studentId: agencySubmission.studentId,
    kind: 'transcript',
    fileName: 'transcript.pdf',
    mimeType: PDF,
    sizeBytes: 2048,
    bytes: bytes(2048),
  });
  check('a later upload succeeds', upload.ok, upload.error ?? '');

  const afterUpload = await feed(admin);
  check('and THAT one notifies the admin', afterUpload.length === beforeUpload + 1,
    `${beforeUpload} -> ${afterUpload.length}`);
  check('with the document kind', afterUpload[0]!.payload.documentKind === 'transcript',
    String(afterUpload[0]!.payload.documentKind));
  check('the partner is not told about their own upload',
    !(await feed(partnerA)).some((n) => n.type === 'document_uploaded'));

  /* ---------------------------------------------------------------------- */
  section('3 · A review reaches the agency that supplied the document');
  /* ---------------------------------------------------------------------- */

  const partnerBeforeReview = (await feed(partnerA)).length;

  const rejection = await repos.documents.review(
    admin,
    upload.id!,
    { status: 'rejected', rejectionReason: 'The top edge is cut off — please re-scan.' },
    ADMIN.id,
  );
  check('the admin can reject', rejection.ok, rejection.error ?? '');

  const partnerFeed = await feed(partnerA);
  check('the agency is notified', partnerFeed.length === partnerBeforeReview + 1,
    `${partnerBeforeReview} -> ${partnerFeed.length}`);
  const rejected = partnerFeed[0]!;
  check('and it is a rejection', rejected.type === 'document_rejected', rejected.type);
  check('carrying the reason — an agency told only "rejected" re-uploads the same scan',
    (rejected.payload.reason ?? '').length > 0);
  check('and the student it belongs to', rejected.studentId === agencySubmission.studentId);

  check('EVERY user of that agency is told, not just one',
    (await feed(partnerA2)).some((n) => n.type === 'document_rejected'));
  check('and no user of another agency is',
    !(await feed(partnerB)).some((n) => n.studentId === agencySubmission.studentId));

  const approval = await repos.documents.review(
    admin,
    upload.id!,
    { status: 'approved' },
    ADMIN.id,
  );
  check('the replacement decision also notifies', approval.ok);
  check('as a distinct, non-duplicate event',
    (await feed(partnerA))[0]!.type === 'document_approved');

  /* ---------------------------------------------------------------------- */
  section('4 · Milestones, and the silences between them');
  /* ---------------------------------------------------------------------- */

  const caseId = agencySubmission.applicationId;
  const beforeStage = (await feed(partnerA)).length;

  await repos.applications.advanceStage(admin, caseId, 'under_review', ADMIN.id);
  check('moving a case into review notifies nobody — it is not news',
    (await feed(partnerA)).length === beforeStage,
    `${beforeStage} -> ${(await feed(partnerA)).length}`);

  const application = MOCK_APPLICATIONS.find((a) => a.id === caseId)!;
  application.stage = 'admitted';
  const { onApplicationStage } = await import('@/lib/data/mock/notifications');
  onApplicationStage(caseId, 'admitted');

  const afterAdmit = await feed(partnerA);
  check('an admission does', afterAdmit.length === beforeStage + 1);
  check('and says which milestone', afterAdmit[0]!.payload.stage === 'admitted',
    String(afterAdmit[0]!.payload.stage));

  // Same fact announced twice — a retried action, a re-saved row.
  onApplicationStage(caseId, 'admitted');
  check('announcing the same milestone twice creates ONE notification',
    (await feed(partnerA)).length === beforeStage + 1,
    `${(await feed(partnerA)).length}`);

  /* ---------------------------------------------------------------------- */
  section('5 · Agency status — readable by the agency it happened to');
  /* ---------------------------------------------------------------------- */

  const suspendedAgency = MOCK_AGENCIES.find((a) => a.status !== 'active')!;
  const suspendedUser = MOCK_PROFILES.find(
    (p) => p.role === 'partner' && p.agency_id === suspendedAgency.id,
  )!;
  const suspendedCtx: RepositoryContext = {
    role: 'partner',
    agencyId: suspendedAgency.id,
    userId: suspendedUser.id,
  };

  const activation = await repos.partners.setStatus(admin, suspendedAgency.id, 'active');
  check('an admin can activate an agency', activation.ok, activation.error ?? '');
  const activated = await feed(suspendedCtx);
  check('its users are told', activated.some((n) => n.type === 'agency_status_changed'));
  check('and the status is in the payload',
    activated[0]!.payload.status === 'active', String(activated[0]!.payload.status));

  const suspension = await repos.partners.setStatus(admin, suspendedAgency.id, 'suspended');
  check('and an admin can suspend it again', suspension.ok, suspension.error ?? '');

  /**
   * THE ONE THAT MATTERS. A suspended agency reads nothing else in this
   * product — no students, no documents, no applications. Its notifications
   * are addressed to the PERSON, not gated on the agency's status, which is
   * the only reason "you have been suspended" is a message they can see.
   */
  const afterSuspension = await feed(suspendedCtx);
  check('a SUSPENDED agency can still read its own notifications',
    afterSuspension.some(
      (n) => n.type === 'agency_status_changed' && n.payload.status === 'suspended',
    ));
  check('while reading no students at all',
    (await repos.students.list(suspendedCtx, { page: 1, pageSize: 50 })).items.length === 0);

  /* ---------------------------------------------------------------------- */
  section('6 · Isolation, stated as refusals');
  /* ---------------------------------------------------------------------- */

  const adminFeed = await feed(admin);
  const partnerAFeed = await feed(partnerA);
  const partnerBFeed = await feed(partnerB);

  const adminIds = new Set(adminFeed.map((n) => n.id));
  const aIds = new Set(partnerAFeed.map((n) => n.id));
  const bIds = new Set(partnerBFeed.map((n) => n.id));

  check('a partner reads none of the admin notifications',
    [...aIds].every((id) => !adminIds.has(id)));
  check('an admin reads none of the partner notifications',
    [...adminIds].every((id) => !aIds.has(id)));
  check('one agency reads none of another agency’s',
    [...aIds].every((id) => !bIds.has(id)));
  check('and a context with no user id reads nothing',
    (await feed({ role: 'admin', agencyId: null })).length === 0);

  /* ---------------------------------------------------------------------- */
  section('7 · Read state is personal');
  /* ---------------------------------------------------------------------- */

  const unreadA = await repos.notifications.unreadCount(partnerA);
  check('the partner has unread notifications', unreadA > 0, String(unreadA));

  const target = partnerAFeed.find((n) => n.readAt === null)!;
  await repos.notifications.markRead(partnerA, target.id);
  check('marking one read lowers their count',
    (await repos.notifications.unreadCount(partnerA)) === unreadA - 1);
  check('and it is not read for their colleague',
    (await feed(partnerA2)).some((n) => n.readAt === null));

  const stolen = adminFeed.find((n) => n.readAt === null)!;
  const unreadAdminBefore = await repos.notifications.unreadCount(admin);
  const theft = await repos.notifications.markRead(partnerA, stolen.id);
  check('marking somebody else’s read reports success — it must not confirm it exists',
    theft.ok);
  check('and changes nothing',
    (await repos.notifications.unreadCount(admin)) === unreadAdminBefore,
    `${unreadAdminBefore} -> ${await repos.notifications.unreadCount(admin)}`);

  await repos.notifications.markAllRead(partnerA);
  check('mark-all clears their count', (await repos.notifications.unreadCount(partnerA)) === 0);
  check('and leaves the admin’s alone',
    (await repos.notifications.unreadCount(admin)) === unreadAdminBefore);
  check('and their colleague’s alone',
    (await repos.notifications.unreadCount(partnerA2)) > 0);

  /* ---------------------------------------------------------------------- */
  section('8 · The feed is bounded and ordered');
  /* ---------------------------------------------------------------------- */

  const short = await repos.notifications.list(admin, 3);
  check('a limit is a limit', short.length <= 3, String(short.length));

  const ordered = await repos.notifications.list(admin, 50);
  const sorted = [...ordered].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  check('newest first', JSON.stringify(ordered) === JSON.stringify(sorted));

  check('no notification carries a recipient — a reader learns nothing about who else got it',
    ordered.every((n) => !('recipientId' in n) && !('recipient_id' in n)));

  void MOCK_STUDENTS;
  void MOCK_DOCUMENTS;

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed === 0 ? 0 : 1);
}

run().catch((error) => {
  console.error(error);
  process.exit(1);
});
