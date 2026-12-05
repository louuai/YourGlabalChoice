/**
 * AGENCY ISOLATION — EXECUTABLE PROOF
 *
 * Runs the real mock repositories under five contexts (admin, two active
 * partners, a non-active agency, and a partner with no agency) and asserts
 * that no record ever crosses an agency boundary.
 *
 * WHY THIS EXISTS
 *
 * Agency isolation is the single requirement where being wrong is expensive:
 * one leaked row is another agency's commercial pipeline. Reading the code and
 * concluding it looks right is not evidence. Every assertion below is the
 * result of an actual repository call.
 *
 * It complements `supabase/tests/10_security_matrix.sql` rather than replacing
 * it. That suite proves PostgreSQL RLS refuses these reads at the database.
 * This one proves the mock layer standing in for it while Supabase is absent
 * does not leak either — and that the two agree, so swapping the repository
 * implementation later cannot quietly widen access.
 *
 * HOW TO RUN
 *
 *   npx tsx tests/agency-isolation.ts
 *
 * (`tsx` handles the `@/` path alias and strips types. If it is not installed:
 * `npm i -D tsx`.) Exits non-zero on any failure, so it drops straight into CI.
 */
import { mockRepositories } from '@/lib/data/mock/repositories';
import {
  MOCK_AGENCIES,
  MOCK_STUDENTS,
  MOCK_APPLICATIONS,
  MOCK_DOCUMENTS,
} from '@/lib/data/mock/fixtures';
import type { RepositoryContext } from '@/lib/data/types';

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

const AGENCY_A = MOCK_AGENCIES[0]!;
const AGENCY_B = MOCK_AGENCIES[1]!;
const AGENCY_PENDING = MOCK_AGENCIES[2]!;

const admin: RepositoryContext = { role: 'admin', agencyId: null };
const partnerA: RepositoryContext = { role: 'partner', agencyId: AGENCY_A.id };
const partnerB: RepositoryContext = { role: 'partner', agencyId: AGENCY_B.id };
const partnerPending: RepositoryContext = { role: 'partner', agencyId: AGENCY_PENDING.id };
const partnerNoAgency: RepositoryContext = { role: 'partner', agencyId: null };

/** Large enough to defeat pagination — a leak must not hide on page 2. */
const BIG = { page: 1, pageSize: 1000 };

async function main() {
  const repos = mockRepositories;

  /* ---- fixture preconditions ------------------------------------------ */

  const directStudents = MOCK_STUDENTS.filter((s) => s.agency_id === null);
  const aStudents = MOCK_STUDENTS.filter((s) => s.agency_id === AGENCY_A.id);
  const bStudents = MOCK_STUDENTS.filter((s) => s.agency_id === AGENCY_B.id);

  console.log('\nFixture shape');
  console.log(
    `  agency A=${aStudents.length}  agency B=${bStudents.length}  direct=${directStudents.length}  total=${MOCK_STUDENTS.length}`,
  );
  check('Fixtures contain Agency A students', aStudents.length > 0);
  check('Fixtures contain Agency B students', bStudents.length > 0);
  check('Fixtures contain direct students', directStudents.length > 0);
  check(
    'Agency A and B are both active',
    AGENCY_A.status === 'active' && AGENCY_B.status === 'active',
  );
  check('A third agency is non-active', AGENCY_PENDING.status !== 'active');

  /* ---- students -------------------------------------------------------- */

  console.log('\nStudents');
  const aList = await repos.students.list(partnerA, BIG);
  const bList = await repos.students.list(partnerB, BIG);
  const adminList = await repos.students.list(admin, BIG);

  check(
    'Partner A receives only Agency A students',
    aList.items.every((s) => s.agency_id === AGENCY_A.id),
    `saw ${[...new Set(aList.items.map((s) => s.agency_id))].join(',')}`,
  );
  check('Partner A count matches Agency A fixtures', aList.total === aStudents.length);
  check(
    'Partner A receives no direct students',
    aList.items.every((s) => s.agency_id !== null && s.source !== 'direct'),
  );
  check(
    'Partner B receives only Agency B students',
    bList.items.every((s) => s.agency_id === AGENCY_B.id),
  );
  check(
    'A and B student sets are disjoint',
    aList.items.every((s) => !bList.items.some((o) => o.id === s.id)),
  );
  check('Admin sees every student', adminList.total === MOCK_STUDENTS.length);
  check(
    'passport_number is absent from every list row',
    aList.items.every((s) => !('passport_number' in s)) &&
      adminList.items.every((s) => !('passport_number' in s)),
  );

  /* ---- forged filters -------------------------------------------------- */

  // A partner controls the query string. Asking for another agency by filter
  // must return nothing rather than widening the scope.
  console.log('\nForged input');
  const forgedAgency = await repos.students.list(partnerA, { ...BIG, agencyId: AGENCY_B.id });
  check(
    'Partner A asking for Agency B by filter gets nothing',
    forgedAgency.total === 0,
    `got ${forgedAgency.total}`,
  );
  const forgedSource = await repos.students.list(partnerA, { ...BIG, source: 'direct' });
  check('Partner A filtering for direct students gets nothing', forgedSource.total === 0);

  /* ---- direct id access ------------------------------------------------ */

  // Guessing an id must be indistinguishable from guessing a nonexistent one.
  console.log('\nDirect id access');
  const bStudent = bStudents[0]!;
  const directStudent = directStudents[0]!;

  check(
    'Partner A cannot getById an Agency B student',
    (await repos.students.getById(partnerA, bStudent.id)) === null,
  );
  check(
    'Partner A cannot getById a direct student',
    (await repos.students.getById(partnerA, directStudent.id)) === null,
  );
  check(
    'Partner A CAN getById its own student',
    (await repos.students.getById(partnerA, aStudents[0]!.id)) !== null,
  );
  check(
    "Partner A cannot read an Agency B student's applications",
    (await repos.applications.listByStudent(partnerA, bStudent.id)).length === 0,
  );
  check(
    "Partner A cannot read an Agency B student's documents",
    (await repos.documents.listByStudent(partnerA, bStudent.id)).length === 0,
  );
  check(
    'summaryByStudent drops ids outside the caller scope',
    Object.keys(await repos.documents.summaryByStudent(partnerA, [bStudent.id, directStudent.id]))
      .length === 0,
  );

  /* ---- applications ---------------------------------------------------- */

  console.log('\nApplications');
  const aApps = await repos.applications.list(partnerA, BIG);
  const aStudentIds = new Set(aStudents.map((s) => s.id));

  check(
    'Partner A receives only its own agency applications',
    aApps.items.every((a) => aStudentIds.has(a.student_id)),
  );
  check(
    'Partner A application count matches its student count',
    aApps.total === MOCK_APPLICATIONS.filter((a) => aStudentIds.has(a.student_id)).length,
  );
  const bApp = MOCK_APPLICATIONS.find((a) => a.student_id === bStudent.id)!;
  check(
    "Partner A cannot getById Agency B's application",
    (await repos.applications.getById(partnerA, bApp.id)) === null,
  );

  // Aggregates are a classic leak: a count can reveal rows a list would hide.
  const stageCounts = await repos.applications.countByStage(partnerA);
  check(
    'Partner A stage counts sum to its own applications only',
    Object.values(stageCounts).reduce((a, b) => a + b, 0) === aApps.total,
  );
  const recent = await repos.applications.recent(partnerA, 50);
  check(
    'Partner A recent applications stay in scope',
    recent.every((a) => aStudentIds.has(a.student_id)),
  );

  /* ---- documents ------------------------------------------------------- */

  console.log('\nDocuments');
  const aDocs = await repos.documents.list(partnerA, BIG);
  check(
    'Partner A receives only its own agency documents',
    aDocs.items.every((d) => aStudentIds.has(d.student_id)),
  );
  check(
    'Partner A document count matches fixtures',
    aDocs.total === MOCK_DOCUMENTS.filter((d) => aStudentIds.has(d.student_id)).length,
  );
  const docCounts = await repos.documents.countByStatus(partnerA);
  check(
    'Partner A status counts sum to its own documents only',
    Object.values(docCounts).reduce((a, b) => a + b, 0) === aDocs.total,
  );

  /* ---- letters --------------------------------------------------------- */

  console.log('\nLetters');
  const aLetters = await repos.letters.list(partnerA, BIG);
  check(
    'Partner A sees only its own agency letters',
    aLetters.items.every((l) => aStudentIds.has(l.student_id)),
  );
  check(
    'Letter list rows never carry a verification token',
    aLetters.items.every((l) => !('verification_token' in l) && !('token' in l)),
  );

  /* ---- agencies -------------------------------------------------------- */

  console.log('\nAgencies');
  const aAgencies = await repos.partners.listAgencies(partnerA);
  check('Partner A sees exactly one agency', aAgencies.length === 1);
  check('Partner A sees only its own agency', aAgencies[0]?.id === AGENCY_A.id);
  check(
    'Admin sees every agency',
    (await repos.partners.listAgencies(admin)).length === MOCK_AGENCIES.length,
  );

  /* ---- mutations are admin-only --------------------------------------- */

  // Hiding a button is not a control. The repository must refuse regardless.
  console.log('\nMutations refused for partners');
  const aApp = aApps.items[0]!;
  check(
    'Partner cannot advance a stage — even on its own application',
    (await repos.applications.advanceStage(partnerA, aApp.id, 'admitted', 'actor')).ok === false,
  );

  const ownDoc = aDocs.items[0];
  if (ownDoc) {
    check(
      'Partner cannot approve a document',
      (await repos.documents.review(partnerA, ownDoc.id, { status: 'approved' }, 'actor')).ok ===
        false,
    );
  }

  const aLetter = aLetters.items[0];
  if (aLetter) {
    check(
      'Partner cannot issue a letter',
      (await repos.letters.issue(partnerA, aLetter.id)).ok === false,
    );
    check(
      'Partner cannot revoke a letter',
      (await repos.letters.revoke(partnerA, aLetter.id)).ok === false,
    );
  }
  check(
    'Partner cannot create a letter',
    (await repos.letters.createForApplication(partnerA, aApp.id, '2026/2027')).ok === false,
  );

  /* ---- degenerate contexts fail closed --------------------------------- */

  // These mirror `is_active_partner()` in the RLS policies, which joins
  // agencies and requires status = 'active'.
  console.log('\nDegenerate contexts fail closed');
  check(
    'Partner with a non-active agency sees nothing',
    (await repos.students.list(partnerPending, BIG)).total === 0,
  );
  check(
    'Partner with no agency sees nothing',
    (await repos.students.list(partnerNoAgency, BIG)).total === 0,
  );
  check(
    'Partner with no agency does NOT inherit direct students',
    (await repos.students.list(partnerNoAgency, BIG)).items.length === 0,
  );

  console.log('\n  passed | failed | total');
  console.log(
    `  ${String(passed).padStart(6)} | ${String(failed).padStart(6)} | ${passed + failed}\n`,
  );
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
